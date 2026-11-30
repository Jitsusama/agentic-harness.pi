/**
 * Reading the small files git keeps for a worktree without a read that
 * can wait for ever.
 *
 * A tree's `.git` file, and so every git file it names, sits at a path
 * whatever ran in the tree could choose. A fifo or a device there turns
 * a plain read into one that never returns, holding the work tool, the
 * sweep and reclaim with it, so these files are opened without waiting
 * and read only once they prove plain. A note written beside git's own,
 * as a replay's, is opened the same way, since a fifo waits on a writer's
 * open as long as on a reader's.
 */

import {
	closeSync,
	constants,
	fstatSync,
	ftruncateSync,
	lstatSync,
	openSync,
	readSync,
	writeSync,
} from "node:fs";
import { join } from "node:path";

/** The most of a file of git's that {@link readPlain} reads. */
const PLAIN_LIMIT = 4096;

/**
 * What a reading of a file of git's found: its start, nothing there at
 * all, something other than a plain file, or an error that kept it from
 * being read, such as too many open files or a failing disk, which says
 * nothing about what stands there.
 */
export type PlainReading =
	| { readonly kind: "plain"; readonly text: string }
	| { readonly kind: "none" }
	| { readonly kind: "other" }
	| { readonly kind: "unread"; readonly code: string };

/**
 * Read the start of the plain file at `path`, at most `limit` bytes and
 * no more than it held when opened, so a large limit costs only what the
 * file holds, as {@link readPlain} does, saying why nothing plain was read: a lock that
 * can't be read now may still be a cut's, and is told apart from one
 * that is no plain file, which no cut writes. Its text is decoded as
 * `encoding` says, `latin1` keeping a character for each byte.
 */
export function readPlainSaying(
	path: string | Buffer,
	limit = PLAIN_LIMIT,
	encoding: BufferEncoding = "utf8",
): PlainReading {
	let fd: number;
	try {
		fd = openSync(
			path,
			constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW,
		);
	} catch (error) {
		const code = errorCode(error);
		if (code === "ENOENT" || code === "ENOTDIR") return { kind: "none" };
		// O_NOFOLLOW refuses a link with ELOOP, and git never writes one.
		if (code === "ELOOP") return { kind: "other" };
		return { kind: "unread", code };
	}
	try {
		const opened = fstatSync(fd);
		if (!opened.isFile()) return { kind: "other" };
		const most = Math.min(limit, opened.size);
		const buffer = Buffer.alloc(most);
		const read = readSync(fd, buffer, 0, most, 0);
		return { kind: "plain", text: buffer.toString(encoding, 0, read) };
	} catch (error) {
		return { kind: "unread", code: errorCode(error) };
	} finally {
		closeQuietly(fd);
	}
}

/**
 * The start of the plain file at `path`, at most `limit` bytes and no
 * more than it held when opened, or nothing when no plain file stands
 * there: none at all, a link, which
 * git never writes, or a fifo, a device or a folder, or when one
 * wouldn't read.
 */
export function readPlain(
	path: string,
	limit = PLAIN_LIMIT,
): string | undefined {
	const reading = readPlainSaying(path, limit);
	return reading.kind === "plain" ? reading.text : undefined;
}

/** The code of a failed call on the file system, or words saying it had none. */
function errorCode(error: unknown): string {
	const code =
		error instanceof Error && "code" in error ? error.code : undefined;
	return typeof code === "string" ? code : "an error with no code";
}

/** How much of a whole file {@link readPlainAll} reads at a time. */
const CHUNK = 64 * 1024;

/**
 * The most of a whole file {@link readPlainAll} will read. A conflicted
 * file is text a person merges, far under this; whatever ran in a tree
 * can make a sparse file claim any size, which read whole would hold
 * pi's one thread and its memory, so one past this is not read at all.
 */
export const WHOLE_LIMIT = 32 * 1024 * 1024;

/**
 * The path of `file`, a name git gives relative to the tree at `top`,
 * or nothing when a folder on the way to it is a link or not a folder.
 * Opening without following links guards only the last name, and
 * whatever ran in the tree could have put a link where a folder stood,
 * which would have a replay read and write outside the tree. Something
 * in the tree could still swap a folder between this and the open; this
 * keeps a link left standing from being followed, not a race.
 */
export function pathInTree(top: string, file: string): string | undefined {
	const names = file.split("/");
	// Git never names a file with an empty, `.` or `..` part, and one
	// would climb out of the tree with no link on the way.
	if (names.some((name) => name === "" || name === "." || name === "..")) {
		return undefined;
	}
	let at = top;
	for (const name of names.slice(0, -1)) {
		at = join(at, name);
		try {
			const stat = lstatSync(at);
			if (stat.isSymbolicLink() || !stat.isDirectory()) return undefined;
		} catch {
			return undefined;
		}
	}
	return join(top, file);
}

