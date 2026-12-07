/**
 * A file's parse kept by its stamp, as `stamped-read.ts` keeps one, but
 * only once the file has stood unwritten a while: for a file something
 * may write in place and nothing writes again by a clock.
 *
 * A disk's clock ticks coarser than two writes can land: a kernel's
 * tick on most filesystems, two seconds on the coarsest. So a file
 * written in place again in the tick of its last write, to the same
 * length, keeps its inode, time and size, and a parse kept between the
 * two would stand for the first. A presence is published again every
 * few seconds, which mends it; a look is written a few times in its
 * life, so nothing would. A file written lately is therefore read at
 * each ask until it has stood, and only then kept.
 *
 * Apart from `stamped-read.ts` because a pi host's own program loads
 * that, and restarts when it changes; nothing a host loads reads this.
 */

import type { Stats } from "node:fs";
import { stat } from "node:fs/promises";
import { type Stamped, stampOf } from "./stamped-read.ts";

/**
 * How long a file must have stood unwritten before its stamp is trusted
 * to say any write after it: the coarsest tick of a disk's clock.
 */
export const SETTLED_MS = 2000;

/**
 * The file at `path` as `read` parses it off the thread, kept in `kept`
 * while its stamp stays as it was, once it has stood {@link SETTLED_MS}
 * unwritten; a file gone is forgotten. A `read` that throws keeps
 * nothing and throws on, so the next ask reads the file again.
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
	kept.delete(path);
	const value = await read(path);
	// Asked after the read: a write since the stat either moved the
	// stamp, or came so close to the last that this still counts as lately.
	if (Date.now() - found.mtimeMs >= SETTLED_MS)
		kept.set(path, { stamp, value });
	return value;
}
