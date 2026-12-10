/**
 * The lines sessions on this machine wrote that answer a recall.
 *
 * The person's portal looks a word up in what every session's person
 * typed and its model wrote. For a session on another machine it asks
 * that machine's node, which keeps no path to a log and reads none: it
 * runs this reader (scripts/pi-recall.ts) and passes its answer back.
 * So the answer is made here, from the logs alone, and is held here to
 * what an answer may be: at most the lines asked for a session, the
 * newest first, each one printable line (wrote.ts), and no more text
 * in all than one machine may say.
 *
 * A log is found by the session its name ends in, `<time>_<id>.jsonl`
 * in pi's sessions folder or in a folder of it, and never by a path an
 * ask or a log names: the log one rolled over from is looked up among
 * the same files by its name alone. Each is opened only as a plain
 * file, no link followed, and a folder that is a link is not looked
 * in. Between the listing and the open a folder on the way could
 * still be swapped for a link by whoever may write there, which is
 * the account the logs are already its own. A log is read from its
 * start a chunk at a time, and a line is read as JSON only where its
 * bytes say it may hold their words, since most of a log is what
 * tools printed.
 *
 * A session's own log is read whole, since its newest lines are its
 * last. The logs it rolled over from are read only while fewer lines
 * than were asked for are found, the nearest first and eight at most,
 * each entry once, from the newest log that holds it. A log carries
 * another on only where it holds a rollover's record: a fork's first
 * line names a parent too, and what the parent went on to write is
 * no word of the fork's. Where a log on this machine is left unread
 * (enough was found, the eight were read, the time ran out, an entry
 * was too long to read whole), the answer says more may hold the
 * words rather than a count it never made; a log a record names that
 * this machine doesn't hold is nothing more here, and is counted as
 * none. A read that runs out of time in a session's own log leaves
 * that session unread, and each after it.
 *
 * The time is asked before each log is opened and before each line of
 * one is read, and an entry's text past a bound is left, so no one
 * line holds the read past its end by more than that much work.
 */

import {
	closeSync,
	constants,
	type Dirent,
	fstatSync,
	openSync,
	readdirSync,
	readSync,
} from "node:fs";
import { basename, join } from "node:path";
import { isRecord } from "../record.ts";
import type { RecallAsk, Sought } from "./recall-ask.ts";
import { mayHoldWords, said, type Who, written } from "./wrote.ts";

/** How many logs back a session's words are read from. */
const ROLLED = 8;

/**
 * How a log's line says it is a rollover's record, as rollover.ts
 * writes one (its ROLLOVER_RECORD, which a test holds this to): looked
 * for in a line's bytes before it is read as JSON.
 */
export const ROLLED_RECORD = "session-rollover";

const ROLLED_MARK = Buffer.from(`"customType":"${ROLLED_RECORD}"`);

/**
 * The most of one entry's text that is read for lines, in UTF-16
 * units. Lines are made a character at a time, so a megabyte is a
 * fraction of a second and a turn that pasted a whole file is not
 * seconds; what is past it is left, and the session says more.
 */
const ENTRY_TEXT_MOST = 1024 * 1024;

/** The most bytes of text one machine's answer holds, every line's together. */
const TEXT_MOST = 1024 * 1024;

/** How much of a log is read at once. */
const CHUNK_BYTES = 1024 * 1024;

/**
 * The longest line read. A turn of the model's that writes a large
 * file is one line of megabytes; one past this is passed over. A line
 * of this length was read as JSON in an eighth of a second on a
 * loaded machine, inside the time kept back to answer in.
 */
const LONGEST_LINE_BYTES = 64 * 1024 * 1024;

const NEWLINE = 0x0a;

/**
 * How a log is opened: to read, without waiting on a pipe put in its
 * place, and never through a link put there since it was listed.
 */
const READ_FLAGS =
	constants.O_RDONLY |
	constants.O_NONBLOCK |
	constants.O_NOCTTY |
	constants.O_NOFOLLOW;

/** One line found. */
export interface Found {
	/** The log's entry it is a line of. */
	readonly entry: string;
	/** Which of the entry's lines it is, from 0. */
	readonly nth: number;
	readonly who: Who;
	readonly text: string;
}

