/**
 * Word of a Slack thread or channel a session keeps reading, in place
 * of its next read.
 *
 * A session waiting on a reply reads the thread again and again, since
 * nothing tells it when one arrives. The machine's node reads each
 * thread its cells sense, once for all of them, so a thread a session
 * reads twice is sensed for it, for its newest message and its count
 * of replies, and the session is told once, by a background job's
 * result, when the node reads that either moved. The watch itself is
 * `lib/mesh/unit-word.ts`; here is what a thread's is.
 *
 * A want newly taken is told at once how the thread stands, with
 * nothing named as changed: that first word is the node saying it
 * reads the thread, and only then is word promised. A node that takes
 * the want and never reads it, as one does for a direct message or in
 * a realm with no Slack, tells nothing, and the watch lets go in
 * silence. A later word naming nothing as changed, as a reload's new
 * watcher is told, says nothing: a reply that arrived in that gap is
 * told with the next.
 *
 * The word is written from the node's own fields and from fixed words
 * alone: a time or a count in any other shape is said as unknown, so
 * nothing a stranger wrote crosses. It says that the thread moved,
 * never what was said in it: the session reads that once, itself.
 */

import type { CarriedWork } from "../../lib/jobs/index.ts";
import type { Taking } from "../../lib/jobs/take-up.ts";
import type { Sensed } from "../../lib/mesh/sensed.ts";
import {
	takeUpUnitWord,
	type Word,
	type WordDeps,
	type WordEnd,
	type WordSubject,
	watchUnitWord,
} from "../../lib/mesh/unit-word.ts";
import { readOf, type SlackRead } from "./reads.ts";

/** The kind a carried watch for word of a thread or channel is written down as. */
export const SLACK_WORD_WORK = "slack-word";

/** The sense a watch of `unit`, a thread or a channel, goes by. */
export function slackSense(read: SlackRead): string {
	return `${read.unit} on=latest,replies`;
}

/** The shapes a thread's newest message's time and its count of replies are said in. */
const SHAPES = {
	latest: /^\d{1,12}\.\d{1,9}$/,
	replies: /^\d{1,9}$/,
} as const;

/** How a thread stands, in the node's words. */
interface Stand {
	readonly latest: string;
	readonly replies: string;
	/** When the node took what it says. */
	readonly at: string;
}

/** One field of what was told, in its own shape or as unknown. */
function field(
	fields: Readonly<Record<string, readonly string[]>>,
	name: keyof typeof SHAPES,
): string {
	const [value, ...more] = fields[name] ?? [];
	return value !== undefined && more.length === 0 && SHAPES[name].test(value)
		? value
		: "unknown";
}

/**
 * How `record` says the thread at `unit` stands, and whether the node
 * read that it moved since the want.
 */
function standIn(
	record: Sensed,
	unit: string,
): { stand: Stand; since: boolean } | undefined {
	const told = record.told.find((one) => one.unit === unit);
	if (told === undefined) return undefined;
	return {
		stand: {
			latest: field(told.fields, "latest"),
			replies: field(told.fields, "replies"),
			at: told.at,
		},
		since: told.changed.length > 0,
	};
}

/** What a watch of what `read` read goes by and is said in. */
function subjectOf(read: SlackRead): WordSubject<Stand> {
	const { unit, label } = read;
	return {
		unit,
		label,
		sense: slackSense(read),
		work: SLACK_WORD_WORK,
		rested: "moved",
		standIn: (record) => standIn(record, unit),
		// The first word is the node saying it reads the thread, a move
		// named in it or not: the wait begins there. After it, a word
		// that names a change is the move waited for.
		atRest: (_stand, how) => how.promised && how.since,
		rests: (stand) =>
			`Word of ${label} from the machine's node (${stand.at}): it moved; its newest message is at ${stand.latest}, with ${stand.replies} replies. Nothing watches it for this session now: read it once, on from the last message you saw.`,
		lastStood: (stands) =>
			stands === undefined
				? "The node told nothing of it."
				: `It last stood with its newest message at ${stands.latest} and ${stands.replies} replies (${stands.at}).`,
		note: (id) =>
			`[harness] This session has read ${label} more than once in ten minutes. The machine's node now watches it for this session (job ${id}): word comes as a message, as a background command's result does, once a message or a reply arrives there. There is no need to read it again to wait: carry on with other work, or end the turn.`,
	};
}

/**
 * Watch for word of what `read` read, telling `ended` why once it is
 * over. Answers why not, where no watcher will take it.
 */
export function watchSlackWord(
	read: SlackRead,
	deps: WordDeps,
	ended: (why: WordEnd) => void,
): Word | string {
	return watchUnitWord(subjectOf(read), deps, ended);
}

/**
 * Watch on, here, for the word a move carried in, under the job it had
 * and to the two hours it started with; nothing when the work is not a
 * watch this version can read, or names no thread or channel. `held`
 * is given the watch once it runs, and `ended` why once it is over.
 */
export function takeUpSlackWord(
	work: CarriedWork,
	deps: WordDeps,
	held: (word: Word) => void,
	ended: (unit: string, why: WordEnd) => void,
): Taking | undefined {
	return takeUpUnitWord(
		work,
		SLACK_WORD_WORK,
		(unit) => {
			const read = readOf(unit);
			return read === undefined ? undefined : subjectOf(read);
		},
		deps,
		held,
		ended,
	);
}
