/**
 * The road a checkout's pushes take, where its owner names one.
 *
 * Some machines hold a checkout whose remote takes no push from them:
 * the commits have to be handed to a machine that may push, by a
 * command the machine's keeper wrote. `work push` knew none of that
 * and went straight to git, which was refused, and whoever asked was
 * left to find the machine's own way by hand. So a checkout the
 * package config's `work` section names a road for has its push go by
 * it (`publish.ts`), after its push check and in place of git's own
 * push.
 *
 * The section keys roads as it keys push checks (`push-checks.ts`), by
 * the checkout's common git folder:
 * `{"pushRoads": {"<git folder>": {"run": "...", "seconds": 300}}}`.
 * The road is run as `<run> <tree> <branch>`, in the tree, with
 * `PI_PUSH_OLD` holding the commit a replace expects the remote to
 * hold and unset otherwise, so a road replaces nothing it was given no
 * lease for. `PI_PUSH_COMMIT` holds the commit the push is of and
 * `PI_PUSH_REMOTE` the remote it is for, so a road can end rather
 * than carry a head moved since its check or to another remote. It
 * answers by how it exits: 0 when the remote holds the branch at the
 * tree's commit, 10 when the remote refused it, saying why on stdout,
 * and anything else when the road itself failed.
 *
 * A road carries a push; it never stands in the way of one. Where the
 * road fails and the remote doesn't hold the commit, git's own push is
 * tried and the answer says so, since work asked for isn't refused for
 * a carrier's fault. The same holds where the config's roads can't be
 * read, and where a road is named but withheld, as from a fenced
 * session: a road runs git of its own in the tree, outside the fence,
 * by settings the session's commands can write.
 *
 * The remote is read with `ls-remote`, not with the dry push
 * `publish.ts` asks of a push check's remote: a dry push reads the
 * store for every ref the remote names, which is the cost a road is
 * named to spare, where `ls-remote` of one ref by protocol 2 reads
 * none of it. It asks the fetch side, so a checkout that pushes
 * somewhere it doesn't fetch from is read wrongly: a road that pushed
 * there reads as failed and git's own push follows.
 */

import { loadPackageConfig } from "../../internal/config/loader.ts";
import { packageConfigPath } from "../../internal/paths.ts";
import { isRecord } from "../../internal/record.ts";
import {
	EXIT_TIMED_OUT,
	type Exec,
	type ExecResult,
	spawnExec,
} from "../exec/index.ts";
import { byGitFolder, WORK_SLUG } from "./fetch-rule-config.ts";
import { withoutTrailingSlash } from "./fetch-rules.ts";
import { type PushCheck, parseWorkRuns } from "./push-checks.ts";
import { boundedTail, lastLines } from "./said-tail.ts";
import { oneLine } from "./stranded.ts";
import { ask } from "./tree-git.ts";

/**
 * How a checkout's pushes are carried: shell text, how long it may
 * run, and a sentence of the road's own where its entry holds one,
 * said where a push is turned toward the road. What was wrong with
 * the sentence as written is kept with the road and said where the
 * sentence would be, since it is that checkout's to hear and no
 * other's.
 */
export type PushRoad = PushCheck & {
	readonly says?: string;
	readonly saysWrong?: string;
};

/** What a road exits with when the remote itself refused the push. */
const ROAD_REMOTE_REFUSED = 10;

/** Where a road reads the commit a replace expects the remote to hold. */
const LEASE_ENV = "PI_PUSH_OLD";

/** Where a road reads the commit the push is of. */
const COMMIT_ENV = "PI_PUSH_COMMIT";

/** Where a road reads the remote the push is for. */
const REMOTE_ENV = "PI_PUSH_REMOTE";

/**
 * How the remote is asked what it holds of one branch: by protocol 2,
 * under which it answers with that ref alone where an older protocol
 * sends every ref it has, and stopping rather than waiting on a link
 * sending under a kilobyte a second for half a minute.
 */
const ONE_REF = [
	"-c",
	"protocol.version=2",
	"-c",
	"http.lowSpeedLimit=1024",
	"-c",
	"http.lowSpeedTime=30",
];

/** How many of a road's last lines are said when it fails or is refused. */
const ROAD_TAIL_LINES = 10;

/** One push, as a road is asked to carry it. */
export interface RoadPush {
	readonly treePath: string;
	readonly remote: string;
	readonly branch: string;
	/** The commit pushed, when git could say. */
	readonly pushing: string | undefined;
	/** Whether what the remote holds is to be replaced. */
	readonly replace: boolean;
	/** What a replace expects the remote to hold, when the tree knows. */
	readonly lease: string | undefined;
}

