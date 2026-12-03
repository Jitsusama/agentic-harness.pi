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
 * between the last look and git's own opening of the file. A folder
 * that can't be listed is refused like a link, since git opens a file
 * in it by name all the same. Each name is taken as the bytes the
 * folder spells it with: read as text, one that isn't names a folder
 * that isn't there, and a link under it went unseen (round 000004 on
 * #2705, F16, F22).
 *
 * A named pipe is refused too. Git waits at one it reads, such as the
 * tree's `HEAD`, until a command writes to it, and that command can
 * make its link first: the look would be long past (council 000019 on
 * #2693, F20).
 *
 * Of a repository's objects only `info` and `pack` are looked
 * through, where git writes files by fixed names through a lock that
 * follows a link, as it does the commit graph (F19). An object itself
 * git writes under a name of its own choosing, through a file it
 * makes beside it, and the folders of those aren't looked through.
 */

import { type Dirent, lstatSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { errnoOf } from "../files/errno.ts";

/**
 * The most entries looked at before the look gives up: a tree's own
 * git folder holds tens, and a repository's `logs` and `refs` one for
 * each branch it ever had.
 */
const MOST = 200_000;

/**
 * The parts of the repository's own git folder `git` a sandboxed
 * command writes where git writes by fixed names: what the fence
 * lends there (`GIT_WRITTEN` in `fence.ts`), but for the objects
 * themselves and the resolutions git records, which no git of pi's
 * replays.
 */
export const lentOf = (git: string): readonly string[] =>
	["objects/info", "objects/pack", "lfs", "reftable", "refs", "logs"].map(
		(name) => join(git, name),
	);

/** What parts a folder's name from its entry's. */
const SEP = Buffer.from(sep);

/** Whether `error` says nothing stands there. */
const gone = (error: unknown) => {
	const code = errnoOf(error);
	return code === "ENOENT" || code === "ENOTDIR";
};

/** What the look found that git mustn't start beside. */
export type Planted =
	| { readonly link: string }
	| { readonly pipe: string }
	| { readonly unread: string };

/** What stands at `path` that git mustn't start beside, if it is such a thing. */
function plantedAt(
	path: string,
	is: { isSymbolicLink(): boolean; isFIFO(): boolean },
): Planted | undefined {
	if (is.isSymbolicLink()) return { link: path };
	return is.isFIFO() ? { pipe: path } : undefined;
}

/**
 * The first link or named pipe found in `folders` or under them, a
 * folder that is one itself, or what couldn't be looked through;
 * nothing where none stands. A folder that isn't there holds none.
 * The folders are looked through in the order given, so the last is
 * the one seen nearest git's start.
 */
export function plantedLink(folders: readonly string[]): Planted | undefined {
	let seen = 0;
	for (const root of folders) {
		const waiting: Buffer[] = [];
		try {
			const stat = lstatSync(root);
			const planted = plantedAt(root, stat);
			if (planted !== undefined) return planted;
			if (stat.isDirectory()) waiting.push(Buffer.from(root));
		} catch (error) {
			if (!gone(error)) return { unread: root };
		}
		for (let folder = waiting.pop(); folder; folder = waiting.pop()) {
			let entries: Dirent<Buffer>[];
			try {
				entries = readdirSync(folder, {
					withFileTypes: true,
					encoding: "buffer",
				});
			} catch (error) {
				if (gone(error)) continue;
				return { unread: folder.toString() };
			}
			seen += entries.length;
			if (seen > MOST) return { unread: folder.toString() };
			for (const entry of entries) {
				const path = Buffer.concat([folder, SEP, entry.name]);
				// Said as text, which a name that isn't is too unplain for.
				const planted = plantedAt(path.toString(), entry);
				if (planted !== undefined) return planted;
				if (entry.isDirectory()) waiting.push(path);
			}
		}
	}
	return undefined;
}