/** What one session wrote that answers. */
export interface Recalled {
	readonly id: string;
	/** The newest first. */
	readonly lines: readonly Found[];
	/** How many older lines answer too, or that more may. */
	readonly older: number | "more";
}

/** A recall's answer of one machine. */
export interface RecallAnswer {
	readonly recalled: readonly Recalled[];
	/** The sessions nothing was read of. */
	readonly unread: readonly string[];
}

/** Where the logs are, and what the read is held to. */
export interface RecallFrom {
	/** pi's sessions folder. */
	readonly folder: string;
	/** When the read stops, on `now`'s clock. */
	readonly until: number;
	/** The clock, asked before each log is opened and each line after a log's first. */
	readonly now: () => number;
	/** The most bytes of text the answer holds, for tests. */
	readonly textMost?: number;
	/** How much of a log is read at once, for tests. */
	readonly chunkBytes?: number;
	/** The longest line read, for tests. */
	readonly longestLineBytes?: number;
	/** The most of an entry's text read for lines, for tests. */
	readonly entryTextMost?: number;
}

/** The bounds a log is read by. */
interface Bounds {
	readonly chunkBytes: number;
	readonly longestLineBytes: number;
	readonly entryTextMost: number;
}

/**
 * The folder pi keeps its sessions' logs in, as pi finds it: the one
 * a variable names for them, else `sessions` in the folder one names
 * for pi's own files, else in `.pi/agent` under the account's.
 */
export function sessionsFolder(
	env: Record<string, string | undefined>,
): string | undefined {
	if (env.PI_CODING_AGENT_SESSION_DIR) return env.PI_CODING_AGENT_SESSION_DIR;
	if (env.PI_CODING_AGENT_DIR) return join(env.PI_CODING_AGENT_DIR, "sessions");
	if (env.HOME) return join(env.HOME, ".pi", "agent", "sessions");
	return undefined;
}

/**
 * The session a log's name says it is of: what follows the first `_`,
 * since pi names a log `<time>_<id>.jsonl`, its time holds none, and
 * an id an ask may name can hold one.
 */
function sessionOf(name: string): string | undefined {
	if (!name.endsWith(".jsonl")) return undefined;
	const stem = name.slice(0, -".jsonl".length);
	const at = stem.indexOf("_");
	return at === -1 ? undefined : stem.slice(at + 1);
}

/**
 * Every log in `folder` and, where `deeper`, in the folders it holds,
 * by the session each is of, and whether `folder` could be listed.
 * Only a plain file is one, and only a folder that is no link is
 * looked in. Of two logs named for one session the one named for the
 * later time is its log, wherever each lies.
 */
function logsIn(
	folder: string,
	deeper: boolean,
	by: Map<string, string>,
): boolean {
	let held: Dirent[];
	try {
		held = readdirSync(folder, { withFileTypes: true });
	} catch {
		return false;
	}
	for (const entry of held) {
		if (entry.isDirectory() && deeper)
			logsIn(join(folder, entry.name), false, by);
		const session = sessionOf(entry.name);
		if (!entry.isFile() || session === undefined) continue;
		const had = by.get(session);
		if (had === undefined || basename(had) < entry.name)
			by.set(session, join(folder, entry.name));
	}
	return true;
}

/**
 * The log of `session` among those pi keeps in `folder`, found by its
 * name alone: nothing where the session has none there, or the folder
 * can't be listed.
 */
export function logOf(folder: string, session: string): string | undefined {
	const logs = new Map<string, string>();
	logsIn(folder, true, logs);
	return logs.get(session);
}

/**
 * The session a rollover's record says its log carries on from: the
 * record names that log by its path, of which the name alone is read.
 */
function rolledFrom(line: string): string | undefined {
	try {
		const entry: unknown = JSON.parse(line);
		if (!isRecord(entry) || entry.type !== "custom") return undefined;
		if (entry.customType !== ROLLED_RECORD) return undefined;
		const parent = isRecord(entry.data) ? entry.data.parentSession : undefined;
		return typeof parent === "string" ? sessionOf(basename(parent)) : undefined;
	} catch {
		return undefined;
	}
}

