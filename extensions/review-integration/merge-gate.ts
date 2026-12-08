/**
 * A repo's own say before a change of it merges.
 *
 * On the morning of 8 November four checks went red on core.nix's main,
 * though changed-checks had named each one: the branches that broke them
 * had built before rebasing, or built a subset. Nothing at merge time
 * asked whether the head being merged was the one that passed. So a repo
 * can name a gate in `review.merge.gates`, keyed by its repo key (on a
 * forge that reads names without case, whatever the key's case), and
 * review_offer merge runs it with the head's full sha before it merges.
 * `review` is the package config's section of that name:
 *
 *   "sections": { "review": { "merge": { "gates": {
 *     "github:Jitsusama/core.nix": "merge-net ready"
 *   } } } }
 *
 * The command runs through the shell, with the sha as its last word, in
 * a local checkout of the repo. Exit 0 lets the merge go on; any other
 * exit refuses it, with what the gate said as the reason. A gate that
 * can't run, or runs past its time, refuses too, since a gate that is
 * skipped whenever it breaks guards nothing.
 *
 * A gate may read the head from the checkout alone and fetch nothing,
 * as one does that runs on a person's machine, where a fetch walks a
 * large repository's new history over their own line. Its refusal of
 * a head the checkout lacks then says nothing of the change. On
 * 7 December such a refusal read as the gate's judgement, and the way
 * through taken was that fetch, over a home line. So a refused head
 * is looked for in the checkout, and one that isn't there is said to
 * be so, with the way on: a machine that holds it merges it. The look
 * can't tell which kind of gate refused, and one that reads the head
 * elsewhere did judge it, so the refusal says what it means for each
 * and clears no change.
 *
 * A gate is given five minutes unless it names its own time, as
 * `{ "command": "merge-net ready", "minutes": 30 }`. core.nix's gate
 * builds the merge's net, about 13 minutes on 21 November, so the
 * default refused every core.nix merge as late (1JQPPC, CUITX1). The
 * time stays the repo's to say rather than a longer default for all,
 * since a quick gate that hangs should still be told apart from a
 * slow one doing its work.
 *
 * A gate reads the head onto the base as it was, so where the base is
 * on origin is read before and after (`baseTip`), and offer-merge.ts
 * refuses when it moved: core.nix's main has no branch protection to
 * refuse two gated merges overlapping, and the longer a gate the wider
 * that window.
 *
 * A forge that lands a change through a queue puts it onto its main's
 * newest tip itself, and runs its own checks there, so comparing the
 * base guards nothing; and on World, whose main moved 40 times in 140
 * seconds on 23 November while each read took 3 to 5, it would refuse
 * nearly every gated merge. Such a gate says `"base": "queued"`, and
 * its base is neither read nor compared; the head is read again as
 * ever. A forge that merges when asked can't say it, since there the
 * base its gate read is the one the change lands on.
 */

import { stat } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import {
	callSignal,
	EXIT_ABORTED,
	spawnExec,
} from "../../lib/core/exec/index.ts";
// The note's words, from the one place that writes them, kept off the
// public barrel: they are spawnExec's to change, not a consumer's to match.
import { abortedBeforeStart, abortedBy } from "../../lib/core/exec/spawn.ts";
import { isRecord } from "../../lib/internal/record.ts";

/** How long a gate may take, in minutes, when it names no time of its own. */
export const DEFAULT_GATE_MINUTES = 5;

/** The longest a gate may name: past this, a merge is waiting on a stuck gate. */
export const MOST_GATE_MINUTES = 180;

/** Milliseconds in a minute. */
const MINUTE_MS = 60_000;

/**
 * How long reading where the base is on origin may take: a network round
 * trip, not a build, so a minute past this is a remote that isn't answering.
 */
const BASE_READ_MS = 2 * MINUTE_MS;

/** Exit code a shell gives a command it can't find. */
const NOT_FOUND = 127;

/** The keys a gate's object form may hold. */
const GATE_KEYS = new Set(["command", "minutes", "base"]);

