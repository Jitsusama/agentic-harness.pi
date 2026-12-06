/**
 * A session on a room keeping its own hold for a wake, so its exit
 * parks the hold rather than ends it. Its node names what a wake
 * starts the hold with, this session and no sooner than a wake, and
 * then marks the hold parked with `mycelium holds self park`
 * (VTE40Q, 6 December). The node wakes such a hold itself, by its own
 * record of it, when a steer comes for the session: the session names
 * no wake file, and can't learn or write the node's.
 *
 * The node finds the hold to mark by the asking process's forebears, so
 * the park is run as the session's own child. Only an exit of 0 is
 * marked, as mycelium's PROTOCOL has it: a refusal, a node or a binary
 * from before the word, and a run that never answers each say why, and
 * none is told from another by its words.
 *
 * A naming whose park is then refused is taken back, since nothing was
 * marked. Nothing unmarks a hold once marked: its holder does as the
 * program next exits. So what stands by then is answered, for a caller
 * whose own next step fails to say.
 *
 * A session that then quits for good, rather than parks, asks its node
 * to end the hold first (`EndOwn`): an exit after an end was asked is
 * an end, where the mark alone would keep the hold parked with no
 * presence to list it.
 *
 * Only a room has a worker socket to ask through; anywhere else nothing
 * is asked.
 */

import { messageOf } from "../internal/carry/message.ts";
import { endOwn, nameAgain, takeBackAgain } from "../internal/reload/laid.ts";
import { type RunProgram, runProgram } from "./sprout.ts";
import { workerSocket } from "./worker-socket.ts";

/** How long the node may take to mark the hold. */
export const PARK_OWN_PATIENCE_MS = 10_000;

/** Whether the node marked the hold parked, and why not where it didn't. */
export type OwnPark =
	| { readonly marked: true }
	| { readonly marked: false; readonly why: string };

/**
 * Ask this room's node to mark the hold this process runs in parked;
 * nothing where `env` names no worker socket.
 */
export async function parkOwnHold(asking: {
	readonly env: NodeJS.ProcessEnv;
	readonly cwd: string;
	readonly run?: RunProgram;
}): Promise<OwnPark | undefined> {
	if (workerSocket(asking.env) === undefined) return undefined;
	const ran = await (asking.run ?? runProgram)(
		"mycelium",
		["holds", "self", "park"],
		{ cwd: asking.cwd, timeoutMs: PARK_OWN_PATIENCE_MS, env: asking.env },
	);
	if (ran.code === 0) return { marked: true };
	return { marked: false, why: unmarked(ran, asking.cwd) };
}

function unmarked(ran: Awaited<ReturnType<RunProgram>>, cwd: string): string {
	if (ran.noFolder) {
		return `the session's folder, ${cwd}, is gone, so mycelium can't run from it`;
	}
	if (ran.missing) return "mycelium isn't installed here";
	if (ran.neverRan) return `mycelium couldn't be started (${ran.neverRan})`;
	if (ran.timedOut) {
		return `mycelium hadn't answered after ${PARK_OWN_PATIENCE_MS / 1000} s`;
	}
	const exit = `exit ${ran.code ?? "none"}`;
	const said = `${ran.stderr}\n${ran.stdout}`
		.split("\n")
		.map((line) => line.trim())
		.find((line) => line !== "");
	return said === undefined
		? `mycelium said nothing (${exit})`
		: `mycelium said (${exit}): ${said}`;
}

/**
 * Ask this room's node to end the hold this process runs in, so that an
 * exit after the hold was marked parked is an end. Answers why it
 * wasn't, or nothing: once it is ending, and where `env` names no
 * worker socket. `withinMs` bounds the wait for a caller that is itself
 * ending, the node's usual patience otherwise.
 */
export async function endOwnHold(
	env: NodeJS.ProcessEnv,
	end: typeof endOwn = endOwn,
	withinMs?: number,
): Promise<string | undefined> {
	const socket = workerSocket(env);
	if (socket === undefined) return undefined;
	const answer = await end(socket, withinMs);
	return answer.ok ? undefined : answer.why;
}

/** What stands of a hold once it is named and marked, whatever follows. */
export const HELD_FOR_WAKE =
	"its hold here is marked parked and named, so its next exit parks it and a wake brings this same session back";

/** A session's own hold to keep, and what a wake of it starts. */
export interface KeepingOwnHold {
	readonly env: NodeJS.ProcessEnv;
	readonly cwd: string;
	/** What a wake starts: this session, as `againCommand` words it. */
	readonly command: readonly string[];
	readonly name?: typeof nameAgain;
	readonly takeBack?: typeof takeBackAgain;
	readonly run?: RunProgram;
}

/**
 * Keep the hold this process runs in for a wake: have its node name
 * `command` for it, then mark it parked. Answers what stands by then,
 * or nothing where `env` names no worker socket. Throws, saying why,
 * where either is refused, with no naming left where one could be taken
 * back.
 */
export async function keepOwnHold(
	keeping: KeepingOwnHold,
): Promise<string | undefined> {
	const socket = workerSocket(keeping.env);
	if (socket === undefined) return undefined;
	const named = await (keeping.name ?? nameAgain)(socket, keeping.command);
	if (!named.ok) {
		throw new Error(
			`its node wouldn't name what a wake starts this session with: ${named.why}`,
		);
	}
	let why: string;
	try {
		const parked = await parkOwnHold(keeping);
		if (parked?.marked === true) return HELD_FOR_WAKE;
		why = parked?.why ?? "its node has no worker socket to ask through";
	} catch (error) {
		why = messageOf(error);
	}
	const back = await (keeping.takeBack ?? takeBackAgain)(socket);
	const left = back.ok
		? ""
		: `; and what a wake starts it with couldn't be taken back: ${back.why}`;
	throw new Error(`its hold here couldn't be marked parked: ${why}${left}`);
}
