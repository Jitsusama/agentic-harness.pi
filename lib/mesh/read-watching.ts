/**
 * A session's reads of each unit of one kind, and the watch a second
 * read within ten minutes starts.
 *
 * One read is a look, and so are two in one breath, as a `view` and
 * a `checks` in one turn are. A second look within ten minutes is a
 * session waiting by looking, which is what a watch for word
 * (`unit-word.ts`) takes over: the read still runs, and where word can
 * be promised its result is followed by a note that says so, so the
 * session stops reading to wait. Every read while word is promised is
 * told the same.
 *
 * A machine where nothing tells is found out by trying, and then left
 * alone for ten minutes rather than tried at every read; so is a unit
 * that stayed at rest, which a session reads for something else. Once
 * the node has told this session of any unit, one it tells nothing of
 * is left alone by itself. A watch the person or the session stopped
 * is not started again for that unit.
 */

import type { Taking } from "../jobs/take-up.ts";
import type { SenseWatcher } from "./sense-watch.ts";
import type { Word, WordDeps, WordEnd } from "./unit-word.ts";

/** How close two looks at a unit are for the second to be a wait. */
export const WITHIN_MS = 10 * 60_000;

/** How close two reads of a unit are to be one look. */
export const APART_MS = 20_000;

/**
 * The longest a read's result waits to learn whether word can be
 * promised: a node takes a want within a second of its presence saying
 * it, and a read is not held longer for it. The node's first word of
 * the unit ends the wait sooner.
 */
export const PROMISE_WAIT_MS = 3_000;

/** How long nothing is tried again after a try found nothing to wait for. */
export const QUIET_MS = 10 * 60_000;

/**
 * The most units one kind of read is watched for at once in a session,
 * where the kind says no other. A cell may say sixteen senses, each
 * kind of read holds its own, and what the kinds leave is for what the
 * session asks for itself and for the review tool's watches: so a new
 * kind says how many it takes ({@link newReadWatching}), and the
 * kinds together leave six.
 */
export const WATCHES_MOST = 6;

/** One unit's reads by a session, and its watch while one stands. */
interface Reading {
	/** When each look within the last ten minutes was. */
	times: number[];
	word?: Word;
	quietUntil?: number;
	/** Whether its watch was stopped on purpose, so none is started again. */
	stopped?: boolean;
}

/** What a session's reads of one kind are kept in. */
export interface ReadWatching {
	readonly units: Map<string, Reading>;
	/** Until when no watch is tried, nothing here having told. */
	untoldUntil?: number;
	/** Whether the node told this session of a unit whose watch is over. */
	nodeTells?: boolean;
	/** The most units watched at once; {@link WATCHES_MOST} where unsaid. */
	readonly most?: number;
}

/** A session that has read nothing yet, watched for `most` units at once. */
export function newReadWatching(most: number = WATCHES_MOST): ReadWatching {
	return { units: new Map(), most };
}

/** What counting reads runs by. */
export interface ReadDeps extends WordDeps {
	/** Let `ms` pass. */
	readonly wait: (ms: number) => Promise<void>;
}

/** The reads kept of `unit`, begun where there are none. */
function readingOf(state: ReadWatching, unit: string): Reading {
	let reading = state.units.get(unit);
	if (reading === undefined) {
		reading = { times: [] };
		state.units.set(unit, reading);
	}
	return reading;
}

/**
 * Leave alone a while what told nothing: the one unit where the node
 * has told this session of another, and every unit where it never
 * has, since no node may tell here at all.
 */
function quiet(state: ReadWatching, reading: Reading, now: number): void {
	let tells = state.nodeTells === true;
	for (const one of state.units.values()) tells ||= one.word?.heard() === true;
	if (tells) reading.quietUntil = now + QUIET_MS;
	else state.untoldUntil = now + QUIET_MS;
}

/** Forget a watch that is over, and leave what it found alone a while. */
function over(
	state: ReadWatching,
	unit: string,
	why: WordEnd,
	now: number,
): void {
	const reading = readingOf(state, unit);
	if (reading.word?.heard()) state.nodeTells = true;
	delete reading.word;
	reading.times = [];
	if (why === "stopped") reading.stopped = true;
	if (why === "rest") reading.quietUntil = now + QUIET_MS;
	if (why === "untold") quiet(state, reading, now);
}

/**
 * Count one read of `unit`, starting a watch with `watch` on the
 * second within ten minutes. Answers what to say beside the read's
 * result, where word of the unit can be promised.
 */
export async function countUnitRead(
	state: ReadWatching,
	unit: string,
	deps: ReadDeps,
	watch: (ended: (why: WordEnd) => void) => Word | string,
): Promise<string | undefined> {
	const now = deps.now();
	const reading = readingOf(state, unit);
	if (reading.word !== undefined) return reading.word.note();
	if (reading.stopped) return undefined;
	const last = reading.times[reading.times.length - 1];
	if (last !== undefined && now - last < APART_MS) return undefined;
	reading.times = [...reading.times.filter((at) => now - at < WITHIN_MS), now];
	if (reading.times.length < 2) return undefined;
	if ((state.untoldUntil ?? 0) > now || (reading.quietUntil ?? 0) > now) {
		return undefined;
	}
	let standing = 0;
	for (const one of state.units.values()) {
		if (one.word !== undefined) standing += 1;
	}
	if (standing >= (state.most ?? WATCHES_MOST)) return undefined;
	const word = watch((why) => over(state, unit, why, deps.now()));
	if (typeof word === "string") {
		quiet(state, reading, now);
		return undefined;
	}
	// Over already, where what the watcher said at once ended it.
	if (word.ended()) return undefined;
	reading.word = word;
	await Promise.race([word.promised, deps.wait(PROMISE_WAIT_MS)]);
	return word.note();
}

/** Watch on through a new load's watcher, for each watch that stands. */
export function rearmWords(
	state: ReadWatching,
	watcher: () => SenseWatcher | undefined,
): void {
	for (const reading of state.units.values()) reading.word?.rearm(watcher);
}

/**
 * Take up, in this session, a watch a move carried in: `takeUp` is
 * given how to keep the watch once it runs and what to do at its end.
 */
export function takeUpUnitRead(
	state: ReadWatching,
	deps: Pick<WordDeps, "now">,
	takeUp: (
		held: (word: Word) => void,
		ended: (unit: string, why: WordEnd) => void,
	) => Taking | undefined,
): Taking | undefined {
	return takeUp(
		(word) => {
			readingOf(state, word.unit).word = word;
		},
		(unit, why) => over(state, unit, why, deps.now()),
	);
}
