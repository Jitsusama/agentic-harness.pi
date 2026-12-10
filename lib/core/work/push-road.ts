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
 * lease for. It answers by how it exits: 0 when the remote holds the
 * branch at the tree's commit, 10 when the remote refused it, saying
 * why on stdout, and anything else when the road itself failed.
 *
 * A road carries a push; it never stands in the way of one. Where the
 * road fails and the remote doesn't hold the commit, git's own push is
 * tried and the answer says so, since work asked for isn't refused for
 * a carrier's fault.
 */

import { loadPackageConfig } from "../../internal/config/loader.ts";
import { packageConfigPath } from "../../internal/paths.ts";
import {
	EXIT_TIMED_OUT,
	type Exec,
	type ExecResult,
	spawnExec,
} from "../exec/index.ts";
import { byGitFolder, WORK_SLUG } from "./fetch-rule-config.ts";
import { type PushCheck, parseWorkRuns } from "./push-checks.ts";
import { boundedTail, lastLines } from "./said-tail.ts";
import { ask } from "./tree-git.ts";

/** How a checkout's pushes are carried: shell text, and how long it may run. */
export type PushRoad = PushCheck;

/** What a road exits with when the remote itself refused the push. */
const ROAD_REMOTE_REFUSED = 10;

/** Where a road reads the commit a replace expects the remote to hold. */
const LEASE_ENV = "PI_PUSH_OLD";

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

/**
 * The push roads a `work` section gives, written and bounded as its
 * push checks are; an entry that isn't one is reported and left out.
 */
export function parseWorkPushRoads(section: unknown): ParsedPushRoads {
	const { runs, problems } = parseWorkRuns(section, "pushRoads");
	return { roads: runs, problems };
}

/**
 * The push road for the checkout whose common git folder is `gitDir`,
 * read afresh from the config at `configPath`; nothing when it names
 * none or can't be read, since a checkout with no road pushes as it
 * always did. The folder is matched as a fetch rule's is.
 */
export async function configuredPushRoad(
	gitDir: string,
	configPath: string = packageConfigPath(),
): Promise<NamedRoad> {
	const loaded = await loadPackageConfig(configPath);
	if (!loaded.ok) return undefined;
	const { roads } = parseWorkPushRoads(loaded.config.sections[WORK_SLUG]);
	const road = byGitFolder(roads, gitDir);
	return road === undefined ? undefined : { road };
}

/**
 * A road's shell text, run by bash in the tree with the tree and the
 * branch as its last two words, stopped past its seconds. The lease is
 * set only for a replace that has one and unset otherwise, so one left
 * in this process's environment is never taken for this push's.
 */
function runOnRoad(push: RoadPush, road: PushRoad): Promise<ExecResult> {
	const lease = push.replace ? push.lease : undefined;
	return spawnExec({
		cwd: push.treePath,
		timeoutMs: road.seconds * 1000,
		...(lease !== undefined ? { env: { [LEASE_ENV]: lease } } : {}),
	})("bash", [
		"-c",
		`${lease === undefined ? `unset ${LEASE_ENV}; ` : ""}${road.run} "$@"`,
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
		"ls-remote",
		"--",
		push.remote,
		ref,
	]);
	if (asked.code !== 0) return { read: false };
	const line = asked.stdout.split("\n").find((one) => one.endsWith(`\t${ref}`));
	return { read: true, at: line?.split("\t")[0] };
}

/** The last of what a road said, stdout then stderr, as a sentence. */
function roadSaid(ran: ExecResult, streams: "stdout" | "both"): string {
	const out = lastLines(ran.stdout.trimEnd(), ROAD_TAIL_LINES);
	const err =
		streams === "both"
			? lastLines(ran.stderr.trimEnd(), ROAD_TAIL_LINES - out.lines.length)
			: { lines: [] };
	const tail = boundedTail([...out.lines, ...err.lines]);
	return tail.length === 0
		? "It said nothing."
		: `Its last lines:\n\n${tail.join("\n")}`;
}

/** Why a push the remote refused, by its road's word, wasn't made. */
function remoteRefused(push: RoadPush, ran: ExecResult): string {
	const { remote, branch } = push;
	// The road says the remote's own words on stdout; the rest is its
	// own account of the carrying, which explains no refusal.
	const said = roadSaid(ran, "stdout");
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
	const ended =
		ran.code === 0
			? "said the push was made"
			: ran.code === EXIT_TIMED_OUT
				? `ran past its ${road.seconds} seconds and was stopped`
				: `exited ${ran.code}`;
	const remoteSaid = !after.read
		? `and ${remote} could not be read to see whether it holds the commit`
		: ran.code !== 0
			? `and ${remote} does not hold the commit`
			: after.at === undefined
				? `yet ${remote} holds no ${branch}`
				: `yet ${remote} reads ${branch} at ${after.at}`;
	return `its push road (${road.run}) ${ended}, ${remoteSaid}. ${roadSaid(ran, "both")}`;
}

/**
 * Carries a push by its checkout's road: nothing where the checkout
 * names none, so the push goes as it always did.
 *
 * The remote is asked before the road runs, since a road may bundle
 * and carry for a minute to learn that nothing is new, and again after
 * it, since how a road ended and what the remote holds are two facts:
 * a road cut off after the remote answered has pushed, and one that
 * says it pushed while the remote reads another commit has not. Only
 * where the remote can't be read back is a road that ended well taken
 * at its word, as it reads the remote itself before it ends so.
 */
export function createPushRoad(
	deps: RoadDeps,
): (push: RoadPush) => Promise<RoadOutcome | undefined> {
	const { exec, roads, runRoad = runOnRoad } = deps;
	return async (push) => {
		const gitDir = await ask(exec, push.treePath, [
			"rev-parse",
			"--path-format=absolute",
			"--git-common-dir",
		]);
		if (gitDir === undefined) return undefined;
		const named = await roads(gitDir);
		if (named === undefined || !("road" in named)) return undefined;
		const { road } = named;
		const { pushing } = push;
		if (pushing !== undefined) {
			const before = await remoteAt(exec, push);
			if (before.read && before.at === pushing) return { kind: "held" };
		}
		const ran = await runRoad(push, road);
		if (ran.code === ROAD_REMOTE_REFUSED) {
			return { kind: "refused", reason: remoteRefused(push, ran) };
		}
		const after: RemoteRead =
			pushing === undefined ? { read: false } : await remoteAt(exec, push);
		const holds = after.read && after.at === pushing;
		if (holds || (ran.code === 0 && !after.read)) {
			return { kind: "sent", road: road.run };
		}
		return { kind: "failed", why: roadFailed(push, road, ran, after) };
	};
}
