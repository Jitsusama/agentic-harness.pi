/**
 * A session's record said as data: its log's lines, unchanged.
 *
 * The person's portal shows a session's history as a page he moves
 * through, for a session on his own machine and one on another alike.
 * A window on a session is given a painted screen and nothing else,
 * so the history is read where it is kept: the session's log, on the
 * machine the session runs on, by a program run there
 * (scripts/pi-record.ts) that prints what this reader says, a line of
 * JSON each. It reads the file and asks nothing of the session, so a
 * parked or ended session answers as a running one does, and a plain
 * pi as one a host holds.
 *
 * What is said, in order:
 *
 * - `page`, first and once, only where the newest were asked for by
 *   a count: the count, and where asked the entry read before and
 *   that each entry is lean. The program says it, not `following`,
 *   and no line of a log is ever said as one: a log's lines are said
 *   as entries or not at all;
 * - `header`: the log's first line, where it is a session's;
 * - `entry`: each entry the log holds, in the order written and
 *   unchanged, the ones holding no words too. Nothing is left out and
 *   no branch is chosen: a reader walks each entry's `parentId`
 *   itself, so it can show what a compaction summarised and a branch
 *   left behind;
 * - `caught-up`, once: everything written before it was said has been
 *   said, and `last` is the entry the log ended at then. What follows
 *   is each entry as it lands.
 *
 * A reader that holds the record up to an entry names it, and is told
 * only what was written after it. Where the log holds no such entry
 * (it rolled over, or it is another session's) the answer starts from
 * the first and `caught-up` names the entry as `unheld`, rather than
 * refusing: the reader then takes each id once.
 *
 * A log is only ever added to, a line at a time. A line still being
 * written is held until its end is read. A line that is no entry (no
 * JSON, no object, no id) is passed over, as is one longer than the
 * longest read, which is read past and never held. A log that isn't
 * written yet is caught up with nothing, and is said once it is found:
 * from its first line, or from its newest where those were asked for,
 * with no `first` then, since `caught-up` was said before. A log that was found and can't be opened, or
 * read, is a fault its caller is thrown, never a record caught up with
 * nothing. A long log is said a part at a call, so its whole is never
 * held at once.
 *
 * A long record is asked for from its newest, since that is where a
 * page of it opens (Joel, 11 December: "more recent first is what I
 * would want, and I would want to be able to engage with it right
 * away"). An ask that names how many (`last`) is answered that many
 * of the newest entries, in the order written, found by reading the
 * log back from its end: no further than those entries, so a log of
 * hundreds of megabytes answers as fast as a short one. With an
 * entry to read `before`, it is answered that many of the entries
 * written before that one, and nothing follows. With one to read
 * `after`, no more than that many of the newest written after it.
 * `caught-up` then names the earliest entry said as `first`, and
 * says as `earlier` whether the log holds an entry written before
 * it, so a reader knows whether to ask for the ones before. An
 * answer to `before` names no `last`: it did not reach the log's
 * end. Where the log holds no entry named to read `before`, nothing
 * of it is said and `caught-up` names that entry as `unheld`, alone.
 * An entry to read `after` is `unheld` only where the read back
 * reached the log's first line without it: one that lies before the
 * newest asked for is never looked for, and `caught-up` then says
 * `gap`, since what was said does not join what the reader holds. A
 * `before` asked where no log is written names its entry `unheld`.
 * A log that holds an id twice is read `before` its newest holder,
 * so a reader walking back stops at a `first` it already holds.
 *
 * Asked to (`lean`), each entry is said as the little a page shows
 * of it (record-lean.ts), however the entries were asked for.
 *
 * Not said here: the logs this one rolled over from, which hold what
 * its compactions summarised. A log that became shorter than what
 * was read of it is read no further, and one that became shorter
 * while it was read back is a fault thrown. Read back from its end, a line
 * is read whole to be told for an entry, so a line of many megabytes
 * among the newest costs its reading, though lean it is not said.
 */

import { closeSync, readSync } from "node:fs";
import { isRecord } from "../record.ts";
import { type Opened, opened } from "./recall-lines.ts";
import { leanEntry } from "./record-lean.ts";

/** How much of a log is read at once. */
const CHUNK_BYTES = 1024 * 1024;