/**
 * The forges whose merges go through a queue onto main's newest tip, by
 * the repo key's part before its colon: Delta, whose Merge Garden lands
 * World's changes.
 */
const QUEUED_FORGES = new Set(["delta"]);

/**
 * The forges that read a repo's name without case, by the repo key's
 * part before its colon. There a config key that differs from the
 * repo's only by case names the same repo, and read letter for letter
 * it left the repo with no gate and its merges unread.
 */
const CASELESS_FORGES = new Set(["github"]);

/** How a gate is named, for a message saying it was named wrongly. */
const GATE_FORMS = `a command, or { "command": ..., "minutes": ..., "base": "queued" } with minutes a whole number from 1 to ${MOST_GATE_MINUTES} and base queued only on ${[...QUEUED_FORGES].join(", ")}`;

/** The gate a repo names, or why the config can't be read for one. */
export type GateFor =
	| { readonly kind: "none" }
	| ({ readonly kind: "gate" } & Gate)
	| { readonly kind: "malformed"; readonly problem: string };

/** A gate's command and how long it may run. */
export interface Gate {
	readonly command: string;
	readonly minutes: number;
	/** Set when a queue lands the change, so its base isn't read or compared. */
	readonly queued?: true;
}

/**
 * The gate `review` names for one repo key. Settings out of shape are
 * malformed, never read as naming no gate: a section that is no object,
 * `merge` in another case or `gates` one level up, a key beside `gates`
 * that nothing reads, a gate's key that can name no repo, and two keys
 * that name the one repo with gates that differ each refuse the merge,
 * since each would otherwise let it through unread with nothing said.
 * The section's other keys are their own readers' to judge.
 */
export function gateFor(review: unknown, repo: string): GateFor {
	if (review === undefined) return { kind: "none" };
	if (!isRecord(review)) {
		return {
			kind: "malformed",
			problem:
				"review should be an object, so a section out of shape isn't read as one that names no merge gate.",
		};
	}
	const misplaced = Object.keys(review).filter(
		(key) =>
			(key !== "merge" && key.toLowerCase() === "merge") ||
			key.toLowerCase() === "gates",
	);
	if (misplaced.length > 0) {
		return {
			kind: "malformed",
			problem: `review holds ${keysSaid(misplaced)}, which nothing reads: a repo's gate is written as review.merge.gates, so a key spelt or placed another way doesn't leave every merge unread by its gate.`,
		};
	}
	if (review.merge === undefined) return { kind: "none" };
	const merge = review.merge;
	if (
		!isRecord(merge) ||
		(merge.gates !== undefined && !isRecord(merge.gates))
	) {
		return {
			kind: "malformed",
			problem: `review.merge.gates should be an object of repo keys, each naming ${GATE_FORMS}.`,
		};
	}
	const unread = Object.keys(merge).filter((key) => key !== "gates");
	if (unread.length > 0) {
		return {
			kind: "malformed",
			problem: `review.merge holds ${keysSaid(unread)}, which nothing reads: only "gates" is, so a misspelt key doesn't leave every merge unread by its gate.`,
		};
	}
	const gates = isRecord(merge.gates) ? merge.gates : {};
	const nameless = Object.keys(gates).filter(
		(key) => key !== repo && (!key.includes(":") || key !== key.trim()),
	);
	if (nameless.length > 0) {
		return {
			kind: "malformed",
			problem: `review.merge.gates holds ${nameless.map((key) => JSON.stringify(key)).join(", ")}, which names no repo: a repo's key is written as "${repo}" is, its forge first and no space around it, so a gate written another way isn't one that never runs.`,
		};
	}
	const [key, ...others] = keysNaming(gates, repo);
	if (key === undefined) return { kind: "none" };
	const named = gates[key];
	// Two keys saying the one gate is how a repo named in two cases was
	// gated while keys were read letter for letter, and leaves no doubt.
	if (others.some((other) => !isDeepStrictEqual(gates[other], named))) {
		return {
			kind: "malformed",
			problem: `review.merge.gates names ${repo} twice, as ${[key, ...others].map((one) => `"${one}"`).join(" and ")}, with gates that differ, and ${forgeOf(repo)} reads a repo's name without case, so which gate is its can't be told: keep one.`,
		};
	}
	const stray = isRecord(named)
		? Object.keys(named).filter((key) => !GATE_KEYS.has(key))
		: [];
	const command = isRecord(named) ? named.command : named;
	if (
		typeof command !== "string" ||
		command.trim() === "" ||
		stray.length > 0
	) {
		const unknown =
			stray.length > 0
				? ` It holds ${keysSaid(stray)}, which a gate doesn't read, so a misspelt time isn't taken as the default.`
				: "";
		return {
			kind: "malformed",
			problem: `review.merge.gates["${key}"] should be ${GATE_FORMS}.${unknown}`,
		};
	}
	const queued = queuedOf(isRecord(named) ? named.base : undefined, repo, key);
	if (typeof queued === "string") return { kind: "malformed", problem: queued };
	const minutes = isRecord(named) ? named.minutes : undefined;
	if (minutes === undefined) {
		return {
			kind: "gate",
			command: command.trim(),
			minutes: DEFAULT_GATE_MINUTES,
			...queued,
		};
	}
	if (
		typeof minutes !== "number" ||
		!Number.isInteger(minutes) ||
		minutes < 1 ||
		minutes > MOST_GATE_MINUTES
	) {
		return {
			kind: "malformed",
			problem: `review.merge.gates["${key}"].minutes should be a whole number from 1 to ${MOST_GATE_MINUTES}, not ${JSON.stringify(minutes) ?? String(minutes)}.`,
		};
	}
	return { kind: "gate", command: command.trim(), minutes, ...queued };
}

