/**
 * Whether git reads a carried tree's files from the folder the carry
 * names, or from another.
 *
 * Git asked of a folder answers where its tree's top lies, and two
 * things put that elsewhere: the folder lies inside another tree, which
 * git walks up to, or the tree's own settings name another folder as
 * its work tree (`core.worktree`). A carry takes a tree's changes with
 * an `add`, and letting a carried tree go takes them anew to tell them
 * from those that went; with the setting, that add hashes the other
 * folder's files into the tree's own objects. On a cloud room a fenced
 * command writes those settings and reads those objects, and the add
 * runs outside every fence: so it read whatever the room's worker
 * reads and its fence keeps closed, with no turn to win (run on git
 * 2.56.1, 9 December, in a clone and in a linked worktree with
 * settings of its own; a linked worktree reads none from the settings
 * it shares with its checkout).
 *
 * So a tree whose top lies elsewhere is refused before anything of it
 * is taken, and kept where it is rather than let go, in words that
 * name the setting to unset. What that gives: no folder a fenced
 * command chose is hashed where it reads. Its cost: a tree honestly
 * kept with its work tree elsewhere stays here until the setting is
 * unset; the work tool cuts none so.
 */

import type { Exec } from "../../core/exec/index.ts";
import { checkoutSaid, isOwnTree } from "./last-copy.ts";

/**
 * Why the tree at `tree` can't be read as itself, given `top`, where
 * git says its top lies; nothing where that is the folder itself.
 */
export async function whyTopElsewhere(
	exec: Exec,
	tree: string,
	top: string,
): Promise<string | undefined> {
	if (isOwnTree(top, tree)) return undefined;
	const named = await exec("git", [
		"-C",
		tree,
		"config",
		"--get",
		"core.worktree",
	]);
	return named.code === 0 && named.stdout.trim() !== ""
		? `Its settings name another folder, ${checkoutSaid(top)}, as its work tree (core.worktree), so git would read that folder's files as this tree's. Nothing of it was read; unset that setting in the tree first.`
		: `It lies inside another tree, ${checkoutSaid(top)}, not a tree of its own.`;
}