/** How a push fared on its road. */
export type RoadOutcome =
	/** The remote holds the commit, by the road. */
	| { readonly kind: "sent"; readonly road: string }
	/** The remote held the commit already, so the road wasn't run. */
	| { readonly kind: "held" }
	/** The remote refused the push; git's own would fare the same. */
	| { readonly kind: "refused"; readonly reason: string }
	/** The road itself failed, and the remote doesn't hold the commit. */
	| { readonly kind: "failed"; readonly why: string };

/**
 * What the config says of a checkout's road: the road, or why its
 * roads couldn't be read where none is known for the checkout, or
 * nothing where it names none.
 */
export type NamedRoad =
	| { readonly road: PushRoad }
	| { readonly unread: string }
	| undefined;

/** What carrying a push runs. */
export interface RoadDeps {
	readonly exec: Exec;
	/** The road of the checkout whose common git folder is given. */
	readonly roads: (gitDir: string) => Promise<NamedRoad>;
	/** Why no road is taken here though one is named, when that is so. */
	readonly withheld?: string;
	/** Runs a road for a push; bash on the road's own clock by default. */
	readonly runRoad?: (push: RoadPush, road: PushRoad) => Promise<ExecResult>;
}

/** The `work` section's push roads, keyed by git folder, and what was wrong. */
export interface ParsedPushRoads {
	readonly roads: Readonly<Record<string, PushRoad>>;
	readonly problems: readonly string[];
}

/** The longest sentence a road's entry may have said for it. */
const MOST_SAID = 300;

/** The first and last code units that are half of a pair. */
const HALF_FIRST = 0xd800;
const HALF_LAST = 0xdfff;

/** Whether `one`, a character as a string is walked, is half a pair alone. */
function loneHalf(one: string): boolean {
	const code = one.charCodeAt(0);
	return one.length === 1 && code >= HALF_FIRST && code <= HALF_LAST;
}

/**
 * A road's sentence as its entry wrote it under `folder`: one plain
 * line of whole characters, at most {@link MOST_SAID} long, and what
 * was wrong with it. Control characters, every kind of line break and
 * the marks that turn text's direction go, as does half a character
 * written alone, and the cut never splits one: the sentence is said
 * in a tool's answer, where a lone half can make a provider refuse
 * every later request (`said-tail.ts`).
 */
function saidOf(
	folder: string,
	says: unknown,
): Pick<PushRoad, "says" | "saysWrong"> {
	if (says === undefined) return {};
	const where = `work.pushRoads.${oneLine(folder)}`;
	if (typeof says !== "string") {
		return { saysWrong: `${where}: says is not text, so the road says none.` };
	}
	const whole = [...oneLine(says)].filter((one) => !loneHalf(one)).join("");
	const line = whole.split(/\s+/).filter(Boolean).join(" ");
	let said = "";
	for (const one of line) {
		if (said.length + one.length > MOST_SAID) {
			return {
				says: said,
				saysWrong: `${where}: says is past ${MOST_SAID} characters, so its first ${MOST_SAID} are said.`,
			};
		}
		said += one;
	}
	return said === "" ? {} : { says: said };
}

/**
 * The push roads a `work` section gives, written and bounded as its
 * push checks are; an entry that isn't one is reported and left out.
 * A road's own sentence (`says`) is read from the entry the road
 * itself came from, never from another spelling of its folder. One
 * written wrong is no problem of the section's: those are said to a
 * checkout with no road as a road that could not be read, and a
 * sentence is no reason for a push to lose its road or for another
 * checkout's to be faulted.
 */
export function parseWorkPushRoads(section: unknown): ParsedPushRoads {
	const { runs, problems } = parseWorkRuns(section, "pushRoads");
	const listed = isRecord(section) ? section.pushRoads : undefined;
	if (!isRecord(listed)) return { roads: runs, problems };
	const roads: Record<string, PushRoad> = {};
	for (const [folder, entry] of Object.entries(listed)) {
		// Each entry is read alone, so the road a folder keeps is the last
		// entry that is one, with that entry's sentence or none.
		const own = parseWorkRuns({ pushRoads: { [folder]: entry } }, "pushRoads");
		const at = withoutTrailingSlash(folder);
		const road = Object.hasOwn(own.runs, at) ? own.runs[at] : undefined;
		if (road === undefined || !isRecord(entry)) continue;
		roads[at] = { ...road, ...saidOf(folder, entry.says) };
	}
	return { roads, problems };
}