/** Keys as a message names them: each in quotes, with commas between. */
function keysSaid(keys: readonly string[]): string {
	return keys.map((key) => `"${key}"`).join(", ");
}

/** The forge a repo key names: its part before the colon. */
function forgeOf(repo: string): string {
	return repo.split(":")[0] ?? "";
}

/**
 * The keys of `gates` that name `repo`, as written: the key equal to
 * it, or on a forge that reads names without case every key equal to
 * it but for case.
 */
function keysNaming(gates: Record<string, unknown>, repo: string): string[] {
	const caseless = CASELESS_FORGES.has(forgeOf(repo));
	const small = repo.toLowerCase();
	return Object.keys(gates).filter(
		(key) => key === repo || (caseless && key.toLowerCase() === small),
	);
}

/**
 * What a gate's `base` says: nothing when it names none, `queued` on a
 * forge that merges through a queue, and otherwise why it is refused,
 * naming the gate by its `key` as written.
 */
function queuedOf(
	base: unknown,
	repo: string,
	key: string,
): { readonly queued?: true } | string {
	if (base === undefined) return {};
	const at = `review.merge.gates["${key}"].base`;
	if (base !== "queued") {
		return `${at} may only be "queued", not ${JSON.stringify(base) ?? String(base)}.`;
	}
	const forge = forgeOf(repo);
	if (QUEUED_FORGES.has(forge)) return { queued: true };
	return `${at} is "queued", but ${forge || repo} isn't known here to land every change through a queue onto its base's newest tip, so the base its gate read must be read; only ${[...QUEUED_FORGES].join(", ")} is.`;
}

/** How long a gate may run, in milliseconds. */
export function gateTimeoutMs(gate: Gate): number {
	return gate.minutes * MINUTE_MS;
}

/**
 * What running a command answered. `killed` and `aborted` say the runner
 * itself stopped it, by its clock or because the call was stopped: a gate
 * that exits 124 or 130 of its own accord is neither, and is a refusal
 * like any other exit.
 */
export interface GateRun {
	readonly code: number;
	readonly stdout: string;
	readonly stderr: string;
	readonly killed: boolean;
	readonly aborted?: boolean;
}

