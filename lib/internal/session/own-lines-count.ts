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
 * that isn't, or is too large to read whole, is passed over and named
 * by its day.
 *
 * The record's writer puts ids in a line, but the folder is the
 * account's, and what any other hand laid there would go out through
 * a count that promises no word. So a line is counted only where its
 * session reads as a session's id, its quest as a quest's and its
 * machine as a machine's name; any other is left uncounted, and a file
 * is never named by more than its day.
 */

import {
	closeSync,
	constants,
	fstatSync,
	openSync,
	readdirSync,
	readSync,
} from "node:fs";
import { join } from "node:path";
import { isSessionId } from "../../core/session/roster.ts";
import { sessionAddress } from "../../mesh/address.ts";
import { isQuestId } from "../../mesh/hyphae.ts";
import { isMachineName } from "../machine/machine.ts";
import { isRecord } from "../record.ts";

/** What one session was said in a span. */
export interface OwnLinesOfSession {
	/** The session's id. */
	readonly session: string;
	/** The address it always has. */
	readonly address: string;
	/** The quest it had loaded at its last line in the span, if any. */
	readonly quest?: string;
	/** The machine it runs on. */
	readonly machine?: string;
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
	/** How many sessions the person said a line to. Not yet counted. */
	readonly saidTo?: number;
	/** How many sessions were handed a line as they started. Not yet counted. */
	readonly startedIn?: number;
	/** The sessions they went to, the one said most first. */
	readonly sessions: readonly OwnLinesOfSession[];
	/** When the record's first line was read, where it holds any. */
	readonly recordFirst?: string;
	/** When its last was. */
	readonly recordLast?: string;
	/** Lines in the files read that named no time, session or machine as the record writes one. */
	readonly unread: number;
	/** Files passed over, each by its day with why. */
	readonly passedOver: readonly string[];
}

/** The most sessions, and the most files passed over, that are named. Not yet held to. */
export const LISTED_MOST = 20;

/** A day's file of one machine, as the record's writer names it. */
const DAYS_FILE = /^(\d{4}-\d{2}-\d{2})-from-.+\.jsonl$/;

/** The most of one file that is read: a day of lines is far under it. */
const FILE_MOST_BYTES = 64 * 1024 * 1024;

/** The longest name a machine has, as a hostname's label is held. */
const MACHINE_MOST = 63;

/** A day, the most a person's zone puts a line's file off its UTC day. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** How a file is opened: never through a link, never waiting on a pipe. */
const READING =
	constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

/** A line of the record with its words dropped. */
interface Read {
	readonly at: number;
	readonly session: string;
	readonly quest?: string;
	readonly machine: string;
	readonly started: boolean;
}

/**
 * What `line` says but its words, or nothing where it names no time,
 * or a session, quest or machine shaped as none.
 */
function readOf(line: string): Read | undefined {
	let said: unknown;
	try {
		said = JSON.parse(line);
	} catch {
		return undefined;
	}
	if (!isRecord(said) || typeof said.session !== "string") return undefined;
	const at = typeof said.at === "string" ? Date.parse(said.at) : Number.NaN;
	if (Number.isNaN(at) || !isSessionId(said.session)) return undefined;
	const { quest, machine } = said;
	if (!isMachineName(machine) || machine.length > MACHINE_MOST) {
		return undefined;
	}
	// A line said with no quest loaded says null there.
	if (
		quest !== undefined &&
		quest !== null &&
		(typeof quest !== "string" || !isQuestId(quest))
	)
		return undefined;
	return {
		at,
		session: said.session,
		...(typeof quest === "string" ? { quest } : {}),
		machine,
		started: said.how === "start",
	};
}