/**
 * How much of a log one call for more reads, so whoever prints what it
 * says holds a part of a long log at a time and never the whole.
 */
const AT_ONCE_BYTES = 8 * 1024 * 1024;

/** The longest line read as an entry, as a recall's reader holds it. */
const LONGEST_LINE_BYTES = 64 * 1024 * 1024;

/** The most of the newest entries one ask is answered. */
const MOST_NEWEST = 2000;

const NEWLINE = 0x0a;

/** A session's or an entry's id: letters, digits, `-` and `_`, so it is no path. */
const PLAIN_ID = /^[A-Za-z0-9_-]{1,96}$/;

/** One line of a record as it is said. */
export type RecordLine =
	| { readonly type: "header"; readonly header: Record<string, unknown> }
	| { readonly type: "entry"; readonly entry: Record<string, unknown> }
	| {
			readonly type: "caught-up";
			/** The entry the log ended at, where it holds one. */
			readonly last?: string;
			/** The entry asked after, where the log doesn't hold it. */
			readonly unheld?: string;
			/** The earliest entry said, where the newest were asked for. */
			readonly first?: string;
			/** Whether the log holds an entry written before that one. */
			readonly earlier?: boolean;
			/** Set where the newest said did not reach the entry asked after. */
			readonly gap?: true;
	  };

/** The sizes a read is held to, for a test to make small. */
export interface RecordBounds {
	readonly chunkBytes?: number;
	readonly longestLineBytes?: number;
	readonly atOnceBytes?: number;
}

/** A record being followed. */
export interface Following {
	/**
	 * Says through `say` the lines not yet said, a part of a long log
	 * at a time, and whether more of the log is written than was said:
	 * where it is, ask again at once. Throws where the log it found
	 * can't be opened or read.
	 */
	more(say: (line: RecordLine) => void): boolean;
}

/** An ask for a session's record. */
export interface RecordAsk {
	readonly session: string;
	/** The entry its asker holds the record up to. */
	readonly after?: string;
	/** Whether it goes on to say each entry as it lands. */
	readonly follow: boolean;
	/** How many of the newest entries it asks for, read from the log's end. */
	readonly last?: number;
	/** The entry the ones it asks for were written before. */
	readonly before?: string;
	/** Whether each entry is said as the little a page shows of it. */
	readonly lean?: true;
}

/** Which of a log's entries a record says, and how much of each. */
export type RecordWindow = Pick<RecordAsk, "last" | "before" | "lean">;

/**
 * The line that opens an answer to a count. The program prints it
 * and `following` never says it, so it is no {@link RecordLine}.
 */
export interface PageLine {
	readonly type: "page";
	/** How many of the newest entries were asked for: a count, not an id. */
	readonly last: number;
	/** The entry they were asked for before, where one was named. */
	readonly before?: string;
	/** Set where each entry is said lean. */
	readonly lean?: true;
}

/**
 * The line that says an answer is a page of the newest, or nothing
 * where the ask named no count. It is said before the header, for an
 * asker whose count may never have reached a reader: an older reader
 * refuses the count, but a node between may drop it. A `page` first
 * means a page follows. A header first means one of two things, told
 * apart at the answer's end: a `caught-up` that says `first` or
 * `earlier` closes a page from a reader before this line, which
 * paged and did not say so, and one that says neither closes the
 * whole log, oldest first. A `before` such a reader does not hold
 * says `unheld` and no entry, and a session with no log says neither
 * word and no entry, paged or not. `lean` alone says no page line: it
 * cuts each entry and pages nothing. An asker passes over a line
 * whose type it doesn't know, as it does this one before it knew it.
 */
export function pageLine(window: RecordWindow): PageLine | undefined {
	if (window.last === undefined) return undefined;
	return {
		type: "page",
		last: window.last,
		...(window.before === undefined ? {} : { before: window.before }),
		...(window.lean === true ? { lean: true as const } : {}),
	};
}

/** Why an ask is none. */
interface Refused {
	readonly refused: string;
}

const ASKED = new Set(["session", "after", "follow", "last", "before", "lean"]);

/**
 * The ask `said` is, or why it is none, in words that name nothing it
 * asked for. A word it doesn't know is refused rather than passed
 * over, so an asker of a newer reader learns that this one is older.
 */