/** A log opened to read. */
export interface Opened {
	readonly fd: number;
	/** Its size when it was opened. */
	readonly size: number;
}

/**
 * The file at `path` opened to read, only where it is a plain file
 * reached through no link: nothing for a link, a pipe, a folder, or a
 * file that can't be opened. Whoever is given one closes it.
 */
export function opened(path: string): Opened | undefined {
	let fd: number;
	try {
		fd = openSync(path, READ_FLAGS);
	} catch {
		return undefined;
	}
	try {
		const stat = fstatSync(fd);
		if (stat.isFile()) return { fd, size: stat.size };
	} catch {
		// Not to be read: closed below, as one that is no plain file.
	}
	closeSync(fd);
	return undefined;
}

/** How a read of one log ended. */
type Ended = "whole" | "late" | "unreadable";

/**
 * Gives `take` each whole line `path` held when it was opened: a line
 * still being written is left, and one past the longest is passed
 * over. `late` is asked before the log is opened and before each line
 * after its first, and ends the read where it says so.
 */
function readLog(
	path: string,
	take: (line: Buffer) => void,
	late: () => boolean,
	bounds: Bounds,
): Ended {
	if (late()) return "late";
	const log = opened(path);
	if (log === undefined) return "unreadable";
	try {
		const buffer = Buffer.alloc(
			Math.min(bounds.chunkBytes, Math.max(log.size, 1)),
		);
		// A line that spans chunks waits here, a copy, until it ends.
		let held: Buffer[] = [];
		let heldBytes = 0;
		let skipping = false;
		let taken = 0;
		for (let at = 0; at < log.size; ) {
			let read: number;
			try {
				read = readSync(log.fd, buffer, 0, buffer.length, at);
			} catch {
				return "unreadable";
			}
			if (read === 0) break;
			at += read;
			const chunk = buffer.subarray(0, read);
			let start = 0;
			for (
				let end = chunk.indexOf(NEWLINE);
				end !== -1;
				end = chunk.indexOf(NEWLINE, start)
			) {
				const piece = chunk.subarray(start, end);
				const whole = held.length > 0 ? Buffer.concat([...held, piece]) : piece;
				const passed = skipping || whole.length > bounds.longestLineBytes;
				skipping = false;
				held = [];
				heldBytes = 0;
				start = end + 1;
				if (passed) continue;
				if (taken > 0 && late()) return "late";
				take(whole);
				taken += 1;
			}
			if (start < read && !skipping) {
				heldBytes += read - start;
				if (heldBytes > bounds.longestLineBytes) {
					skipping = true;
					held = [];
					heldBytes = 0;
				} else held.push(Buffer.from(chunk.subarray(start)));
			}
		}
		return "whole";
	} finally {
		closeSync(log.fd);
	}
}

/** What one log holds that answers, and the log it rolled over from. */
interface Held {
	/** The newest lines that answer, the oldest of them first. */
	readonly lines: Found[];
	/** How many of its lines answer, those not held too. */
	readonly count: number;
	/** The session its newest rollover's record says it carries on from. */
	readonly parent?: string;
	/** Whether an entry's text ran past what is read of one. */
	readonly cut: boolean;
}

/** Whether a line, in lower case, answers what a session is searched for. */
function answers(lowered: string, sought: Sought): boolean {
	return (
		sought.all.every((word) => lowered.includes(word)) &&
		(sought.any.length === 0 ||
			sought.any.some((word) => lowered.includes(word)))
	);
}

/**
 * What the log at `path` holds that answers `sought`, its newest
 * `most` lines: each entry not among `seen` is read, and is then one
 * of them. How the read ended otherwise, where it wasn't whole.
 */