/**
 * `stderr` without the note spawnExec wrote on a run it stopped, which
 * names neither the gate nor its clock, as the refusal does. A run that
 * never started has that note, `beforeStart`, as its whole stderr; one
 * stopped once started has `stoppedBy`, the words for the signal that
 * fired first, put last. Each is matched whole and only where it is
 * written, so a reason ending in another note's words cuts nothing
 * short. What the gate said before it, even a line reading the same,
 * stays, and stderr holding neither is kept as it is.
 */
function withoutExecNote(
	stderr: string,
	beforeStart: string,
	stoppedBy: string,
): string {
	if (stderr === beforeStart || stderr === stoppedBy) return "";
	if (stderr.endsWith(`\n${stoppedBy}`))
		return stderr.slice(0, -(stoppedBy.length + 1));
	return stderr;
}

/**
 * The variable a gate reads the asked merge method from: merge-net
 * merges each rider with the method it was asked for, and without this
 * every train merged with a merge commit whatever was asked.
 */
export const MERGE_METHOD_VARIABLE = "REVIEW_MERGE_METHOD";

/**
 * The forges whose merge methods are these three words, by the repo
 * key's part before its colon, so an asked method outside them is
 * refused before a gate reads a word it can't act on.
 */
const THREE_METHOD_FORGES = new Set(["github"]);

/** The methods a gate on one of those forges reads. */
const GATE_METHODS = new Set(["merge", "squash", "rebase"]);

/**
 * Why `method` can't be handed to `repo`'s gate, or nothing when it can
 * or none was asked.
 */
export function gateMethodRefusal(
	method: string | undefined,
	repo: string,
): string | undefined {
	if (method === undefined || GATE_METHODS.has(method)) return undefined;
	const forge = repo.split(":")[0] ?? "";
	if (!THREE_METHOD_FORGES.has(forge)) return undefined;
	return `${repo}'s merge gate reads the method as one of ${[...GATE_METHODS].join(", ")}, not "${method}". Not merged; ask again with one of those, or with none for the repo's own policy.`;
}

/**
 * Runs a gate's shell line in a folder, killing it past `timeoutMs`,
 * with the asked merge method in `REVIEW_MERGE_METHOD`, and that
 * variable unset when none was asked.
 */
export type RunGate = (
	line: string,
	cwd: string,
	timeoutMs: number,
	method?: string,
) => Promise<GateRun>;

/**
 * Runs a gate through bash in its own process group, so the clock or
 * the call being stopped (Escape) ends the gate and everything it
 * started, not only the shell.
 */
export function gateRunner(): RunGate {
	return async (line, cwd, timeoutMs, method) => {
		// The clock is the runner's own signal rather than spawnExec's
		// timeout, so whether it fired is known rather than guessed from an
		// exit code the gate could give itself, as `timeout(1)` gives 124.
		// The call is read when the gate starts, as spawnExec reads it.
		const call = callSignal();
		const clock = new AbortController();
		// Whichever of the two fires first, with its reason, as the one
		// spawnExec stops on carries it: what stopped the gate, even when
		// the other fires while it is given its grace.
		const first = call ? AbortSignal.any([clock.signal, call]) : clock.signal;
		const timer = setTimeout(() => clock.abort(), timeoutMs);
		try {
			// Unset rather than left to whatever this process was started
			// with, which spawnExec lays the given variables over, so a gate
			// told nothing never reads a method nobody asked for.
			const ran = await spawnExec({
				cwd,
				signal: clock.signal,
				...(method === undefined
					? {}
					: { env: { [MERGE_METHOD_VARIABLE]: method } }),
			})("bash", [
				"-c",
				method === undefined ? `unset ${MERGE_METHOD_VARIABLE}\n${line}` : line,
			]);
			const stoppedHere =
				ran.code === EXIT_ABORTED &&
				(clock.signal.aborted || call?.aborted === true);
			if (!stoppedHere) return { ...ran, killed: false };
			const stderr = withoutExecNote(
				ran.stderr,
				abortedBeforeStart("bash"),
				abortedBy("bash", first.reason),
			);
			const killed =
				clock.signal.aborted && first.reason === clock.signal.reason;
			return { ...ran, stderr, killed, aborted: !killed };
		} finally {
			clearTimeout(timer);
		}
	};
}