export function recordAsk(said: unknown): RecordAsk | Refused {
	if (!isRecord(said)) return { refused: "the ask is no object" };
	if (Object.keys(said).some((word) => !ASKED.has(word)))
		return { refused: "the ask holds a word this reader doesn't know" };
	const { session, after, follow, last, before, lean } = said;
	if (typeof session !== "string" || !PLAIN_ID.test(session))
		return { refused: "the ask names no session by a plain id" };
	if (
		after !== undefined &&
		(typeof after !== "string" || !PLAIN_ID.test(after))
	)
		return { refused: "the entry to read after is no plain id" };
	if (follow !== undefined && typeof follow !== "boolean")
		return { refused: "whether it follows is neither true nor false" };
	if (lean !== undefined && typeof lean !== "boolean")
		return { refused: "whether it is said lean is neither true nor false" };
	if (
		last !== undefined &&
		(typeof last !== "number" ||
			!Number.isInteger(last) ||
			last < 1 ||
			last > MOST_NEWEST)
	)
		return {
			refused: `how many of the newest it asks for is no whole number from 1 to ${MOST_NEWEST}`,
		};
	if (
		before !== undefined &&
		(typeof before !== "string" || !PLAIN_ID.test(before))
	)
		return { refused: "the entry to read before is no plain id" };
	// A slip that left the count out would be answered a whole log.
	if (before !== undefined && last === undefined)
		return { refused: "the ask reads before an entry and says not how many" };
	if (before !== undefined && (after !== undefined || follow === true))
		return {
			refused:
				"the ask reads before an entry, and also after one or what follows",
		};
	return {
		session,
		...(after === undefined ? {} : { after }),
		follow: follow === true,
		...(last === undefined ? {} : { last }),
		...(before === undefined ? {} : { before }),
		...(lean === true ? { lean: true as const } : {}),
	};
}

/** Where a read of a log stands between two reads of it. */
interface Reading {
	/** Where the next byte is read from. */
	at: number;
	/** Where the line being read began. */
	began: number;
	/** What is read of a line whose end isn't. */
	held: Buffer[];
	heldBytes: number;
	/** Whether the line being read ran past the longest, and is read past. */
	passing: boolean;
}

/** A read that starts at byte `at`, where a line begins. */
function readingFrom(at: number): Reading {
	return { at, began: at, held: [], heldBytes: 0, passing: false };
}

/**
 * Reads the file `fd` on from where `reading` stands to byte `to`,
 * giving `each` every whole line with where it began, until one
 * answers false; `reading` then stands just past that line, and
 * otherwise where the read ended.
 */
function readOn(
	fd: number,
	to: number,
	reading: Reading,
	bounds: Pick<Required<RecordBounds>, "chunkBytes" | "longestLineBytes">,
	each: (line: Buffer, began: number) => boolean,
): void {
	// A followed log is read again four times a second, mostly for nothing.
	if (reading.at >= to) return;
	const chunk = Buffer.allocUnsafe(bounds.chunkBytes);
	while (reading.at < to) {
		const got = readSync(
			fd,
			chunk,
			0,
			Math.min(chunk.length, to - reading.at),
			reading.at,
		);
		if (got <= 0) return;
		const part = chunk.subarray(0, got);
		let from = 0;
		while (from < got) {
			const found = part.indexOf(NEWLINE, from);
			const end = found === -1 ? got : found;
			if (reading.heldBytes + end - from > bounds.longestLineBytes) {
				reading.passing = true;
				reading.held = [];
				reading.heldBytes = 0;
			} else if (!reading.passing && end > from) {
				reading.held.push(Buffer.from(part.subarray(from, end)));
				reading.heldBytes += end - from;
			}
			from = end + 1;
			if (found === -1) break;
			const line = reading.passing ? undefined : Buffer.concat(reading.held);
			const began = reading.began;
			reading.held = [];
			reading.heldBytes = 0;
			reading.passing = false;
			reading.began = reading.at + from;
			if (line !== undefined && !each(line, began)) {
				reading.at = reading.began;
				return;
			}
		}
		reading.at += got;
	}
}