function heldBy(
	path: string,
	sought: Sought,
	most: number,
	seen: Set<string>,
	late: () => boolean,
	bounds: Bounds,
): Held | Exclude<Ended, "whole"> {
	const lines: Found[] = [];
	let count = 0;
	let parent: string | undefined;
	let cut = false;
	const ended = readLog(
		path,
		(line) => {
			if (line.includes(ROLLED_MARK))
				parent = rolledFrom(line.toString("utf8")) ?? parent;
			if (!mayHoldWords(line)) return;
			const entry = written(line.toString("utf8"));
			// A log that rolled over holds the newest of the one before.
			if (entry === undefined || seen.has(entry.entry)) return;
			seen.add(entry.entry);
			if (entry.text.length > bounds.entryTextMost) cut = true;
			const read = entry.text.slice(0, bounds.entryTextMost);
			for (const [nth, text] of said(read).entries()) {
				// The same words find the same lines here as in the
				// portal's reader, which looks in a line as it is shown.
				if (!answers(text.toLowerCase(), sought)) continue;
				count += 1;
				lines.push({ entry: entry.entry, nth, who: entry.who, text });
				if (lines.length > most) lines.shift();
			}
		},
		late,
		bounds,
	);
	return ended === "whole" ? { lines, count, parent, cut } : ended;
}

/**
 * What one session wrote that answers, from its own log and those it
 * rolled over from; none where its own log wasn't read whole.
 */
function recalledOf(
	sought: Sought,
	most: number,
	logs: ReadonlyMap<string, string>,
	late: () => boolean,
	bounds: Bounds,
): Recalled | undefined {
	const own = logs.get(sought.id);
	if (own === undefined) return undefined;
	const seen = new Set<string>();
	const newest = heldBy(own, sought, most, seen, late, bounds);
	if (typeof newest === "string") return undefined;
	let lines = newest.lines;
	let count = newest.count;
	let parent = newest.parent;
	let left = newest.cut;
	const visited = [sought.id];
	for (;;) {
		const path =
			parent === undefined || visited.includes(parent)
				? undefined
				: logs.get(parent);
		if (path === undefined || parent === undefined) break;
		if (count >= most || visited.length > ROLLED) {
			left = true;
			break;
		}
		const before = heldBy(path, sought, most, seen, late, bounds);
		if (typeof before === "string") {
			left = true;
			break;
		}
		lines = [...before.lines, ...lines].slice(-most);
		count += before.count;
		left ||= before.cut;
		visited.push(parent);
		parent = before.parent;
	}
	return {
		id: sought.id,
		lines: lines.reverse(),
		older: left ? "more" : count - lines.length,
	};
}

/**
 * What the sessions `ask` names wrote that answers it, in the order
 * asked, until the text of their lines would pass what one machine
 * may say: the session it would pass in is cut there and said to hold
 * more, and each after it is unread, as is each with no log here,
 * with one that can't be read, or that the time ran out before.
 * Nothing where the sessions folder can't be listed, which is no
 * answer of any session.
 *
 * The bound is on the text, as the node holds a machine to; the line
 * printed of it is longer by each line's entry, place and writer, a
 * hundred bytes or so of 1,280 lines at the most, far inside what a
 * node reads of a reader.
 */
export function recalled(
	ask: RecallAsk,
	from: RecallFrom,
): RecallAnswer | undefined {
	const late = (): boolean => from.now() >= from.until;
	const bounds: Bounds = {
		chunkBytes: from.chunkBytes ?? CHUNK_BYTES,
		longestLineBytes: from.longestLineBytes ?? LONGEST_LINE_BYTES,
		entryTextMost: from.entryTextMost ?? ENTRY_TEXT_MOST,
	};
	const logs = new Map<string, string>();
	if (!logsIn(from.folder, true, logs)) return undefined;
	const answered: Recalled[] = [];
	const unread: string[] = [];
	let room: number | undefined = from.textMost ?? TEXT_MOST;
	for (const sought of ask.sessions) {
		const found =
			room === undefined
				? undefined
				: recalledOf(sought, ask.most, logs, late, bounds);
		if (found === undefined || room === undefined) {
			unread.push(sought.id);
			continue;
		}
		const kept: Found[] = [];
		for (const line of found.lines) {
			const bytes = Buffer.byteLength(line.text);
			if (bytes > room) break;
			room -= bytes;
			kept.push(line);
		}
		const cut = kept.length < found.lines.length;
		answered.push({
			id: sought.id,
			lines: kept,
			older: cut ? "more" : found.older,
		});
		if (cut) room = undefined;
	}
	return { recalled: answered, unread };
}