/**
 * The whole of the plain file at `path`, as much as it held when opened,
 * or nothing when no plain file stands there, as {@link readPlain} judges
 * it: a replay reads a tree's conflicted files whole, and whatever ran in
 * the tree chose what stands at each of their names, so a file it keeps
 * writing to is read only as far as it reached, never chased for ever,
 * and one claiming more than `limit` is not read at all.
 */
export function readPlainAll(
	path: string,
	limit = WHOLE_LIMIT,
): Buffer | undefined {
	let fd: number;
	try {
		fd = openSync(
			path,
			constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW,
		);
	} catch {
		// Nothing there to open, or a link.
		return undefined;
	}
	try {
		const opened = fstatSync(fd);
		if (!opened.isFile()) return undefined;
		return readOpened(fd, opened.size, limit);
	} catch {
		// It went or changed as it was read: nothing plain to say.
		return undefined;
	} finally {
		closeQuietly(fd);
	}
}

/**
 * The whole of the open file `fd`, as far as the `size` it had when
 * opened, or nothing when that is past `limit`.
 */
function readOpened(
	fd: number,
	size: number,
	limit: number,
): Buffer | undefined {
	if (size > limit) return undefined;
	const chunks: Buffer[] = [];
	const chunk = Buffer.alloc(CHUNK);
	let left = size;
	let at = 0;
	while (left > 0) {
		const read = readSync(fd, chunk, 0, Math.min(CHUNK, left), at);
		if (read === 0) break;
		chunks.push(Buffer.from(chunk.subarray(0, read)));
		left -= read;
		at += read;
	}
	return Buffer.concat(chunks);
}

/**
 * Rewrite the plain file at `path` through one open of it, answering
 * whether it was written: `rewrite` is given the text it holds and says
 * what to write in its place, or nothing to leave it be. Reading and
 * writing through the one open keeps a folder swapped between the two
 * from sending the write elsewhere. Nothing is read or written where
 * something other than a plain file of one name stands, as
 * {@link writePlain} judges it, or where the file claims more than
 * {@link WHOLE_LIMIT}.
 */
export function rewritePlain(
	path: string,
	rewrite: (text: string) => string | undefined,
): boolean {
	let fd: number;
	try {
		fd = openSync(
			path,
			constants.O_RDWR | constants.O_NONBLOCK | constants.O_NOFOLLOW,
		);
	} catch {
		// Nothing there to open, a link, or a fifo with no writer.
		return false;
	}
	try {
		const opened = fstatSync(fd);
		if (!opened.isFile() || opened.nlink !== 1) return false;
		const content = readOpened(fd, opened.size, WHOLE_LIMIT);
		if (content === undefined) return false;
		const text = rewrite(content.toString("utf8"));
		if (text === undefined) return false;
		const bytes = Buffer.from(text, "utf8");
		let written = 0;
		while (written < bytes.length) {
			written += writeSync(fd, bytes, written, bytes.length - written, written);
		}
		ftruncateSync(fd, bytes.length);
		return true;
	} catch {
		// It went or changed as it was read or written.
		return false;
	} finally {
		closeQuietly(fd);
	}
}

/**
 * Write `text` as the whole of the plain file at `path`, answering
 * whether it was written. Nothing is written where something other than
 * a plain file of one name stands: a link of either kind, since a hard
 * link planted at a note's name would have the file it shares rewritten,
 * a fifo, a device or a folder. A fifo nobody reads is refused at its
 * open rather than waited on.
 */
export function writePlain(path: string, text: string): boolean {
	let fd: number;
	try {
		fd = openSync(
			path,
			constants.O_WRONLY |
				constants.O_CREAT |
				constants.O_NONBLOCK |
				constants.O_NOFOLLOW,
			0o644,
		);
	} catch {
		// A link, a fifo with no reader, or no folder to write in.
		return false;
	}
	try {
		const stat = fstatSync(fd);
		if (!stat.isFile() || stat.nlink !== 1) return false;
		// Cut only once it proves plain, so a fifo opened is never truncated.
		const bytes = Buffer.from(text, "utf8");
		let written = 0;
		while (written < bytes.length) {
			written += writeSync(fd, bytes, written, bytes.length - written, written);
		}
		ftruncateSync(fd, bytes.length);
		return true;
	} catch {
		// It went or changed as it was written: unwritten, as the caller allows.
		return false;
	} finally {
		closeQuietly(fd);
	}
}

/** Close `fd`, which a read has finished with whatever close says. */
function closeQuietly(fd: number): void {
	try {
		closeSync(fd);
	} catch {
		// What was read stands; a failed close loses nothing here.
	}
}
