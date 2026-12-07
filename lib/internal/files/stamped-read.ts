/**
 * A file's parse kept while the file is the one it was read from, read
 * on the thread or off it.
 *
 * A file published by a rename has a new inode, and one written in
 * place a new mtime or size, so the three together say a change. A file
 * gone is forgotten, so what is kept never outlives what it was read
 * from. What `read` makes of an unreadable file is kept as well, so a
 * torn file is read again only once it changes. A file written twice
 * in one tick of its disk's clock can keep all three, which a file
 * written again every few seconds mends by itself; for one that is
 * not, `readSettledOff` keeps a parse only once its file has stood a
 * while. Unlike `parsedFiles`
 * (lib/internal/quest/documents/parsed-file.ts), these files are small and their
 * caller says when to forget the rest, so the map is the caller's.
 */

import { type Stats, statSync } from "node:fs";
import { stat } from "node:fs/promises";

/**
 * How long a file must have stood unwritten before its stamp is trusted
 * to say any write after it: a disk's clock ticks coarser than two
 * writes can land (a kernel's tick, and two seconds on the coarsest
 * filesystems), so a file written in place again in the tick of its
 * last write, to the same length, keeps its inode, time and size.
 */
export const SETTLED_MS = 2000;

/** A file's parse, and the file it came from, by its stat. */
export interface Stamped<T> {
	readonly stamp: string;
	readonly value: T | undefined;
}

/** What says a file is the one it was: its inode, mtime and size. */
export function stampOf(of: {
	readonly ino: number;
	readonly mtimeMs: number;
	readonly size: number;
}): string {
	return `${of.ino}:${of.mtimeMs}:${of.size}`;
}

/**
 * The file at `path` as `read` parses it, kept in `kept` while its stamp
 * stays as it was; a file gone is forgotten.
 */
export function readStamped<T>(
	kept: Map<string, Stamped<T>>,
	path: string,
	read: (path: string) => T | undefined,
): T | undefined {
	let stamp: string;
	try {
		stamp = stampOf(statSync(path));
	} catch {
		// Gone since it was listed, or never there: nothing to read.
		kept.delete(path);
		return undefined;
	}
	const was = kept.get(path);
	if (was?.stamp === stamp) return was.value;
	const value = read(path);
	kept.set(path, { stamp, value });
	return value;
}

/** The file at `path` as `readStamped` keeps it, read off the thread. */
export async function readStampedOff<T>(
	kept: Map<string, Stamped<T>>,
	path: string,
	read: (path: string) => Promise<T | undefined>,
): Promise<T | undefined> {
	let stamp: string;
	try {
		stamp = stampOf(await stat(path));
	} catch {
		// Gone since it was listed, or never there: nothing to read.
		kept.delete(path);
		return undefined;
	}
	const was = kept.get(path);
	if (was?.stamp === stamp) return was.value;
	const value = await read(path);
	kept.set(path, { stamp, value });
	return value;
}

/**
 * The file at `path` as `readStampedOff` keeps it, for a file nobody
 * writes again by a clock: its parse is kept only once the file has
 * stood {@link SETTLED_MS} unwritten, since nothing would ever read
 * again a file changed in the tick of the write a kept parse was read
 * after. One written more lately is read at each ask until it has
 * stood that long. A `read` that throws keeps nothing, and throws on.
 */
export async function readSettledOff<T>(
	kept: Map<string, Stamped<T>>,
	path: string,
	read: (path: string) => Promise<T | undefined>,
): Promise<T | undefined> {
	let found: Stats;
	try {
		found = await stat(path);
	} catch {
		// Gone since it was listed, or never there: nothing to read.
		kept.delete(path);
		return undefined;
	}
	const stamp = stampOf(found);
	const was = kept.get(path);
	if (was?.stamp === stamp) return was.value;
	// Asked before the read, so a write that lands during it is after.
	const settled = Date.now() - found.mtimeMs >= SETTLED_MS;
	kept.delete(path);
	const value = await read(path);
	if (settled) kept.set(path, { stamp, value });
	return value;
}