/** Whether `path` is a folder a gate can run in. */
async function isFolder(path: string): Promise<boolean> {
	try {
		return (await stat(path)).isDirectory();
	} catch {
		// Missing or unreadable reads the same: the gate can't start there,
		// which the caller says.
		return false;
	}
}

/** A single-quoted word the shell reads as it is. */
function quoted(word: string): string {
	return `'${word.replaceAll("'", `'\\''`)}'`;
}

/**
 * Why a gate can't run in `cwd`, or nothing when the folder is there. The
 * real runner never throws: a folder it can't start in comes back as exit
 * 1, which would read as the gate judging the head.
 */
export async function missingCheckout(
	gate: Gate,
	cwd: string,
): Promise<string | undefined> {
	if (await isFolder(cwd)) return undefined;
	return `The merge gate \`${gate.command}\` couldn't run in ${cwd}: there is no such folder. Not merged; name a checkout of the repo with \`repo\`.`;
}

/**
 * The commit an ls-remote listing gives `ref`, from the one line that is a
 * 40 or 64 hex id, whitespace, then `ref` and nothing after, or nothing
 * when no line names `ref` itself.
 */
function tipOf(listing: string, ref: string): string | undefined {
	for (const line of listing.split("\n")) {
		const listed = /^([0-9a-f]{40}|[0-9a-f]{64})\s+(\S+)$/.exec(line);
		if (listed?.[2] === ref) return listed[1];
	}
	return undefined;
}

/**
 * The commit `base` is at on the checkout's origin, or why that couldn't
 * be read and what would mend it: naming a checkout mends a folder git
 * can't read origin in, not a stopped call or a change with no base. A
 * gate reads the head merged onto the base as it was, so a base that moves
 * while the gate runs merges a pair nothing built: two gated merges
 * overlapping is how that happens, and the longer a gate runs the likelier
 * it is. The commit is read only from the line naming the base's ref
 * itself, because ls-remote matches its pattern as a path's tail: a ref
 * such as refs/heads/x/refs/heads/main is listed for main too, and when it
 * sorts first its commit would be read as main's.
 */
export async function baseTip(
	base: string,
	cwd: string,
	run: RunGate,
): Promise<{ at: string } | { unread: string; fix: string }> {
	if (base === "") {
		return {
			unread: "the change names no base",
			fix: "a gated merge needs the base it lands on",
		};
	}
	const ref = `refs/heads/${base}`;
	const ran = await run(
		`git ls-remote --exit-code origin ${quoted(ref)}`,
		cwd,
		BASE_READ_MS,
	);
	const at = tipOf(ran.stdout, ref);
	if (ran.code === 0 && !ran.killed && at !== undefined) return { at };
	if (ran.killed) {
		return {
			unread: "origin didn't answer in 2 minutes",
			fix: "merge again once origin answers",
		};
	}
	if (ran.aborted === true) {
		return { unread: "the call was stopped", fix: "merge again when ready" };
	}
	if (ran.code === 0) {
		return {
			unread: `origin listed no ref named exactly ${ref}`,
			fix: "name a checkout of the repo with `repo`",
		};
	}
	const said = (ran.stderr.trim() || ran.stdout.trim()).split("\n").at(-1);
	return {
		unread: `git ls-remote origin ${ref} gave exit ${ran.code}${said ? `: ${said}` : ""}`,
		fix: "name a checkout of the repo with `repo`",
	};
}

/** What the look for a commit says where the checkout hasn't it. */
const ABSENT = "absent";

/**
 * How long looking for a commit in a checkout may take: a read of its
 * own objects, with nothing fetched.
 */
const HEAD_LOOK_MS = MINUTE_MS / 2;

