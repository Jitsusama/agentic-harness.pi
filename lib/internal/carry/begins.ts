/**
 * Where a start made again begins a session a carry brought.
 *
 * A carry lays a session's record in the folder pi keeps for where it
 * arrived, beneath pi's sessions folder, and a room's launcher names
 * that folder only at the arrival. A start made again is
 * `pi --session ID` and nothing more, so its launcher asks here which
 * folder the record of that id says it runs in, begins there and names
 * the folder pi keeps for it, as the arrival did. The seat puts the
 * launcher's own question to the launcher's own program before it
 * quits for such a start (lib/internal/reload/begins-asked.ts), so it
 * goes only where that start would follow.
 */

import {
	closeSync,
	openSync,
	readdirSync,
	readSync,
	realpathSync,
	statSync,
} from "node:fs";
import { isAbsolute, join } from "node:path";
import { sessionFolderOf } from "../quest/reopening/carried.ts";
import { isRecord } from "../record.ts";

/** How much of a record is read for its first line. */
const FIRST_LINE_BYTES = 64 * 1024;

/** The longest folder taken: a path longer than this is no folder's. */
const LONGEST_FOLDER = 4096;

/** A control character or a line's end, which no launcher reads whole. */
const BROKEN = /[\p{Cc}\p{Zl}\p{Zp}]/u;

/** What a session's record says of itself on its first line. */
export interface RecordSays {
	/** The session it is the record of. */
	readonly id: string;
	/** The folder it says the session runs in, where it names one. */
	readonly cwd: unknown;
}

/**
 * What the record in `file` says on its first line, or undefined where
 * that is no session's: only its start is read, since a record can be
 * large.
 */
export function recordSays(file: string): RecordSays | undefined {
	let start: string;
	try {
		const fd = openSync(file, "r");
		try {
			const buffer = Buffer.alloc(FIRST_LINE_BYTES);
			const read = readSync(fd, buffer, 0, FIRST_LINE_BYTES, 0);
			start = buffer.toString("utf8", 0, read);
		} finally {
			closeSync(fd);
		}
	} catch {
		// No file, or none this account reads: it says nothing.
		return undefined;
	}
	let first: unknown;
	try {
		first = JSON.parse(start.split("\n", 1)[0] ?? "");
	} catch {
		// Half a line, or no record's: it says nothing.
		return undefined;
	}
	if (!isRecord(first) || first.type !== "session") return undefined;
	return typeof first.id === "string"
		? { id: first.id, cwd: first.cwd }
		: undefined;
}

/**
 * Where a start made again begins a session: the folder to begin in;
 * or why none can be told though a record of it lies beneath pi's
 * sessions folder, which a plain start then misses; or nothing, where
 * a plain start reads what there is.
 */
export type Begins =
	| { readonly folder: string }
	| { readonly why: string }
	| undefined;

/**
 * Where a start made again begins `session`. It is the folder its
 * record says it runs in, where a start would have to begin there to
 * read it: exactly one record of that id lies beneath `sessions`, in
 * the folder pi keeps for the folder it names, and none lies directly
 * in `sessions`, which a start reads as it is. The folder is there and
 * named by its own whole path, on one line, so a launcher takes it as
 * it is printed.
 */
export function beginsOf(sessions: string, session: string): Begins {
	if (recordsOf(sessions, session).length > 0) return undefined;
	const found = foldersIn(sessions).flatMap((folder) =>
		recordsOf(folder, session).map((says) => ({ folder, cwd: says.cwd })),
	);
	const [only] = found;
	if (only === undefined) return undefined;
	if (found.length !== 1) {
		return {
			why: `${found.length} records of it lie beneath pi's sessions folder, and a start is led to one alone`,
		};
	}
	const { folder, cwd } = only;
	if (!isWholeFolder(cwd)) {
		return {
			why: "its record names no folder that is there, by its own whole path on one line",
		};
	}
	return sessionFolderOf(sessions, cwd) === folder
		? { folder: cwd }
		: {
				why: "its record lies in another folder than the one pi keeps for the folder it names",
			};
}

/** Whether `cwd` is a folder that is there, by its own whole path. */
function isWholeFolder(cwd: unknown): cwd is string {
	if (typeof cwd !== "string" || !isAbsolute(cwd)) return false;
	if (cwd.length > LONGEST_FOLDER || BROKEN.test(cwd)) return false;
	try {
		// Named through a link, pi would keep another folder for it.
		return realpathSync(cwd) === cwd && statSync(cwd).isDirectory();
	} catch {
		// Gone since it arrived: no start begins there.
		return false;
	}
}

/** What each record of `session` lying directly in `folder` says. */
function recordsOf(folder: string, session: string): RecordSays[] {
	let names: string[];
	try {
		names = readdirSync(folder);
	} catch {
		// No such folder: it holds no record.
		return [];
	}
	return names
		.filter((name) => name.endsWith(".jsonl"))
		.map((name) => join(folder, name))
		.filter(isPlainFile)
		.map(recordSays)
		.filter((says) => says !== undefined)
		.filter((says) => says.id === session);
}

/**
 * Whether `path` is a file to read, itself or through a link: a pipe
 * bearing a record's name would hold whoever opens it until something
 * wrote to it, and with it every start that asks.
 */
function isPlainFile(path: string): boolean {
	try {
		return statSync(path).isFile();
	} catch {
		// Gone, or a link that leads nowhere: no record.
		return false;
	}
}

/** The folders lying directly in `sessions`, each by its path. */
function foldersIn(sessions: string): string[] {
	try {
		return readdirSync(sessions, { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => join(sessions, entry.name));
	} catch {
		// No sessions folder: nothing was laid beneath it.
		return [];
	}
}
