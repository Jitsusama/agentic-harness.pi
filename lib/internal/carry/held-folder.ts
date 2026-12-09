/**
 * A folder held open, so that what is renamed into or out of it goes
 * to that folder whatever its name comes to lead to.
 *
 * An arrival runs outside every fence and renames a tree by a path in
 * a room's shared trees, where a fenced command can swap any folder on
 * the way for a link between a look and the rename. Taken by its name,
 * the rename then moves a folder out of wherever that link leads, one
 * no fence grants, or puts one there. So the folder the tree lies in
 * is opened once, as a folder and never through a link, and the
 * renames name it by that open file (`/proc/self/fd`): they act on
 * the folder that was opened, wherever its name leads since.
 *
 * Only Linux names an open file as a path, and rooms are Linux. On
 * any other system the folder is held by its name alone, as before:
 * there the place lies among the work tool's own trees, whose folder
 * no fenced command may rename. On Linux nothing is held by name: a
 * process there that can't name its open files, as with no `/proc`
 * in its view, holds no folder at all, so nothing is moved and the
 * arrival says so, where a hold by name would be the one a fenced
 * command can turn.
 */

import {
	closeSync,
	constants,
	existsSync,
	openSync,
	readlinkSync,
	realpathSync,
} from "node:fs";
import { join } from "node:path";
import { messageOf } from "./message.ts";

/**
 * Where this system names each of a process's open files as a path,
 * or null where it names none and a folder is held by its name.
 */
export const OPEN_FILES: string | null =
	process.platform === "linux" ? "/proc/self/fd" : null;

/** Why a folder isn't held, as it is said after the folder's path. */
export const NOT_HELD =
	"can't be held as a folder of its own by now, since a link stands on the way to it or this process can't name its open files";

/** A folder to rename into and out of. */
export interface HeldFolder {
	/** The path that names the folder for a rename. */
	readonly at: string;
	/** Set where it is held by its name alone, which may lead elsewhere since. */
	readonly byName?: true;
	/** Where the folder lies by now, or nothing where that can't be said. */
	lies(): string | undefined;
	/** Lets the folder go; asked once, when the renames are done. */
	close(): void;
}

/**
 * What `error` says, with the open file `folder` is held by said as
 * `dir`, the place it was held at: a rename through it fails naming
 * that open file, which is a number of a process gone by the time
 * anyone reads the line. The place goes in as it is spelled, whatever
 * marks its name holds.
 */
export function saidOfHeld(
	folder: HeldFolder,
	dir: string,
	error: unknown,
): string {
	return messageOf(error).replaceAll(folder.at, () => dir);
}

/**
 * The folder at `dir`, held for renames, or nothing where it is no
 * folder of its own at that very path by now: a link, something lying
 * past one, or nothing that can be opened. `open` is where open files
 * are named, or null for a system that names none, where the folder
 * is held by its name; where it names a place that isn't there, open
 * files should be named and aren't, and nothing is held.
 */
export function heldFolder(
	dir: string,
	open: string | null = OPEN_FILES,
): HeldFolder | undefined {
	if (open !== null && !existsSync(open)) return undefined;
	if (open === null) {
		const lies = () => {
			try {
				return realpathSync(dir);
			} catch {
				// Nothing lies there to follow.
				return undefined;
			}
		};
		return lies() === dir
			? { at: dir, byName: true, lies, close: () => undefined }
			: undefined;
	}
	let file: number;
	try {
		file = openSync(
			dir,
			constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
		);
	} catch {
		// A link, no folder, or nothing: none of them is held.
		return undefined;
	}
	const at = join(open, String(file));
	const lies = () => {
		try {
			return readlinkSync(at);
		} catch {
			// The open file names no path any more.
			return undefined;
		}
	};
	// What was opened lies where it was asked for only if no folder on
	// the way to it was a link: the open file's own path says.
	if (lies() !== dir) {
		closeSync(file);
		return undefined;
	}
	return { at, lies, close: () => closeSync(file) };
}
