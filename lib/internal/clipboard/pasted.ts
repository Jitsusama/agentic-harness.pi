/**
 * Pictures pasted into a session from another machine.
 *
 * A window on one machine can show a session that runs on another, and
 * Ctrl+V there reads the clipboard of the machine the person sits at.
 * What shows the session puts a pasted picture on the session's
 * machine as a file and pastes its path, as pi's own paste leaves one.
 * A writer on another machine can't know a session's own temporary
 * folder, so the file goes in a folder named the same everywhere:
 * `/tmp/pi-pasted/SESSION/`.
 *
 * This is how long such a picture is kept: a day, by its age alone.
 * Each session's start takes away, under that folder, every picture
 * written a day ago or more, whichever session's it is and whether or
 * not that session still runs; the pieces of a crossing that never
 * ended, once its folder is a day unwritten; and a session's folder
 * once it is empty and a day unwritten. A model that was handed a
 * picture's path has read the file within the turn, so a day is long
 * past any use of it, and no session need say it holds its folder or
 * clear it at its end.
 *
 * It takes only what a paste makes, by name and kind, and nothing
 * through a link: the root, each session's folder and each pieces
 * folder must be real folders of this account that it alone may
 * write, a picture a plain file, a piece a plain file named by its
 * number. It reads the whole folder at each start, which a day's
 * pictures keep short. The names are the writer's, which is another
 * program: one that named its files otherwise would have nothing of
 * its taken, and nothing here would say so.
 *
 * Known wrong: a paste that begins in the moment an old, empty
 * folder of its session is taken fails, and is sent again by the key.
 * A day is by the time a file says it was written, which whoever
 * wrote it chose: one dated ahead is kept until that day has passed.
 * Each folder is looked at by its path and then taken from by its
 * path, so a program of this account that swaps a session's folder
 * for a link between the two has a day-old file named as a paste
 * taken where the link leads; nothing else can be taken so.
 */

import {
	lstatSync,
	readdirSync,
	rmdirSync,
	type Stats,
	unlinkSync,
} from "node:fs";
import { join } from "node:path";

/** Where pasted pictures lie, a folder for each session beneath it. */
const PASTED_DIR = "/tmp/pi-pasted";

/** The variable that names another folder, which is how the tests do. */
const PASTED_VARIABLE = "PI_PASTED_DIR";

/** How long a pasted picture is kept after it was written. */
export const KEPT_MS = 24 * 60 * 60_000;

/** What a pasted picture's file is named, as pi's own paste names one. */
const PASTED = /^pi-clipboard-[A-Za-z0-9._-]+$/;

/** The folder a crossing's pieces lie in until they are joined. */
const PARTS = /^\.parts-[A-Za-z0-9-]+$/;

/** One piece there, named by its place among them. */
const PIECE = /^\d+$/;

/** The folder pasted pictures lie under, as `env` names it. */
export function pastedRoot(env: NodeJS.ProcessEnv = process.env): string {
	return env[PASTED_VARIABLE] || PASTED_DIR;
}

/** What one pass took away. */
export interface Left {
	/** Pictures, and pieces of pictures that never arrived whole. */
	readonly files: number;
	/** Folders left empty. */
	readonly folders: number;
}

/**
 * Takes away what is past its day under `root`, and says how much.
 * It never throws: what can't be read or removed is left for a later
 * pass, and stops nothing after it.
 */
export function leavePasted(root: string, now: number = Date.now()): Left {
	const own = process.getuid?.();
	let files = 0;
	let folders = 0;
	if (ownFolder(root, own) === undefined) return { files, folders };
	for (const name of listed(root)) {
		const folder = join(root, name);
		// Read before anything in it is taken, which would write it anew.
		const was = ownFolder(folder, own);
		if (was === undefined) continue;
		for (const entry of listed(folder)) {
			const path = join(folder, entry);
			if (PASTED.test(entry)) {
				if (unlinked(path, now)) files++;
			} else if (PARTS.test(entry)) {
				const parts = ownFolder(path, own);
				if (parts === undefined || !isOld(parts, now)) continue;
				for (const piece of listed(path)) {
					if (PIECE.test(piece) && unlinked(join(path, piece))) files++;
				}
				if (removed(path)) folders++;
			}
		}
		if (isOld(was, now) && removed(folder)) folders++;
	}
	return { files, folders };
}

/** Whether what `stat` describes was last written a day ago or more. */
function isOld(stat: Stats, now: number): boolean {
	return now - stat.mtimeMs >= KEPT_MS;
}

/** The bits of a folder's mode that let its group or others write it. */
const OTHERS_WRITE = 0o022;

/**
 * `path` as a real folder of the account `uid` that it alone may
 * write, never a link to one; else nothing. The writer makes each
 * folder so and refuses a root others may write: what others may
 * write, others may have filled.
 */
function ownFolder(path: string, uid: number | undefined): Stats | undefined {
	try {
		const stat = lstatSync(path);
		const ours = uid === undefined || stat.uid === uid;
		const alone = (stat.mode & OTHERS_WRITE) === 0;
		return stat.isDirectory() && ours && alone ? stat : undefined;
	} catch {
		// Not there, or not ours to look at: nothing to take from.
		return undefined;
	}
}

/** The names in `folder`, or none where it can't be read. */
function listed(folder: string): string[] {
	try {
		return readdirSync(folder);
	} catch {
		// Closed to us or gone: a later pass reads it.
		return [];
	}
}

/**
 * Whether the plain file at `path` was taken away, never a link or a
 * folder there; where `now` is given, only a file a day old.
 */
function unlinked(path: string, now?: number): boolean {
	try {
		const stat = lstatSync(path);
		if (!stat.isFile()) return false;
		if (now !== undefined && !isOld(stat, now)) return false;
		unlinkSync(path);
		return true;
	} catch {
		// Gone already, or not ours to take.
		return false;
	}
}

/** Whether the folder at `path` was taken away, which only an empty one is. */
function removed(path: string): boolean {
	try {
		rmdirSync(path);
		return true;
	} catch {
		// It holds something still.
		return false;
	}
}
