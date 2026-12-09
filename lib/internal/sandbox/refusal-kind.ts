/**
 * A refusal by pi's git guard in words of its kind alone.
 *
 * The guard's refusals name folders, and some of those a command in
 * the tree could choose: a tree's `.git` file names its repository, and
 * a sandboxed command can write that file. So where a refusal is said
 * on to a listing, a log or another session, it is said in fixed words
 * that name no path, one sentence for each kind.
 */

import { withoutDoor } from "./tree-git.ts";

/**
 * The guard's refusals, each in fixed words that name no path. Some of
 * its own name a folder a command in the tree could choose, so they are
 * never said back; reclaim keeps the same rule. Each shape is read from
 * just past the tree's own folder, where every refusal starts, so a
 * folder named later in it can't pass for another kind.
 */
const REFUSALS: readonly (readonly [RegExp, string])[] = [
	[
		/^'s git folder .* holds a commondir, which would have git read the settings of another folder/s,
		"its git folder holds a commondir, which would have git read the settings of another folder, so git won't run there",
	],
	[
		/^'s \.git is a link, which pi won't follow outside the sandbox/,
		"its .git is a link, which pi won't follow outside the sandbox: git would run whatever settings it leads to",
	],
	[
		/^ lies where the work tool cuts trees but holds no \.git, as when a command removed it/,
		"it lies where the work tool cuts trees but holds no .git, as when a command removed it, so git won't run there: a .git put back later could name a git folder of a command's own",
	],
	[
		/^ lies where the work tool cuts trees but holds a repository of its own/,
		"it lies where the work tool cuts trees but holds a repository of its own rather than a worktree, so git won't run there",
	],
	[
		/^'s \.git file names no worktree whose repository names it back/,
		"its .git file names no worktree whose repository names it back, so git won't run there: a command may have pointed it at a git folder of its own",
	],
	[
		/^ is a worktree of .*, which the sandbox doesn't keep read-only/s,
		"it is a worktree of a repository the sandbox doesn't keep read-only, so a sandboxed command could have set what git runs there, and pi runs git outside the sandbox",
	],
	[
		/^ is a repository the sandbox doesn't keep read-only/,
		"it is a repository the sandbox doesn't keep read-only, so a sandboxed command could have set what git runs there, and pi runs git outside the sandbox",
	],
];

/**
 * What the guard's refusal of the tree at `top` says, in words of its
 * kind alone, or nothing for one that doesn't start with that folder or
 * is of no kind kept here.
 */
export function refusalKind(whole: string, top: string): string | undefined {
	const refused = withoutDoor(whole);
	if (!refused.startsWith(top)) return undefined;
	const said = refused.slice(top.length);
	return REFUSALS.find(([shape]) => shape.test(said))?.[1];
}
