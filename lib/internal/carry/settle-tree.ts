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
 */
async function standThroughIndex(
	git: ViewGit,
	patch: string,
): Promise<string | undefined> {
	const applied = await git.run("apply", "--binary", "--index", patch);
	if (applied.code !== 0) {
		return `Its changes didn't apply: ${applied.stderr.trim()}`;
	}
	const unstaged = await git.run("reset", "-q");
	return unstaged.code === 0
		? undefined
		: `Its changes stand staged, since git couldn't take them out of its index: ${unstaged.stderr.trim()}`;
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