/**
 * Whether a checkout lacks `head` as a commit: asked of git alone,
 * which is told to fetch nothing for it, and taken only from the
 * look's own word. A folder that is no checkout, a git too old to be
 * told to fetch nothing (which refuses the option, where it would
 * ignore a variable and fetch), a look that couldn't start, and one
 * stopped or out of time all say nothing either way, so the refusal
 * stays the gate's own.
 */
async function lacksHead(
	head: string,
	cwd: string,
	run: RunGate,
): Promise<boolean> {
	const look = [
		"git --no-lazy-fetch rev-parse --git-dir > /dev/null 2>&1 || exit 1",
		`git --no-lazy-fetch cat-file -e ${quoted(`${head}^{commit}`)} 2> /dev/null || echo ${ABSENT}`,
	].join("\n");
	const ran = await run(look, cwd, HEAD_LOOK_MS);
	if (ran.killed || ran.aborted === true) return false;
	return ran.stdout.trim() === ABSENT;
}

/**
 * Why a gate refuses this head, or nothing when it lets it merge.
 */
export async function gateRefusal(
	gate: Gate,
	head: string,
	cwd: string,
	run: RunGate,
	method?: string,
): Promise<string | undefined> {
	const { command } = gate;
	const missing = await missingCheckout(gate, cwd);
	if (missing !== undefined) return missing;
	let ran: GateRun;
	try {
		ran = await run(
			`${command} ${quoted(head)}`,
			cwd,
			gateTimeoutMs(gate),
			method,
		);
	} catch (error) {
		return `The merge gate \`${command}\` couldn't run in ${cwd}: ${error instanceof Error ? error.message : String(error)}. Not merged.`;
	}
	if (ran.code === 0 && !ran.killed && ran.aborted !== true) return undefined;
	const said = (ran.stderr.trim() || ran.stdout.trim()).slice(-2_000);
	const tail = said ? `\n${said}` : "";
	if (ran.killed) {
		const stopped = `The merge gate \`${command}\` was still running after its ${gate.minutes} minutes at ${head.slice(0, 12)}, so it was stopped and nothing was merged.`;
		if (gate.minutes >= MOST_GATE_MINUTES) {
			return `${stopped} ${MOST_GATE_MINUTES} minutes is the most a gate may name, so the gate itself needs looking at.${tail}`;
		}
		const queued = gate.queued ? `, "base": "queued"` : "";
		return `${stopped} If it needs longer, give it more time in review.merge.gates, as { "command": ${JSON.stringify(command)}, "minutes": ${Math.min(gate.minutes * 2, MOST_GATE_MINUTES)}${queued} }.${tail}`;
	}
	if (ran.aborted === true) {
		return `The merge was stopped before its gate \`${command}\` answered at ${head.slice(0, 12)}. Not merged.${tail}`;
	}
	if (ran.code === NOT_FOUND) {
		return `The merge gate \`${command}\` isn't on this machine (exit ${NOT_FOUND}), so nothing could say ${head.slice(0, 12)} may merge. Not merged.${said ? `\n${said}` : ""}`;
	}
	if (await lacksHead(head, cwd, run)) {
		return [
			`${head.slice(0, 12)} isn't a commit in the checkout at ${cwd}, and its merge gate refused it (exit ${ran.code}). Not merged.`,
			"If the gate reads the head from this checkout alone, it had nothing to read, and its refusal says nothing of the change: a machine whose checkout already holds the head, as a cloud room's does, merges it by this same call, so ask a session there, or start one, and name it the change and this head. On a person's machine, don't fetch the head here to get past this: that pulls the repository's new history over their own line.",
			"If this folder is no checkout of the change's repo, name one with `repo`. If the gate reads the head elsewhere, what it said below is its judgement of the change.",
			`The gate \`${command}\` said:`,
			said || "nothing about why.",
		].join("\n");
	}
	return [
		`The merge gate \`${command}\` refused ${head.slice(0, 12)} (exit ${ran.code}), so it was not merged.`,
		said || "It said nothing about why.",
	].join("\n");
}
