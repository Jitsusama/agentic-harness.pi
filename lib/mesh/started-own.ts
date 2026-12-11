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
 *
 * A second road, for a start a cell asked after its person typed for
 * it there: the node says which cell asked (`asked_of`: its address,
 * when, the hash of what the start was asked with, and how many of
 * the person's own windows were joined to that cell as it asked) and
 * what the cell said of the typed line (`typed`, lib/mesh/typed-
 * claim.ts). The two are taken together or not at all, and only where
 * the person was joined: a cell nobody was looking at has no line of
 * theirs to speak of. What that is worth is less again: the cell's
 * word about its own window, beside the node's word about who asked
 * and who was joined. A start taken this way says both.
 */

import { setTimeout as delay } from "node:timers/promises";
import { isRecord } from "../internal/record.ts";
import { askStarted } from "../internal/reload/laid.ts";
import { isAddress } from "./address.ts";
import { typedClaimIn } from "./typed-claim.ts";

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
	if (!isRecord(started)) return undefined;
	const { asked } = started;
	if (!isRecord(asked) || asked.by !== "person") return typedBy(started);
	const { at, words, from } = asked;
	if (typeof at !== "number" || !Number.isFinite(at) || at <= 0) {
		return undefined;
	}
	if (typeof words !== "string" || !HASH.test(words)) return undefined;
	if (typeof from !== "string" || !MACHINE.test(from)) return undefined;
	return { at, words, from };
}

/** What `from` says where the session's own node counted the start. */
const THIS_MACHINE = "this machine";

/**
 * The ask in a `StartedOwn` answer that says no ask of the person's
 * own: a cell's, for a line it says they typed, where the node says
 * they were joined to that cell. Nothing where either half is absent
 * or out of shape, or nobody was joined.
 */
function typedBy(started: Record<string, unknown>): PersonAsked | undefined {
	const of = started.asked_of;
	const claim = typedClaimIn(started.typed);
	if (!isRecord(of) || claim === undefined) return undefined;
	const { address, at, words, joined } = of;
	const from = of.from ?? THIS_MACHINE;
	if (typeof address !== "string" || !isAddress(address)) return undefined;
	if (typeof at !== "number" || !Number.isFinite(at) || at <= 0) {
		return undefined;
	}
	if (typeof words !== "string" || !HASH.test(words)) return undefined;
	if (typeof joined !== "number" || !Number.isInteger(joined) || joined < 1) {
		return undefined;
	}
	if (
		typeof from !== "string" ||
		(of.from !== undefined && !MACHINE.test(from))
	) {
		return undefined;
	}
	return { at, words, from, typed: { cell: address, ...claim } };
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
		isRecord(started) &&
		started.at === undefined &&
		started.asked === undefined &&
		started.asked_of === undefined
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
	const kept = await keptStart(socket, withinMs, againMs, goingMs);
	return personAskedIn(typeof kept === "string" ? undefined : kept.said);
}

/**
 * What a node said of a start once its line is kept; or that the
 * start was still `going` when its time was up; or that the node was
 * `silent`, giving no answer that reads.
 */
type Kept = { readonly said: unknown } | "going" | "silent";

/**
 * What the node at `socket` says of this process's start once its
 * line is kept, or once `says` finds in it what was asked for; else
 * which way no such answer came in time.
 */
async function keptStart(
	socket: string,
	withinMs: number,
	againMs: number,
	goingMs: number,
	says: (answer: unknown) => boolean = () => false,
): Promise<Kept> {
	const began = Date.now();
	const going = began + Math.min(goingMs, withinMs);
	for (;;) {
		const left = began + withinMs - Date.now();
		if (left <= 0) return "going";
		const answer = await askStarted(socket, left);
		if (!answer.ok) return "silent";
		if (says(answer.said) || !stillGoing(answer.said)) {
			return { said: answer.said };
		}
		if (Date.now() + againMs > going) return "going";
		await delay(againMs);
	}
}

/**
 * Whether what a node answered `StartedOwn` says the start has no
 * person: `unattended`, a word of its own beside who asked and never
 * inside it, said only as `true`. A node leaves it out of every other
 * start, so a node from before it said this says a person may be
 * there, as every start was read before.
 *
 * What it is worth: the node's word about a start it counted, as who
 * asked is. A session says nothing of this for itself, since one that
 * could would silence its own asks, or claim a person it hasn't.
 */
export function unattendedIn(answer: unknown): boolean {
	const done = isRecord(answer) ? answer.Ok : undefined;
	const started = isRecord(done) ? done.StartedOwn : undefined;
	return isRecord(started) && started.unattended === true;
}

/**
 * Ask the node at `socket` whether the start of the hold this process
 * runs in has no person. A start still going is asked of again as
 * {@link personAskedStart} asks, unless it says the word already; an
 * answer that doesn't say so, and a start still going when its time
 * is up, is a start like any other. A node that gives no answer says
 * nothing, which is not a start with a person: the asker may ask
 * again. No one answer is waited on past the time a start still
 * going is given, since every session's start waits on this.
 */
export async function startUnattended(
	socket: string,
	withinMs: number = STARTED_GOING_MS,
	againMs: number = STARTED_AGAIN_MS,
	goingMs: number = STARTED_GOING_MS,
): Promise<boolean | undefined> {
	const kept = await keptStart(
		socket,
		withinMs,
		againMs,
		goingMs,
		unattendedIn,
	);
	if (kept === "silent") return undefined;
	return kept !== "going" && unattendedIn(kept.said);
}
