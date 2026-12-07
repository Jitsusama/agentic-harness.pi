/**
 * A message's file: how one path in a transport's folder is read as a
 * message, on the thread and off it, and how it is told whether the
 * file there has changed since. What a read answers apart from a
 * message says whether one may still lie there, so its reader can tell
 * a file to come back to from one to let go.
 */

import {
	closeSync,
	constants,
	fstatSync,
	openSync,
	readFileSync,
	statSync,
} from "node:fs";
import { type FileHandle, open } from "node:fs/promises";
import { type Message, messageFrom } from "./message.ts";

/**
 * What kept a message file from being read now, though a message may
 * lie in it: a read failing for a passing reason ({@link PASSING}), as a
 * full table of open files fails one.
 */
export interface Unread {
	/** The error's code, as the system named it. */
	readonly unreadFor: string;
}

/** Whether a read off the thread found a file it couldn't read now. */
export function isUnread(read: Message | Unread | undefined): read is Unread {
	return read !== undefined && "unreadFor" in read;
}

/**
 * The codes that say a file couldn't be read now but may be soon: the
 * process or the system had no file left to open, or no memory, or the
 * read was interrupted or busy, or the disk failed to give it back. A
 * disk's fault is held too: the marker kept behind it a while costs
 * less than a message lost for good to a read that failed once. Any
 * other, a file gone or one never to be read, as a refused permission,
 * says no message lies there: held, one never read would keep every
 * catching-up peer's marker behind it at each start until the folder's
 * week let it go.
 */
const PASSING = new Set([
	"EIO",
	"EMFILE",
	"ENFILE",
	"ENOMEM",
	"EAGAIN",
	"EINTR",
	"EBUSY",
	"ETIMEDOUT",
]);

/** The code a system error carries, or nothing for any other throw. */
function codeOf(error: unknown): string | undefined {
	return error instanceof Error &&
		"code" in error &&
		typeof error.code === "string"
		? error.code
		: undefined;
}

/**
 * Why a file couldn't be read now ({@link PASSING}), or nothing where
 * no message lies in it: one gone or never to be read, or torn or not a
 * message, which throws with no code.
 */
function unreadOrNone(error: unknown): Unread | undefined {
	const code = codeOf(error);
	return code !== undefined && PASSING.has(code)
		? { unreadFor: code }
		: undefined;
}

/**
 * How a message file is opened: without waiting, so a pipe or a device
 * under a message's name opens at once, to be refused, rather than
 * holding its reader until something writes to it.
 */
const OPENED_AT_ONCE = constants.O_RDONLY | constants.O_NONBLOCK;

/** A message read from a file, or nothing when it will not read. */
export function readMessage(path: string): Message | undefined {
	const read = readMessageNow(path);
	return isUnread(read) ? undefined : read;
}

/**
 * A message read from a file, or nothing where none lies in it, or why
 * it couldn't be read now, for a passing reason, so its reader doesn't
 * take the file for one that holds no message. Read from the file
 * opened, and only from a file alone: a pipe so named would hold the
 * thread, and every conversation a host holds on it, until something
 * wrote to it.
 */
export function readMessageNow(path: string): Message | Unread | undefined {
	let opened: number;
	try {
		opened = openSync(path, OPENED_AT_ONCE);
	} catch (error) {
		return unreadOrNone(error);
	}
	try {
		if (!fstatSync(opened).isFile()) return undefined;
		return messageFrom(JSON.parse(readFileSync(opened, "utf8")));
	} catch (error) {
		return unreadOrNone(error);
	} finally {
		closeSync(opened);
	}
}

/**
 * How one path is filed: its file's inode, ctime and size, empty where
 * no file lies there, or nothing when that can't be told now. The
 * ctime rather than the mtime, which every write moves it with: it is
 * all a change of mode or owner moves, and without it a file refused
 * as it was read, and let be read since, would be filed as it was.
 * The size beside it, since two writes within one tick of the
 * kernel's clock leave one ctime.
 */
export function filedAt(path: string): string | undefined {
	try {
		const found = statSync(path, { throwIfNoEntry: false });
		if (found === undefined) return "";
		return `${found.ino}:${found.ctimeMs}:${found.size}`;
	} catch {
		// Untold, its reader reads the file rather than pass it by.
		return undefined;
	}
}

/**
 * A message read from a file off the thread, as {@link readMessage}
 * reads it: from the file opened, and only from a file alone, since a
 * pipe so named would hold a start's catch-up until written to. One
 * that couldn't be read now, for a passing reason, says
 * why, so its reader can hold it rather than let it go.
 */
export async function readMessageOff(
	path: string,
): Promise<Message | Unread | undefined> {
	let opened: FileHandle;
	try {
		opened = await open(path, OPENED_AT_ONCE);
	} catch (error) {
		return unreadOrNone(error);
	}
	try {
		if (!(await opened.stat()).isFile()) return undefined;
		return messageFrom(JSON.parse(await opened.readFile("utf8")));
	} catch (error) {
		return unreadOrNone(error);
	} finally {
		await opened.close().catch(() => {
			// Closed already: nothing is left open either way.
		});
	}
}
