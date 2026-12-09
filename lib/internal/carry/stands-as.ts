/**
 * Which folder stands at a path, whatever name it has since: what a
 * tree an arrival made is written down by
 * ([`arrival-holds.ts`](arrival-holds.ts)), and what one judged a
 * session's own to put aside is known again by once it is moved
 * ([`earlier-tree.ts`](earlier-tree.ts)).
 *
 * A folder is known by the disk's own number for it and the time it
 * was made. The number alone is given again to a folder made once the
 * first is removed, so the time tells the two apart. A disk that keeps
 * no time of making says none for every folder, so there the number
 * alone is held to. The disk's own number as the machine counts its
 * disks is left out: a record keeps what this answers across the
 * days a session is away, and a disk mounted again, or a room
 * started again, may be counted anew, which read every folder on it
 * as another. A record names the path beside it, and no rename
 * crosses disks, so nothing is told apart by it that these don't.
 *
 * What it doesn't do: hold where node is given no time of making and
 * says the time of the last change in its place, as on a kernel
 * without statx or one whose sandbox refuses it. A rename changes
 * that time, so there a folder moved reads as another, and every tree
 * that would be put aside is put back and refused instead, as one
 * that isn't the folder judged. Nothing is lost by it.
 */

import { lstatSync } from "node:fs";

/**
 * Which folder stands at `path`, by the disk's own number for it and
 * the time it was made, or nothing where none can be looked at or
 * what stands there is no folder of its own.
 */
export function standsAs(path: string): string | undefined {
	try {
		const found = lstatSync(path, { bigint: true });
		return found.isDirectory()
			? `${found.ino}:${found.birthtimeNs}`
			: undefined;
	} catch {
		// Nothing there can be looked at, so nothing there was judged.
		return undefined;
	}
}

/**
 * What lies at `path` itself, folder, file or link, by the disk's own
 * number for it, or nothing where nothing can be looked at: enough to
 * say whether what was just moved there is what lies there now.
 */
export function entryAt(path: string): string | undefined {
	try {
		const found = lstatSync(path, { bigint: true });
		return `${found.dev}:${found.ino}`;
	} catch {
		// Nothing lies there that can be looked at.
		return undefined;
	}
}