/**
 * Reads the file `fd` back from byte `size` to its first, giving
 * `each` every whole line with where it began, the last written
 * first, until one answers false. A line past the longest read is
 * given as nothing, and what follows the last line's end, a line
 * still being written, is not given at all: the answer is where that
 * line begins, the log's first byte where it holds no line's end.
 */
function readBack(
	fd: number,
	size: number,
	bounds: Pick<Required<RecordBounds>, "chunkBytes" | "longestLineBytes">,
	each: (line: Buffer | undefined, began: number) => boolean,
): number {
	const chunk = Buffer.allocUnsafe(bounds.chunkBytes);
	// The parts of the line being read, its last part first.
	let held: Buffer[] = [];
	let heldBytes = 0;
	let passing = false;
	// Whether a line's end was met: before one, nothing read is whole.
	let ended = false;
	// Where the line still being written begins.
	let wholeTo = 0;
	const hold = (part: Buffer): void => {
		if (passing || part.length === 0) return;
		if (heldBytes + part.length > bounds.longestLineBytes) {
			passing = true;
			held = [];
			heldBytes = 0;
			return;
		}
		held.push(Buffer.from(part));
		heldBytes += part.length;
	};
	const give = (began: number): boolean => {
		const line = passing ? undefined : Buffer.concat(held.reverse());
		held = [];
		heldBytes = 0;
		passing = false;
		return each(line, began);
	};
	let at = size;
	while (at > 0) {
		const from = Math.max(0, at - chunk.length);
		// A read that came short is a log that changed under the read.
		if (readSync(fd, chunk, 0, at - from, from) !== at - from)
			throw new Error("the log became shorter while it was read back");
		let upTo = at - from;
		while (upTo > 0) {
			const found = chunk.lastIndexOf(NEWLINE, upTo - 1);
			if (!ended) {
				if (found === -1) break;
				ended = true;
				wholeTo = from + found + 1;
			} else {
				hold(chunk.subarray(found + 1, upTo));
				if (found === -1) break;
				if (!give(from + found + 1)) return wholeTo;
			}
			upTo = found;
		}
		at = from;
	}
	if (ended) give(0);
	return wholeTo;
}

/** The object a line is, or nothing where it is none. */
function objectOf(line: Buffer): Record<string, unknown> | undefined {
	try {
		const read: unknown = JSON.parse(line.toString("utf8"));
		return isRecord(read) ? read : undefined;
	} catch {
		return undefined;
	}
}

/** The header a log's first line is, where it is a session's. */
function headerOf(
	line: Buffer,
	began: number,
): Record<string, unknown> | undefined {
	if (began !== 0) return undefined;
	const read = objectOf(line);
	return read?.type === "session" ? read : undefined;
}

/**
 * The record of the log `found` gives, which is asked at each call
 * for more until it names one, since a session's log is named for the
 * time it is first written. Said from just past the entry `after`
 * where the log holds it, and otherwise from the first.
 */
