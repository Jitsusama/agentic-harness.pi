/**
 * Whose ask a session's start was, as its node says.
 *
 * The words a session is started with are whoever started pi's, and
 * any session can start one. So a session never takes them as the
 * person's by reading them. A node that counts a start at its own
 * socket judges who asked there, and hands that on with the start,
 * over a link whose key proved it, to the node of the machine the
 * session runs on; a session there asks its own node, through the
 * worker socket, where it can write nothing. The node answers the
 * start of the hold the asking process runs in, found by the kernel's
 * word for it and nothing the process says.
 *
 * Only a start the person asked is read here, and only whole: who
 * (`by`, the word "person"), when the counting node counted it (`at`,
 * that node's clock in milliseconds), what it was asked with (`words`,
 * a hash of the seed, as `seedAskHash` makes it) and which machine said
 * so (`from`). Anything else is nobody's: a cell's start, one the node
 * can't name, an answer from a node from before it said this, and no
 * answer at all.
 *
 * What `by` is worth: the counting node's reading of the process that
 * asked at its socket, and no more. An agent on that machine that runs
 * outside its fence and drops the marks a session carries is read as
 * the person. So this is the word of `from`, never proof, and what is
 * done on it says whose word it was.
 */

import { setTimeout as delay } from "node:timers/promises";
import { isRecord } from "../internal/record.ts";
import { askStarted } from "../internal/reload/laid.ts";

/** A start the person asked, as the session's node says it. */
export interface PersonAsked {
	/** When the node that counted the start counted it, in milliseconds. */
	readonly at: number;
	/** The hash of what it was asked with, 64 small hex letters. */
	readonly words: string;
	/** The machine whose node said the person asked. */
	readonly from: string;
	/**
	 * Set where a cell asked the start and said the person typed for
	 * it: whose word that is, and what it reaches.
	 */
	readonly typed?: TypedBy;
}

/**
 * A cell's word that the person typed a line in its window asking a
 * review of `changes`, kept by the node that counted the start it
 * then asked.
 */
export interface TypedBy {
	/** The cell that asked the start, as the counting node stamped it. */
	readonly cell: string;
	/** The typed line's hash, as the cell said it. */
	readonly line: string;
	/** When the cell says the line was typed, in milliseconds. */
	readonly at: number;
	/** The changes the cell's harness read out of that line. */
	readonly changes: readonly string[];
}

/**
 * How long a node gets to say who asked a start: as long as any ask of
 * a seat's own hold, since a session starts when its machine is
 * busiest and a node that answers late would leave a review waiting.
 * A node from before it said who asked answers at once all the same.
 */
export const STARTED_WITHIN_MS = 10_000;

/**
 * How long a start may say it is still going before it is taken as
 * nobody's. Short beside {@link STARTED_WITHIN_MS}: a node keeps a
 * start's line as soon as the start is done, and a hold it keeps no
 * line of answers the same way for good.
 */
export const STARTED_GOING_MS = 3_000;

/** How long before a start still going is asked of again. */
export const STARTED_AGAIN_MS = 200;

/**
 * The person's ask in what a node answered `StartedOwn`, or nothing
 * where it says none whole.
 */
export function personAskedIn(answer: unknown): PersonAsked | undefined {
	const done = isRecord(answer) ? answer.Ok : undefined;
	const started = isRecord(done) ? done.StartedOwn : undefined;
	const asked = isRecord(started) ? started.asked : undefined;
	if (!isRecord(asked) || asked.by !== "person") return undefined;
	const { at, words, from } = asked;
	if (typeof at !== "number" || !Number.isFinite(at) || at <= 0) {
		return undefined;
	}
	if (typeof words !== "string" || !HASH.test(words)) return undefined;
	if (typeof from !== "string" || !MACHINE.test(from)) return undefined;
	return { at, words, from };
}

/** A hash as a node says one: 64 small hex letters. */
const HASH = /^[0-9a-f]{64}$/u;

/** A machine's name, which is said back to the session: a name's shape alone. */
const MACHINE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;

/**
 * Whether what a node answered `StartedOwn` is of a start still going:
 * it names the hold and says neither when nor who asked. A node keeps
 * a start's line only once the start is done, and a session that asks
 * as it boots can ask before then. Who asked is of that line, so an
 * answer that says it is done, whatever else it leaves out.
 */
function stillGoing(answer: unknown): boolean {
	const done = isRecord(answer) ? answer.Ok : undefined;
	const started = isRecord(done) ? done.StartedOwn : undefined;
	return (
		isRecord(started) && started.at === undefined && started.asked === undefined
	);
}

/**
 * Ask the node at `socket` who asked the start of the hold this process
 * runs in, and answer the person's ask where it says one. A start
 * still going is asked of again every `againMs` for `goingMs`: taken
 * as nobody's at once, the person's own ask would wait for their
 * second word whenever the session booted faster than its node wrote.
 * A node stopped before it wrote never says, and a hold its node keeps
 * no line of says the same for good: either is nobody's once `goingMs`
 * is up. No one answer is waited on past `withinMs`.
 */
export async function personAskedStart(
	socket: string,
	withinMs: number = STARTED_WITHIN_MS,
	againMs: number = STARTED_AGAIN_MS,
	goingMs: number = STARTED_GOING_MS,
): Promise<PersonAsked | undefined> {
	const began = Date.now();
	const going = began + Math.min(goingMs, withinMs);
	for (;;) {
		const left = began + withinMs - Date.now();
		if (left <= 0) return undefined;
		const answer = await askStarted(socket, left);
		if (!answer.ok) return undefined;
		if (!stillGoing(answer.said)) return personAskedIn(answer.said);
		if (Date.now() + againMs > going) return undefined;
		await delay(againMs);
	}
}