/** The lines of `file` as text, or why it is passed over. */
function linesOf(file: string): readonly string[] | string {
	let opened: number | undefined;
	try {
		opened = openSync(file, READING);
		const stat = fstatSync(opened);
		if (!stat.isFile()) return "is no plain file";
		if (process.getuid !== undefined && stat.uid !== process.getuid()) {
			return "is another account's";
		}
		if (stat.size > FILE_MOST_BYTES) return "is too large to read whole";
		const bytes = Buffer.alloc(stat.size);
		let read = 0;
		while (read < bytes.length) {
			const took = readSync(opened, bytes, read, bytes.length - read, read);
			if (took === 0) break;
			read += took;
		}
		return bytes
			.subarray(0, read)
			.toString("utf8")
			.split("\n")
			.filter((line) => line.trim() !== "");
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		return code === "ELOOP" ? "is a link" : `can't be read (${code ?? error})`;
	} finally {
		if (opened !== undefined) {
			try {
				closeSync(opened);
			} catch {
				// Nothing to do for a file that won't close.
			}
		}
	}
}

/** The UTC day of `at`, as a file is named. */
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

/** The record's day files in `folder`, earliest day first; none where it can't be listed. */
function dayFiles(folder: string): { day: string; name: string }[] {
	let names: string[];
	try {
		names = readdirSync(folder);
	} catch {
		return [];
	}
	return names
		.flatMap((name) => {
			const day = DAYS_FILE.exec(name)?.[1];
			return day === undefined ? [] : [{ day, name }];
		})
		.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/**
 * Count the lines of the record in `folder` read from `from` up to
 * and including `to`, both in milliseconds since the epoch. Never
 * throws: a folder that is missing counts as an empty record.
 */
export function countOwnLines(
	folder: string,
	from: number,
	to: number,
): OwnLinesCounted {
	const files = dayFiles(folder);
	const earliest = files[0]?.day;
	const latest = files.at(-1)?.day;
	// A file is named for the person's day, at most a day off UTC's.
	const since = dayOf(from - DAY_MS);
	const until = dayOf(to + DAY_MS);
	const sessions = new Map<string, OwnLinesOfSession>();
	const passedOver: string[] = [];
	let recordFirst: number | undefined;
	let recordLast: number | undefined;
	let unread = 0;
	for (const { day, name } of files) {
		const inSpan = day >= since && day <= until;
		if (!inSpan && day !== earliest && day !== latest) continue;
		const lines = linesOf(join(folder, name));
		if (typeof lines === "string") {
			passedOver.push(`${day} ${lines}`);
			continue;
		}
		for (const line of lines) {
			const read = readOf(line);
			if (read === undefined) {
				if (inSpan) unread += 1;
				continue;
			}
			recordFirst = Math.min(recordFirst ?? read.at, read.at);
			recordLast = Math.max(recordLast ?? read.at, read.at);
			if (read.at < from || read.at > to) continue;
			const before = sessions.get(read.session);
			const at = new Date(read.at).toISOString();
			const latestHere = before === undefined || at >= before.last;
			const quest = latestHere ? read.quest : before?.quest;
			sessions.set(read.session, {
				session: read.session,
				address: sessionAddress(read.session),
				...(quest === undefined ? {} : { quest }),
				machine: latestHere ? read.machine : (before?.machine ?? ""),
				said: (before?.said ?? 0) + (read.started ? 0 : 1),
				started: (before?.started ?? 0) + (read.started ? 1 : 0),
				first: before === undefined || at < before.first ? at : before.first,
				last: latestHere ? at : (before?.last ?? at),
			});
		}
	}
	const listed = [...sessions.values()].sort(
		(a, b) => b.said - a.said || (a.last < b.last ? 1 : -1),
	);
	return {
		said: listed.reduce((sum, each) => sum + each.said, 0),
		started: listed.reduce((sum, each) => sum + each.started, 0),
		sessions: listed,
		...(recordFirst === undefined
			? {}
			: { recordFirst: new Date(recordFirst).toISOString() }),
		...(recordLast === undefined
			? {}
			: { recordLast: new Date(recordLast).toISOString() }),
		unread,
		passedOver,
	};
}
