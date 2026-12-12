/**
 * How a carry's records are looked at on disk: when a plain file was
 * written, and the names in a folder.
 *
 * Each reads what isn't there as nothing. What is there and can't be
 * looked at or listed, as on a disk that fails for a moment or with
 * no file left to open, is read two ways, as its asker says. Most
 * take it as nothing too: a start that asks whether its session was
 * carried away is let in, which is what it did before anything asked.
 * An asker for whom nothing means something lost says `sure`, and the
 * read then throws: a record that can't be read says nothing either
 * way (closed-here.ts).
 *
 * What `sure` costs its asker: one folder or file that stays
 * unreadable fails every asking that reaches it, for as long as it
 * stays so. And whether a file is there can't be told where its
 * folder can't be searched, so a look into such a folder throws
 * though it may hold no such file.
 */

import { lstatSync, readdirSync } from "node:fs";
import { codeOf, isMissing } from "./beside-record.ts";

/**
 * Whether a failed look, listing or open says no record can be
 * there, which a `sure` asker reads as none: nothing is, the path is
 * longer than any name a disk takes, or a link above it leads back to
 * itself. The kernel gives those two codes also for a whole path
 * past its longest and for a chain of more links than it follows,
 * and a file can lie past either. No carry writes one there, since
 * each writes by this same path and through no link, so only what
 * can write in a quest's scratch can lay such a path, and that can
 * remove the record outright (closed-here.ts).
 */
export function noneThere(error: unknown): boolean {
	const code = codeOf(error);
	return isMissing(error) || code === "ENAMETOOLONG" || code === "ELOOP";
}

/**
 * When the plain file at `path` was last written, or nothing where
 * none is. Where it can't be looked at: nothing, or a throw for an
 * asker that is `sure`.
 */
export function writtenAt(path: string, sure = false): number | undefined {
	try {
		const stats = lstatSync(path);
		return stats.isFile() ? stats.mtimeMs : undefined;
	} catch (error) {
		if (sure && !noneThere(error)) throw error;
		// No such file, or one its asker reads as none.
		return undefined;
	}
}

/**
 * The names in the folder at `path`, in order, or none where no
 * folder is there. Where it can't be listed: none, or a throw for an
 * asker that is `sure`.
 */
export function namesIn(path: string, sure = false): string[] {
	try {
		return readdirSync(path).sort();
	} catch (error) {
		if (sure && !noneThere(error)) throw error;
		// No such folder, or one its asker reads as empty.
		return [];
	}
}
