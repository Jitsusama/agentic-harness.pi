/**
 * Reads the repositories that stand untracked in a working tree, for
 * the guard that keeps pi's git out of a repository a command made
 * inside the one it runs in (`nested-gits.ts`).
 *
 * An `add` names each in the index as a gitlink. A sandboxed command
 * can't where the fence keeps the index from it, as a strict session's
 * does, so pi's own add did it for one: its record staged a repository
 * a strict session had put in its tree, was refused at the commit, and
 * left the gitlink staged. A plain `git status` there, typed by hand,
 * then ran the filter planted in it (ISXEG8's run on optimus, 3
 * December).
 *
 * They are read with git itself, as the index is: git lists what
 * stands untracked and ends a repository's name in a slash, as it ends
 * no file's, at any depth and whether or not it holds a commit (lab 22
 * on git 2.56.1).
 */

import { spawnSync } from "node:child_process";
import { KEPT_CLOSED, textOf } from "./index-gitlinks.ts";

/**
 * The repositories that stand untracked in the working folder `top` of
 * the repository whose git folder is `gitDir`, by path from `top`, or
 * nothing when they couldn't be read. `given` is what git is given
 * first, and `ignored` has those git is told to ignore read too, as an
 * add that forces them in takes them.
 */
export type Untracked = (
	outer: { readonly top: string; readonly gitDir: string },
	given: readonly string[],
	ignored: boolean,
) => readonly string[] | undefined;

/** How long the reading of a working tree may take. */
const LISTING_MS = 60_000;

/**
 * Git's listing of what stands untracked, cut before it reaches pi to
 * the names that end in a slash: a tree can hold millions of files.
 * Git ends each name with a NUL and spells it as it is, so the two are
 * swapped for grep to read a name as a line. A git that fails says so
 * on a line no name can be.
 */
const LISTING = `{ git "$@" || printf 'FAILED\\0'; } | LC_ALL=C tr '\\0\\n' '\\n\\0' | LC_ALL=C grep -a -e '/$' -e '^FAILED$'`;

/** Git's own listing, with this process's environment. */
export const untracked: Untracked = ({ top, gitDir }, given, ignored) => {
	const ran = spawnSync(
		"sh",
		[
			"-c",
			LISTING,
			"pi-untracked",
			"--no-pager",
			...given,
			...KEPT_CLOSED,
			`--git-dir=${gitDir}`,
			`--work-tree=${top}`,
			"ls-files",
			"--sparse",
			"--others",
			...(ignored ? [] : ["--exclude-standard"]),
			"-z",
			"--",
			":/",
		],
		{ cwd: top, timeout: LISTING_MS, stdio: ["ignore", "pipe", "ignore"] },
	);
	// grep answers 1 when no line matched: git ran and named none.
	if (ran.status === 1) return [];
	if (ran.status !== 0) return undefined;
	const text = textOf(ran.stdout);
	if (text === undefined) return undefined;
	const paths: string[] = [];
	for (const line of text.split("\n")) {
		if (line === "") continue;
		if (line === "FAILED") return undefined;
		paths.push(line.replaceAll("\0", "\n").slice(0, -1));
	}
	return paths;
};
