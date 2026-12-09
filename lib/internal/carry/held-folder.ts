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
 * no fenced command may rename.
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

/** Where this system names each of a process's open files as a path. */
export const OPEN_FILES = "/proc/self/fd";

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
 * The folder at `dir`, held for renames, or nothing where it is no
 * folder of its own at that very path by now: a link, something lying
 * past one, or nothing that can be opened. `open` is where open files
 * are named; where that isn't there, the folder is held by its name.
 */
export function heldFolder(
	dir: string,
	open: string = OPEN_FILES,
): HeldFolder | undefined {
	if (!existsSync(open)) {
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
