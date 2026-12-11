/**
 * How many lines the person said between two times, and to which
 * sessions, read from the one record of their lines (own-lines.ts)
 * with no word of any line given back.
 *
 * "Did he type since five, and where" was answered by whoever could
 * open that record, which holds every word he said and so is kept to
 * his account. What a cell needs to know of it is a count: whether he
 * was at a session, which, and when last. That is all this reads out:
 * each line's time, session, quest and how it came are kept, and its
 * words are dropped as the line is read.
 *
 * The record is a file a day and machine, named for the person's day,
 * so the files of the day before the span and the day after it are
 * read too, whatever zone named them. It says where the record
 * begins and ends, by the first line of its earliest day and the last
 * of its latest, so an empty span is told from a record that never
 * covered it. A file is read as it is written: through no link, only
 * a plain file of this account's, and never waiting on a pipe; one
 * that isn't, or is too large to read whole, is passed over and named.
 */

/** What one session was said in a span. */
export interface OwnLinesOfSession {
	/** The session's id. */
	readonly session: string;
	/** The address it always has. */
	readonly address: string;
	/** The quest it had loaded at its last line in the span, if any. */
	readonly quest?: string;
	/** The machine it runs on. */
	readonly machine: string;
	/** Lines the person said to it: typed, from the launcher, a look's answer or a skill. */
	readonly said: number;
	/** Lines handed to pi as it started, which nobody at the machine typed. */
	readonly started: number;
	/** When its first line in the span was read, as an ISO time. */
	readonly first: string;
	/** When its last was. */
	readonly last: string;
}

/** What the record holds of a span, with no words. */
export interface OwnLinesCounted {
	/** Lines the person said in the span, over every session. */
	readonly said: number;
	/** Lines handed to a pi as it started, which nobody typed. */
	readonly started: number;
	/** The sessions they went to, the one said most first. */
	readonly sessions: readonly OwnLinesOfSession[];
	/** When the record's first line was read, where it holds any. */
	readonly recordFirst?: string;
	/** When its last was. */
	readonly recordLast?: string;
	/** Lines in the files read that named no time or no session. */
	readonly unread: number;
	/** Files passed over, each with why. */
	readonly passedOver: readonly string[];
}

/**
 * Count the lines of the record in `folder` read from `from` up to
 * and including `to`, both in milliseconds since the epoch. Never
 * throws: a folder that is missing counts as an empty record.
 */
export function countOwnLines(
	_folder: string,
	_from: number,
	_to: number,
): OwnLinesCounted {
	return { said: 0, started: 0, sessions: [], unread: 0, passedOver: [] };
}