/**
 * The push road for the checkout whose common git folder is `gitDir`,
 * read afresh from the config at `configPath`; nothing when it names
 * none, since a checkout with no road pushes as it always did. Where
 * none is read for it and the config, or an entry of its roads, can't
 * be read, that is answered instead: a road written wrong was dropped
 * with no word, and git then pushed as if none were named (the road's
 * council, three reviewers). The folder is matched as a fetch rule's.
 */
export async function configuredPushRoad(
	gitDir: string,
	configPath: string = packageConfigPath(),
): Promise<NamedRoad> {
	const loaded = await loadPackageConfig(configPath);
	if (!loaded.ok) return { unread: loaded.error };
	const { roads, problems } = parseWorkPushRoads(
		loaded.config.sections[WORK_SLUG],
	);
	const road = byGitFolder(roads, gitDir);
	if (road !== undefined) return { road };
	return problems.length > 0 ? { unread: problems.join(" ") } : undefined;
}

/**
 * Every push road the config at `configPath` names, by the common git
 * folder each is for, read afresh; none where the config can't be
 * read. For a reader that asks whether a road is named at all, before
 * any checkout is known.
 */
export async function configuredPushRoads(
	configPath: string = packageConfigPath(),
): Promise<Readonly<Record<string, PushRoad>>> {
	const loaded = await loadPackageConfig(configPath);
	if (!loaded.ok) return {};
	return parseWorkPushRoads(loaded.config.sections[WORK_SLUG]).roads;
}

/**
 * A road's shell text, run by bash in the tree with the tree and the
 * branch as its last two words, stopped past its seconds. The words
 * follow the text's last command, with any space or line's end after
 * it taken off. The lease is set only for a replace that has one, and
 * the commit only where git could say it; each is unset otherwise, so
 * one left in this process's environment is never taken for this
 * push's.
 */
function runOnRoad(push: RoadPush, road: PushRoad): Promise<ExecResult> {
	const handed: Readonly<Record<string, string | undefined>> = {
		[LEASE_ENV]: push.replace ? push.lease : undefined,
		[COMMIT_ENV]: push.pushing,
		[REMOTE_ENV]: push.remote,
	};
	const names = Object.keys(handed);
	const unset = names.filter((name) => handed[name] === undefined);
	const env = Object.fromEntries(
		names.flatMap((name) => {
			const value = handed[name];
			return value === undefined ? [] : [[name, value]];
		}),
	);
	return spawnExec({
		cwd: push.treePath,
		timeoutMs: road.seconds * 1000,
		env,
	})("bash", [
		"-c",
		`${unset.length > 0 ? `unset ${unset.join(" ")}; ` : ""}${road.run.trim()} "$@"`,
		"push-road",
		push.treePath,
		push.branch,
	]);
}

/** What the remote holds of a branch: unread, or its commit, or none. */
type RemoteRead =
	| { readonly read: false }
	| { readonly read: true; readonly at: string | undefined };

/** What `push`'s remote holds of its branch, asked of the remote itself. */
async function remoteAt(exec: Exec, push: RoadPush): Promise<RemoteRead> {
	const ref = `refs/heads/${push.branch}`;
	const asked = await exec("git", [
		"-C",
		push.treePath,
		...ONE_REF,
		"ls-remote",
		"--",
		push.remote,
		ref,
	]);
	if (asked.code !== 0) return { read: false };
	const line = asked.stdout.split("\n").find((one) => one.endsWith(`\t${ref}`));
	return { read: true, at: line?.split("\t")[0] };
}

/**
 * The last of what a road said, as a sentence. A road that failed is
 * said by its errors first and then what is left for its own account
 * of the carrying, as a failed push check is, since ten lines of
 * carrying hid the one line saying why. A remote's refusal is said by
 * stdout, where a road puts the remote's words, and by its errors
 * only where it put nothing there. A refusal the remote could not be
 * read back for is a failure, but is said by stdout first and then its
 * errors, so the remote's words, if those they are, are not crowded
 * out.
 */
function roadSaid(
	ran: ExecResult,
	saying: "refusal" | "unread refusal" | "failure",
): string {
	const out = ran.stdout.trimEnd();
	const err = ran.stderr.trimEnd();
	const [first, then] =
		saying === "failure"
			? [err, out]
			: saying === "unread refusal"
				? [out, err]
				: out === ""
					? [err, ""]
					: [out, ""];
	const led = lastLines(first, ROAD_TAIL_LINES);
	const rest = lastLines(then, ROAD_TAIL_LINES - led.lines.length);
	const tail = boundedTail([...led.lines, ...rest.lines]);
	return tail.length === 0
		? "It said nothing."
		: `Its last lines:\n\n${tail.join("\n")}`;
}

