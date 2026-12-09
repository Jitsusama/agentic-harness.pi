/**
 * Word of a Slack thread or channel a session keeps reading, in place
 * of its next read.
 *
 * A session waiting on a reply reads the thread again and again, since
 * nothing tells it when one arrives. The machine's node reads each
 * thread its cells sense, once for all of them, so a thread a session
 * reads twice is sensed for it, and the session is told once, by a
 * background job's result, when the node reads that it moved. A
 * thread is sensed for its newest message and its count of replies; a
 * channel has no such count, so it is sensed, and said, by its newest
 * message alone. The watch itself is `lib/mesh/unit-word.ts`; here is
 * what a thread's is.
 *
 * The first word of a sense is how the thread stands, whatever the
 * node names in it as changed. For a watch begun afresh that word is
 * the node saying it reads the thread, and only then is word
 * promised: a node that takes the want and never reads it, as one
 * does for a direct message or in a realm it reads no Slack for,
 * tells nothing, and the watch lets go in silence. A reload and a
 * move say the sense again, and that first word is held against how
 * the watch last knew the thread stood: the same, it says nothing;
 * another newest message or count, a reply arrived while nothing
 * watched, and it is told. After the first, a word tells where the
 * node names a change in it.
 *
 * The word is written from the node's own fields and from fixed words
 * alone: a time or a count in any other shape is said as unknown, so
 * nothing a stranger wrote crosses, and what a move's record says of
 * how the thread stood is read the same way. It says that the thread
 * moved, never what was said in it: the session reads that once,
 * itself.
 */

import { isRecord } from "../../lib/internal/record.ts";
import type { CarriedWork } from "../../lib/jobs/index.ts";
import type { Taking } from "../../lib/jobs/take-up.ts";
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

/** The sense a watch of what `read` read goes by. */
export function slackSense(read: SlackRead): string {
	return `${read.unit} on=${read.thread ? "latest,replies" : "latest"}`;
}

/** What is said where a field is in no shape of its own. */
const UNKNOWN = "unknown";

/** The shapes a message's time, a count of replies and the node's own time are said in. */
const SHAPES = {
	latest: /^\d{1,12}\.\d{1,9}$/,
	replies: /^\d{1,9}$/,
	at: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/,
} as const;

/** How a thread or a channel stands, in the node's words. */
interface Stand {
	readonly latest: string;
	/** A thread's count of replies; a channel has none. */
	readonly replies?: string;
	/** When the node took what it says. */
	readonly at: string;
}

/** `value` where it is one string in the shape `name` is said in, or unknown. */
function shaped(name: keyof typeof SHAPES, value: unknown): string {
	return typeof value === "string" && SHAPES[name].test(value)
		? value
		: UNKNOWN;
}

/** One field of what was told: its one value in its own shape, or unknown. */
function field(
	fields: Readonly<Record<string, readonly string[]>>,
	name: "latest" | "replies",
): string {
	const values = fields[name] ?? [];
	return shaped(name, values.length === 1 ? values[0] : undefined);
}

/** Whether two sayings of one field are both known, and differ. */
function differs(before: string | undefined, now: string | undefined): boolean {
	return (
		before !== undefined &&
		now !== undefined &&
		before !== UNKNOWN &&
		now !== UNKNOWN &&
		before !== now
	);
}

/** A thread's count of replies after `join`, and nothing for a channel. */
function replies(stand: Stand, join: string): string {
	return stand.replies === undefined ? "" : `${join}${stand.replies} replies`;
}

/** What a watch of what `read` read goes by and is said in. */
function subjectOf(read: SlackRead): WordSubject<Stand> {
	const { unit, label, thread } = read;
	return {
		unit,
		label,
		sense: slackSense(read),
		work: SLACK_WORD_WORK,
		rested: "moved",
		standIn: (record, known) => {
			const told = record.told.find((one) => one.unit === unit);
			if (told === undefined) return undefined;
			const stand: Stand = {
				latest: field(told.fields, "latest"),
				...(thread ? { replies: field(told.fields, "replies") } : {}),
				at: shaped("at", told.at),
			};
			// A sense's first word is how it stands, whatever it names as
			// changed: news only against how the watch last knew it stood.
			const since = known.first
				? differs(known.last?.latest, stand.latest) ||
					differs(known.last?.replies, stand.replies)
				: told.changed.length > 0;
			return { stand, since };
		},
		// Until a job holds the wait there is nothing to tell a move to:
		// the first word is where the wait begins.
		atRest: (_stand, how) => how.promised && how.since,
		rests: (stand) =>
			`Word of ${label} from the machine's node (${stand.at}): it moved; its newest message is at ${stand.latest}${replies(stand, ", with ")}. Nothing watches it for this session now: read it once, on from the last message you saw.`,
		lastStood: (stand) =>
			stand === undefined
				? "The node told nothing of it."
				: `It last stood with its newest message at ${stand.latest}${replies(stand, " and ")} (${stand.at}).`,
		note: (id) =>
			`[harness] This session has read ${label} more than once in ten minutes. The machine's node now watches it for this session (job ${id}): word comes as a message, as a background command's result does, once a message or a reply arrives there. There is no need to read it again to wait: carry on with other work, or end the turn.`,
		kept: {
			as: (stand) => ({ ...stand }),
			from: (value) =>
				isRecord(value)
					? {
							latest: shaped("latest", value.latest),
							...(thread ? { replies: shaped("replies", value.replies) } : {}),
							at: shaped("at", value.at),
						}
					: undefined,
		},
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
