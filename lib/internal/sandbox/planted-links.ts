/**
 * Looks for a link in the parts of a git folder sandboxed commands
 * write, for the guard on pi's git outside the sandbox
 * (`tree-git.ts`).
 *
 * Git opens some of what it keeps in a git folder by name and writes
 * to whatever stands there, following a link. A worktree's own git
 * folder is its session's to write, and so are a kept repository's
 * `logs` and `refs`. A link a command put at `COMMIT_EDITMSG` had pi's
 * commit write its message, which the session words, over the file it
 * led to, and one at `logs/HEAD` had it add its line to that file
 * (lab 28 on git 2.56.1; council 000017 on #2690, F3, F15). Read the
 * other way, a link at a file git takes text from hands it a file the
 * sandbox can't read (F2).
 *
 * No link belongs in those parts: git makes none there. So pi's git
 * runs only where none stands, and a git that waits its turn in the
 * machine's queue looks again as its turn comes
 * (`../priority/linkless-git.sh`). What is left open is a link made
 * between the last look and git's own opening of the file. Objects
 * aren't looked through: git writes each under a name of its own
 * choosing, through a file it makes beside it. A folder that can't be
 * listed is refused like a link, since git opens a file in it by name
 * all the same.
 */

import { type Dirent, lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { errnoOf } from "../files/errno.ts";

/**
 * The most entries looked at before the look gives up: a tree's own
 * git folder holds tens, and a repository's `logs` and `refs` one for
 * each branch it ever had.
 */
const MOST = 200_000;

/**
 * The parts of the repository's own git folder `git` a sandboxed
 * command writes, but for its objects and the resolutions git records,
 * which no git of pi's replays: what the fence lends there
 * (`GIT_WRITTEN` in `fence.ts`).
 */
export const lentOf = (git: string): readonly string[] =>
	["logs", "refs", "reftable", "lfs"].map((name) => join(git, name));

/** Whether `error` says nothing stands there. */
const gone = (error: unknown) => {
	const code = errnoOf(error);
	return code === "ENOENT" || code === "ENOTDIR";
};

/**
 * The first link found in `folders` or under them, a folder that is
 * one itself, or what couldn't be looked through; nothing where no
 * link stands. A folder that isn't there holds none.
 */
export function plantedLink(
	folders: readonly string[],
): { readonly link: string } | { readonly unread: string } | undefined {
	const waiting: string[] = [];
	for (const folder of folders) {
		try {
			const stat = lstatSync(folder);
			if (stat.isSymbolicLink()) return { link: folder };
			if (stat.isDirectory()) waiting.push(folder);
		} catch (error) {
			if (!gone(error)) return { unread: folder };
		}
	}
	let seen = 0;
	for (let folder = waiting.pop(); folder; folder = waiting.pop()) {
		let entries: Dirent[];
		try {
			entries = readdirSync(folder, { withFileTypes: true });
		} catch (error) {
			if (gone(error)) continue;
			return { unread: folder };
		}
		seen += entries.length;
		if (seen > MOST) return { unread: folder };
		for (const entry of entries) {
			const path = join(folder, entry.name);
			if (entry.isSymbolicLink()) return { link: path };
			if (entry.isDirectory()) waiting.push(path);
		}
	}
	return undefined;
}
