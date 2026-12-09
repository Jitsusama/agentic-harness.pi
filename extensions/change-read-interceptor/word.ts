/**
 * Word of a change a session keeps reading, in place of its next read.
 *
 * A session waiting on CI or a merge reads the change again and again,
 * since nothing tells it when the change moves. The machine's node
 * already reads each change its cells sense, once for all of them, and
 * says what it read in the cell's tray (`lib/mesh/sensed.ts`). So a
 * change a session reads twice is sensed for it here, through the
 * session's watcher (`lib/mesh/sense-watch.ts`), and the session is
 * told once, by a background job's result, when the change comes to
 * rest: its checks settled, or the change merged, closed or out of the
 * merge queue. The word is written from the node's own fields, with no
 * read of the forge, and from fixed words alone: a field holding
 * anything else is said as unknown, so nothing a stranger wrote
 * crosses.
 *
 * Nothing is promised until the node tells of the change running. A
 * machine with no node, a node that refuses the want or one that never
 * reads the change tells nothing, and a session told to expect word
 * there would wait on silence. So the job is started, and the session
 * told to expect word, only at the node's own word that checks run or
 * a merge queue holds the change; a watch that hears no such word in
 * three minutes lets go in silence.
 *
 * What a node keeps of a change nobody sensed for a while may be old.
 * So word that a change rests is told at once only where the node read
 * it since this watch's want; a change the node merely still had at
 * rest is told after three minutes in which the node read nothing
 * else of it.
 *
 * A watch ends with its one telling, after two hours with none, or
 * with its job. It is carried to another process and watched on
 * there; a reload's new load watches it again through its own watcher
 * (`rearm`).
 *
 * The watch itself, which any unit a node tells of can be given, is
 * `lib/mesh/unit-word.ts`; here is what a change's is: its sense, how
 * the node's fields are read, when it rests and the words said.
 */

import type { CarriedWork } from "../../lib/jobs/index.ts";
import type { Taking } from "../../lib/jobs/take-up.ts";
import type { Sensed } from "../../lib/mesh/sensed.ts";
import { changeSense } from "../../lib/mesh/sensed-change.ts";
import {
	takeUpUnitWord,
	type Word,
	type WordDeps,
	type WordEnd,
	type WordSubject,
	watchUnitWord,
} from "../../lib/mesh/unit-word.ts";
import { type ChangeRead, readOf } from "./reads.ts";

/** The kind a carried watch for word of a change is written down as. */
export const WORD_WORK = "change-word";

/** The words a change's checks, state and place in a merge queue are said in. */
const WORDS = {
	checks: new Set(["none", "pending", "passing", "failing"]),
	state: new Set(["open", "merged", "closed"]),
	queue: new Set(["none", "queued", "running", "ejected"]),
} as const;

/** How a change stands, as far as a watch asks, in the node's words. */
export interface Stand {
	readonly checks: string;
	readonly state: string;
	readonly queue: string;
	/** When the node took what it says. */
	readonly at: string;
}

/** One field of what was told, in a word of its own or as unknown. */
function word(
	fields: Readonly<Record<string, readonly string[]>>,
	field: keyof typeof WORDS,
): string {
	const [value, ...more] = fields[field] ?? [];
	return value !== undefined && more.length === 0 && WORDS[field].has(value)
		? value
		: "unknown";
}

/**
 * How `record` says the change at `unit` stands, and whether the node
 * read that since the want: a want newly taken is told how a unit the
 * node already keeps stands with nothing named as changed (J181AW,
 * ea11cf64).
 */
function standIn(
	record: Sensed,
	unit: string,
): { stand: Stand; since: boolean } | undefined {
	const told = record.told.find((one) => one.unit === unit);
	if (told === undefined) return undefined;
	return {
		stand: {
			checks: word(told.fields, "checks"),
			state: word(told.fields, "state"),
			queue: word(told.fields, "queue"),
			at: told.at,
		},
		since: told.changed.length > 0,
	};
}

/**
 * Whether a change that stands so has nothing running on it: it is
 * merged or closed, or its checks have settled and no merge queue holds
 * it. A field in no word known here counts as nothing running: there
 * is nothing this could wait on, so no word is promised of it, and a
 * session waiting is told to read the change itself.
 */
export function atRest(stand: Stand): boolean {
	if (stand.state === "merged" || stand.state === "closed") return true;
	if (stand.checks === "pending") return false;
	return stand.queue !== "queued" && stand.queue !== "running";
}

/** A stand as a session is told it. */
function said(stand: Stand): string {
	return `checks ${stand.checks}, state ${stand.state}, merge queue ${stand.queue}`;
}

/** What a watch of `read`'s change goes by and is said in. */
function subjectOf(read: ChangeRead): WordSubject<Stand> {
	const { unit, label } = read;
	return {
		unit,
		label,
		sense: changeSense(unit),
		work: WORD_WORK,
		rested: "came to rest",
		standIn: (record) => standIn(record, unit),
		atRest,
		rests: (stand) =>
			`Word of ${label} from the machine's node (${stand.at}): ${said(stand)}. Nothing watches it for this session now: read it once for the rest.`,
		lastStood: (stands) =>
			stands === undefined
				? "The node told nothing of it."
				: `It last stood at ${said(stands)} (${stands.at}).`,
		note: (id, stands) =>
			`[harness] This session has read the state of ${label} more than once in ten minutes. The machine's node now watches it for this session (job ${id}): word comes as a message, as a background command's result does, once it comes to rest, with its checks settled or the change merged, closed or out of the merge queue. ${stands === undefined ? "The node reads it within a minute or two." : `As the node last read it (${stands.at}): ${said(stands)}.`} There is no need to read it again to wait: carry on with other work, or end the turn.`,
	};
}

/**
 * Watch for word of `read`'s change, telling `ended` why once it is
 * over. Answers why not, where no watcher will take it.
 */
export function watchWord(
	read: ChangeRead,
	deps: WordDeps,
	ended: (why: WordEnd) => void,
): Word | string {
	return watchUnitWord(subjectOf(read), deps, ended);
}

/**
 * Watch on, here, for the word a move carried in, under the job it had
 * and to the two hours it started with; nothing when the work is not a
 * watch this version can read, or names no change a read here would.
 * `held` is given the watch once it runs, and `ended` why once it is
 * over.
 */
export function takeUpWord(
	work: CarriedWork,
	deps: WordDeps,
	held: (word: Word) => void,
	ended: (unit: string, why: WordEnd) => void,
): Taking | undefined {
	return takeUpUnitWord(
		work,
		WORD_WORK,
		(unit) => {
			const read = readOf(unit);
			return read === undefined ? undefined : subjectOf(read);
		},
		deps,
		held,
		ended,
	);
}
