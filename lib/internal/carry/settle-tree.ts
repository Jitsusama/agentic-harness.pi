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
	return (await heldBack(git, tree)) ?? (await checkOut(git, tree, from));
}

/**
 * Why the tree's branch isn't moved to the carried head: here it holds
 * commits the carried one lacks. Nothing in the tree is written to
 * say so.
 */
export async function heldBack(
	git: ViewGit,
	tree: HandedTree,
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
	return undefined;
}

/**
 * Checks the tree out on its branch at its head and gives it its
 * changes, once {@link heldBack} lets its branch move; answers why
 * not. A tree it fails in may hold carried files all the same: git
 * writes a checkout's files before it moves the head.
 */
export async function checkOut(
	git: ViewGit,
	tree: HandedTree,
	from: string,
): Promise<string | undefined> {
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
	const applied = await git.run("apply", "--binary", join(from, tree.patch));
	return applied.code === 0
		? undefined
		: `Its changes didn't apply: ${applied.stderr.trim()}`;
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
