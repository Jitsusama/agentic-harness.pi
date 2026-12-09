/**
 * The end of putting a carried tree in place, the same however the tree
 * came to hold what its bundle left out: the bundle's own commits taken,
 * the tree checked out on its branch at its head and given its changes;
 * and whether a tree already stands that way, as an arrival left it.
 */

import { join } from "node:path";
import type { HandedTree } from "./handover.ts";
import type { ViewGit } from "./origin-view.ts";

/**
 * Takes the bundle's own commits, once what it left out is here; answers
 * why not, or nothing once the tree's head is here.
 */
export async function takeBundle(
	git: ViewGit,
	tree: HandedTree,
	from: string,
): Promise<string | undefined> {
	if (tree.bundle !== undefined) {
		const fetched = await git.run(
			"fetch",
			"-q",
			join(from, tree.bundle),
			`refs/heads/${tree.branch}`,
		);
		if (fetched.code !== 0)
			return `git couldn't take its bundle: ${fetched.stderr.trim()}`;
	}
	return (await git.ok("cat-file", "-e", `${tree.head}^{commit}`))
		? undefined
		: `Its head ${tree.head} didn't come.`;
}

/**
 * Checks the tree out on its branch at its head and gives it its
 * changes; answers why not, or nothing once it stands as carried. A
 * branch here holding commits the carried one lacks is never moved.
 */
export async function standOnBranch(
	git: ViewGit,
	tree: HandedTree,
	from: string,
): Promise<string | undefined> {
	const local = await git.said(
		"rev-parse",
		"--verify",
		"-q",
		`refs/heads/${tree.branch}`,
	);
	if (
		local !== undefined &&
		!(await git.ok("merge-base", "--is-ancestor", local, tree.head))
	) {
		return `Its branch ${tree.branch} here has commits the carried one lacks.`;
	}
	const checkedOut = await git.run(
		"checkout",
		"-q",
		"-B",
		tree.branch,
		tree.head,
	);
	if (checkedOut.code !== 0) {
		return `git couldn't check out ${tree.branch}: ${checkedOut.stderr.trim()}`;
	}
	if (tree.patch === undefined) return undefined;
	const patch = join(from, tree.patch);
	const applied = await git.run("apply", "--binary", patch);
	return applied.code === 0 ? undefined : standThroughIndex(git, patch);
}

/**
 * Gives the tree the changes of `patch` that a plain apply refused;
 * answers why not, or nothing once they stand. In a sparse checkout a
 * patch that changes a tracked file the checkout leaves out is refused
 * whole, since the file isn't there, and what it changes inside the
 * checkout with it (run on git 2.56.1, 9 December). Applied to the
 * index too, git writes such a file itself; the index is then put back
 * as the head has it, so the changes stand unstaged, as they left. The
 * tree was checked out at its head a moment before, so its index holds
 * nothing else to lose. Anywhere else this apply asks more than the
 * plain one did and says no for the same reason.
 *
 * A file the patch removes is read from the index before it is put
 * back: see {@link shownRemoved}.
 *
 * Not held: the steps are four, and a tree left between them, by a
 * git that failed or a carry stopped, stands with its changes staged,
 * or, past the third, unstaged with a file they remove marked to be
 * skipped again, its removal in no status. It is said so where git
 * answered; arriving again finds the files as carried and says the
 * tree stands, the removal still unshown (council 000086 on #3120;
 * read, not run). A tree cloned for the arrival is taken out when it
 * is refused, so this is one that stood there before.
 */
async function standThroughIndex(
	git: ViewGit,
	patch: string,
): Promise<string | undefined> {
	const applied = await git.run("apply", "--binary", "--index", patch);
	if (applied.code !== 0) {
		return `Its changes didn't apply: ${applied.stderr.trim()}`;
	}
	const removed = await git.run(
		"diff",
		"--cached",
		"--name-only",
		"--no-renames",
		"--diff-filter=D",
		"-z",
	);
	const unstaged = removed.code === 0 ? await git.run("reset", "-q") : removed;
	if (unstaged.code !== 0) {
		return `Its changes stand staged, since git couldn't take them out of its index: ${unstaged.stderr.trim()}`;
	}
	return shownRemoved(
		git,
		removed.stdout.split("\0").filter((path) => path !== ""),
	);
}

/** How many paths one git is given, well under what a command line holds. */
const PATHS_A_GIT = 100;

/**
 * Has the tree show each of `paths`, files its changes removed, as
 * removed; answers why not, or nothing once each shows.
 *
 * What it gives: putting the index back as the head has it gives an
 * entry the sparse checkout leaves out its mark to be skipped once
 * more, and git shows no removal of a file so marked: the tree said it
 * stood whole, the removal was in no status and no later commit, and
 * the tree it left was let go as carried (run on git 2.56.1, 9
 * December). The mark is taken off each, which changes nothing for a
 * path that has none. Its cost: one git for each hundred files removed.
 */
async function shownRemoved(
	git: ViewGit,
	paths: readonly string[],
): Promise<string | undefined> {
	for (let at = 0; at < paths.length; at += PATHS_A_GIT) {
		const shown = await git.run(
			"update-index",
			"--no-skip-worktree",
			"--",
			...paths.slice(at, at + PATHS_A_GIT),
		);
		if (shown.code !== 0) {
			return `Its changes remove a file git is told to skip, and git couldn't be told otherwise, so the removal doesn't show: ${shown.stderr.trim()}`;
		}
	}
	return undefined;
}

/**
 * Whether the tree already stands as carried: on its branch at its head,
 * with its changes in place, as arriving left it before.
 */
export async function standsAsCarried(
	git: ViewGit,
	tree: HandedTree,
	from: string,
): Promise<boolean> {
	if (
		(await git.said("symbolic-ref", "-q", "--short", "HEAD")) !== tree.branch
	) {
		return false;
	}
	if ((await git.said("rev-parse", "HEAD")) !== tree.head) return false;
	const changed =
		(await git.said("status", "--porcelain", "--untracked-files=all")) !== "";
	if (tree.patch === undefined) return !changed;
	return (
		changed &&
		git.ok("apply", "--binary", "--reverse", "--check", join(from, tree.patch))
	);
}
