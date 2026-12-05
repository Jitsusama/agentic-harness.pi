/**
 * Which worktrees a held path holds beside itself.
 *
 * A claim or a record may name a folder that holds its checkout rather
 * than the checkout: a World tree is cut as a folder with its checkout
 * in `src/`, a quest lists the folder, and git lists only the checkout.
 * Compared path for path, three live quests' trees read as nobody's,
 * and a reclaim took them on 4 December.
 *
 * So a held path that is no worktree of the repository holds the
 * worktrees inside it, down to the first: a tree cut inside one of
 * those is a tree of its own, which its own holder answers for, as is
 * a tree cut under a held path that is itself a worktree. Holding those
 * too would keep finished trees for good wherever a quest lists a
 * repository's main checkout.
 *
 * Which held paths are worktrees is read from git's own list, never
 * from what stands on the disk: asking whether a held folder has a
 * `.git` would let any file of that name, as a `git init` run in the
 * folder leaves, switch its hold off. A path git doesn't list holds.
 */

import { sep } from "node:path";

/**
 * Whether a listed worktree lies inside one of `held` that git doesn't
 * list, with no other listed worktree between the two. Every path as
 * the disk resolves it.
 */
export function heldWithin(
	held: readonly string[],
	listed: readonly string[],
): (path: string) => boolean {
	const trees = new Set(listed);
	const folders = held.filter((path) => !trees.has(path));
	const inside = (path: string, folder: string): boolean =>
		path.startsWith(`${folder}${sep}`);
	return (path) =>
		folders.some(
			(folder) =>
				inside(path, folder) &&
				!listed.some(
					(between) => inside(between, folder) && inside(path, between),
				),
		);
}