/** Why a push the remote refused, by its road's word, wasn't made. */
function remoteRefused(push: RoadPush, ran: ExecResult): string {
	const { remote, branch } = push;
	// The road says the remote's own words on stdout; the rest is its
	// own account of the carrying, which explains no refusal.
	const said = roadSaid(ran, "refusal");
	const next =
		push.replace && push.lease === undefined
			? `This tree holds no record of what ${remote} has of ${branch}, so the road was given no lease and replaced nothing. Fetch, then push again with replace.`
			: !push.replace && /non-fast-forward|fetch first/.test(ran.stdout)
				? `If this branch was rebased, push again with replace, which goes as a lease and is still refused if ${remote} moved since this tree last fetched. If somebody else pushed, fetch and read what landed first.`
				: undefined;
	return [
		`${branch} was not pushed: ${remote} refused it, as its push road says.`,
		said,
		...(next === undefined ? [] : [next]),
	].join("\n\n");
}

/** Why a road that didn't leave the remote holding the commit failed. */
function roadFailed(
	push: RoadPush,
	road: PushRoad,
	ran: ExecResult,
	after: RemoteRead,
): string {
	const { remote, branch } = push;
	const claimed = ran.code === ROAD_REMOTE_REFUSED;
	const ended =
		ran.code === 0
			? "said the push was made"
			: ran.code === EXIT_TIMED_OUT
				? `ran past its ${road.seconds} seconds and was stopped`
				: claimed
					? `exited ${ran.code}, its word that ${remote} refused the push`
					: `exited ${ran.code}`;
	const remoteSaid = !after.read
		? push.pushing === undefined
			? `and git could name no commit to ask ${remote} for`
			: `and ${remote} could not be read to see whether it holds the commit`
		: ran.code !== 0
			? `and ${remote} does not hold the commit`
			: after.at === undefined
				? `yet ${remote} holds no ${branch}`
				: `yet ${remote} reads ${branch} at ${after.at}`;
	return `its push road (${road.run}) ${ended}, ${remoteSaid}. ${roadSaid(ran, claimed ? "unread refusal" : "failure")}`;
}

/**
 * Carries a push by its checkout's road: nothing where the checkout
 * names none, so the push goes as it always did.
 *
 * The remote is asked before the road runs, since a road may bundle
 * and carry for a minute to learn that nothing is new, and again after
 * it, since how a road ended and what the remote holds are two facts:
 * a road cut off after the remote answered has pushed, and one that
 * says it pushed while the remote reads another commit has not. The
 * remote is read back before a road's refusal is believed too, since
 * a carrier's own tools exit 10 for faults of theirs: a refusal ends
 * the push, so it is believed only of a remote that was read back and
 * lacks the commit, and a road that says it of one that can't be read
 * has failed, which leaves the push to git. Only where the remote
 * can't be read back is a road that ended well taken at its word, as
 * it reads the remote itself before it ends so.
 */
export function createPushRoad(
	deps: RoadDeps,
): (push: RoadPush) => Promise<RoadOutcome | undefined> {
	const { exec, roads, runRoad = runOnRoad, withheld } = deps;
	return async (push) => {
		const gitDir = await ask(exec, push.treePath, [
			"rev-parse",
			"--path-format=absolute",
			"--git-common-dir",
		]);
		if (gitDir === undefined) return undefined;
		const named = await roads(gitDir);
		if (named === undefined) return undefined;
		if ("unread" in named) {
			return {
				kind: "failed",
				why: `no push road could be read for its checkout: ${named.unread}`,
			};
		}
		const { road } = named;
		if (withheld !== undefined) {
			return {
				kind: "failed",
				why: `its push road (${road.run}) was not taken: ${withheld}.`,
			};
		}
		const { pushing } = push;
		if (pushing !== undefined) {
			const before = await remoteAt(exec, push);
			if (before.read && before.at === pushing) return { kind: "held" };
		}
		const ran = await runRoad(push, road);
		const after: RemoteRead =
			pushing === undefined ? { read: false } : await remoteAt(exec, push);
		const holds = after.read && after.at === pushing;
		if (holds) return { kind: "sent", road: road.run };
		if (ran.code === ROAD_REMOTE_REFUSED && after.read) {
			return { kind: "refused", reason: remoteRefused(push, ran) };
		}
		if (ran.code === 0 && !after.read) return { kind: "sent", road: road.run };
		return { kind: "failed", why: roadFailed(push, road, ran, after) };
	};
}
