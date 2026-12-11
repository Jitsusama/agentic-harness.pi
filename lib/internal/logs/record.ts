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
 * written yet is caught up with nothing, and is said from its first
 * line once it is found. A log that was found and can't be opened, or
 * read, is a fault its caller is thrown, never a record caught up with
 * nothing. A long log is said a part at a call, so its whole is never
 * held at once.
 *
 * Not said here: the logs this one rolled over from, which hold what
 * its compactions summarised, and a leaner entry for a long log. A
 * log that became shorter than what was read of it is read no further.
 */

import { closeSync, readSync } from "node:fs";
import { isRecord } from "../record.ts";
import { type Opened, opened } from "./recall-lines.ts";

/** How much of a log is read at once. */
const CHUNK_BYTES = 1024 * 1024;

/**
 * How much of a log one call for more reads, so whoever prints what it
 * says holds a part of a long log at a time and never the whole.
 */
const AT_ONCE_BYTES = 8 * 1024 * 1024;

/** The longest line read as an entry, as a recall's reader holds it. */
const LONGEST_LINE_BYTES = 64 * 1024 * 1024;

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

/** Why an ask is none. */
interface Refused {
	readonly refused: string;
}

const ASKED = new Set(["session", "after", "follow"]);

/**
 * The ask `said` is, or why it is none, in words that name nothing it
 * asked for. A word it doesn't know is refused rather than passed
 * over, so an asker of a newer reader learns that this one is older.
 */
export function recordAsk(said: unknown): RecordAsk | Refused {
	if (!isRecord(said)) return { refused: "the ask is no object" };
	if (Object.keys(said).some((word) => !ASKED.has(word)))
		return { refused: "the ask holds a word this reader doesn't know" };
	const { session, after, follow } = said;
	if (typeof session !== "string" || !PLAIN_ID.test(session))
		return { refused: "the ask names no session by a plain id" };
	if (
		after !== undefined &&
		(typeof after !== "string" || !PLAIN_ID.test(after))
	)
		return { refused: "the entry to read after is no plain id" };
	if (follow !== undefined && typeof follow !== "boolean")
		return { refused: "whether it follows is neither true nor false" };
	return {
		session,
		...(after === undefined ? {} : { after }),
		follow: follow === true,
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
	_window: RecordWindow = {},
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

	/** Where the read starts in the log `fd`: past `seek`, or at the first. */
	function start(fd: number, size: number): Reading {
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
		const to = Math.min(log.size, reading.at + held.atOnceBytes);
		readOn(log.fd, to, reading, held, (line, began) => {
			const first = headerOf(line, began);
			if (first !== undefined) say({ type: "header", header: first });
			const entry = first === undefined ? objectOf(line) : undefined;
			if (typeof entry?.id !== "string") return true;
			last = entry.id;
			say({ type: "entry", entry });
			return true;
		});
		return reading.at < log.size;
	}

	return {
		more(say) {
			path ??= found();
			if (path === undefined) {
				// What is caught up with nothing reads the log from its first.
				unheld ??= seek;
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
				...(last === undefined ? {} : { last }),
				...(unheld === undefined ? {} : { unheld }),
			});
			return false;
		},
	};
}