export function following(
	found: () => string | undefined,
	after?: string,
	bounds: RecordBounds = {},
	window: RecordWindow = {},
): Following {
	const held: Required<RecordBounds> = {
		chunkBytes: bounds.chunkBytes ?? CHUNK_BYTES,
		longestLineBytes: bounds.longestLineBytes ?? LONGEST_LINE_BYTES,
		atOnceBytes: bounds.atOnceBytes ?? AT_ONCE_BYTES,
	};
	let path: string | undefined;
	let seek = after;
	let reading: Reading | undefined;
	let header: Record<string, unknown> | undefined;
	let last: string | undefined;
	let unheld: string | undefined;
	let caughtUp = false;
	// Of the newest asked for: the earliest said, whether the log holds
	// an entry before it, and where the entries asked for end.
	let first: string | undefined;
	let earlier: boolean | undefined;
	let endsAt: number | undefined;
	// Whether the newest said stopped short of the entry asked after.
	let gap = false;
	const said = (entry: Record<string, unknown>): RecordLine => ({
		type: "entry",
		entry: window.lean === true ? leanEntry(entry) : entry,
	});

	/**
	 * Where the read of the newest `most` entries starts in the log
	 * `fd`, found by reading it back from its end: no further than
	 * those entries, the one asked `after`, or its first line.
	 */
	function newest(fd: number, size: number, most: number): Reading {
		const { before } = window;
		const mark =
			before === undefined
				? undefined
				: Buffer.from(`"id":${JSON.stringify(before)}`);
		let from: number | undefined;
		let counted = 0;
		// Whether the read back stopped short of the log's first line.
		let stopped = false;
		const whole = readBack(fd, size, held, (line, began) => {
			if (line === undefined) return true;
			// Until the entry to read before is met, nothing is counted.
			if (endsAt === undefined && mark !== undefined) {
				if (!line.includes(mark) || objectOf(line)?.id !== before) return true;
				// The header's id names the session, and is no entry's.
				if (headerOf(line, began) === undefined) endsAt = began;
				return true;
			}
			const entry =
				headerOf(line, began) === undefined ? objectOf(line) : undefined;
			if (typeof entry?.id !== "string") return true;
			if (entry.id === seek) last = entry.id;
			if (entry.id === seek || counted === most) {
				stopped = true;
				return false;
			}
			counted += 1;
			from = began;
			first = entry.id;
			return true;
		});
		if (mark !== undefined && endsAt === undefined) {
			unheld = before;
			endsAt = size;
			return readingFrom(size);
		}
		earlier = stopped;
		gap = seek !== undefined && stopped && last !== seek;
		// Only a read that reached the first line knows it is not held.
		if (seek !== undefined && !stopped) unheld = seek;
		// The first line is said where it names the session.
		readOn(fd, size, readingFrom(0), held, (line, began) => {
			header = headerOf(line, began);
			return false;
		});
		// With no entry to say, the read goes on from the last line's
		// end: from the log's end it would begin inside a line still
		// being written, which would then never be said.
		return readingFrom(from ?? endsAt ?? whole);
	}

	/** Where the read starts in the log `fd`: past `seek`, or at the first. */
	function start(fd: number, size: number): Reading {
		if (window.last !== undefined) return newest(fd, size, window.last);
		if (seek === undefined) return readingFrom(0);
		const sought = seek;
		const mark = Buffer.from(`"id":${JSON.stringify(sought)}`);
		const seeking = readingFrom(0);
		let past: number | undefined;
		readOn(fd, size, seeking, held, (line, began) => {
			const first = headerOf(line, began);
			header ??= first;
			// The header's id names the session, and is no entry's.
			if (first !== undefined) return true;
			if (!line.includes(mark) || objectOf(line)?.id !== sought) return true;
			past = seeking.began;
			return false;
		});
		if (past === undefined) {
			unheld = sought;
			header = undefined;
			return readingFrom(0);
		}
		last = sought;
		return readingFrom(past);
	}

	/** Says what `log` holds past where the read stands, a part of it. */
	function read(log: Opened, say: (line: RecordLine) => void): boolean {
		const begun = reading !== undefined;
		reading ??= start(log.fd, log.size);
		if (!begun && header !== undefined) say({ type: "header", header });
		const end = endsAt ?? log.size;
		const to = Math.min(end, reading.at + held.atOnceBytes);
		readOn(log.fd, to, reading, held, (line, began) => {
			const named = headerOf(line, began);
			if (named !== undefined) say({ type: "header", header: named });
			const entry = named === undefined ? objectOf(line) : undefined;
			if (typeof entry?.id !== "string") return true;
			last = entry.id;
			say(said(entry));
			return true;
		});
		return reading.at < end;
	}

	return {
		more(say) {
			path ??= found();
			if (path === undefined) {
				// What is caught up with nothing reads the log from its first.
				unheld ??= seek ?? window.before;
				seek = undefined;
			} else {
				const log = opened(path);
				if (log === undefined)
					throw new Error("the log found for the session can't be opened");
				try {
					if (read(log, say)) return true;
				} finally {
					closeSync(log.fd);
				}
			}
			if (caughtUp) return false;
			caughtUp = true;
			say({
				type: "caught-up",
				// What was read before an entry did not reach the log's end.
				...(last === undefined || window.before !== undefined ? {} : { last }),
				...(unheld === undefined ? {} : { unheld }),
				...(first === undefined ? {} : { first }),
				...(earlier === undefined ? {} : { earlier }),
				...(gap ? { gap: true as const } : {}),
			});
			return false;
		},
	};
}
