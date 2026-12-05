/**
 * A session's reads of each change's state, and the watch a second
 * read within ten minutes starts.
 *
 * One read is a look, and so are two in one breath, as a `view` and
 * a `checks` in one turn are. A second look within ten minutes is a
 * session waiting by looking, which is what `word.ts` takes over: the
 * read still runs, and where word can be promised its result is
 * followed by a note that says so, so the session stops reading to
 * wait. Every read while word is promised is told the same.
 *
 * A machine where nothing tells is found out by trying, and then left
 * alone for ten minutes rather than tried at every read; so is a
 * change that stayed at rest, which a session reads for something
 * else. Once the node has told this session of any change, a change
 * it tells nothing of is left alone by itself. A watch the person or
 * the session stopped is not started again for that change.
 */

import type { CarriedWork } from "../../lib/jobs/index.ts";
import type { Taking } from "../../lib/jobs/take-up.ts";
import type { SenseWatcher } from "../../lib/mesh/sense-watch.ts";
import type { ChangeRead } from "./reads.ts";
import {
	takeUpWord,
	type Word,
	type WordDeps,
	type WordEnd,
	watchWord,
} from "./word.ts";

/** How close two looks at a change are for the second to be a wait. */
export const WITHIN_MS = 10 * 60_000;

/** How close two reads of a change are to be one look. */
export const APART_MS = 20_000;

/**
 * The longest a read's result waits to learn whether word can be
 * promised: a node takes a want within a second of its presence saying
 * it (J181AW, ea11cf64), and a read is not held longer for it. The
 * node's first word of the change ends the wait sooner.
 */
export const PROMISE_WAIT_MS = 3_000;

/** How long nothing is tried again after a try found nothing to wait for. */
export const QUIET_MS = 10 * 60_000;

/**
 * The most changes a session is watched for at once. A cell may say
 * sixteen senses, and the rest are left for what the session asks for
 * itself and for the review tool's watches.
 */
export const WATCHES_MOST = 6;

/** One change's reads by a session, and its watch while one stands. */
interface Reading {
	/** When each look within the last ten minutes was. */
	times: number[];
	word?: Word;
	quietUntil?: number;
	/** Whether its watch was stopped on purpose, so none is started again. */
	stopped?: boolean;
}

/** What a session's reads of changes are kept in. */
export interface ReadWatching {
	readonly units: Map<string, Reading>;
	/** Until when no watch is tried, nothing here having told. */
	untoldUntil?: number;
	/** Whether the node told this session of a change whose watch is over. */
	nodeTells?: boolean;
}

/** A session that has read no change yet. */
export function newReadWatching(): ReadWatching {
	return { units: new Map() };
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
 * Leave alone a while what told nothing: the one change where the
 * node has told this session of another, and every change where it
 * never has, since no node may tell here at all.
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
 * Count one read of a change, starting a watch on the second within
 * ten minutes. Answers what to say beside the read's result, where
 * word of the change can be promised.
 */
export async function countRead(
	state: ReadWatching,
	read: ChangeRead,
	deps: ReadDeps,
): Promise<string | undefined> {
	const now = deps.now();
	const reading = readingOf(state, read.unit);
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
	if (standing >= WATCHES_MOST) return undefined;
	const word = watchWord(read, deps, (why) =>
		over(state, read.unit, why, deps.now()),
	);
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

/** Take up, in this session, a watch a move carried in. */
export function takeUpRead(
	state: ReadWatching,
	work: CarriedWork,
	deps: WordDeps,
): Taking | undefined {
	return takeUpWord(
		work,
		deps,
		(word) => {
			readingOf(state, word.unit).word = word;
		},
		(unit, why) => over(state, unit, why, deps.now()),
	);
}
