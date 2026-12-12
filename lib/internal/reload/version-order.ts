/**
 * Which of two versions of an install came first.
 *
 * An install records order only as history does: each version is named
 * by its commit, so one came before another where its commit is an
 * ancestor of the other's. A version built as a clone of the install's
 * mirror says its commit and holds that history itself. One built as
 * the package's files alone holds neither, so its folder's name says
 * its commit and the install's mirror is asked.
 */

import { execFile } from "node:child_process";
import { headFromFiles, repositoryOf } from "./head.ts";
import { commitNamed, mirrorOf } from "./loaded.ts";

/** How long one git call may take before its answer counts as none. */
const GIT_TIMEOUT_MS = 5_000;

/**
 * Whether the commit `version` runs came before, and isn't, the one
 * `root` runs, as `root`'s history says, or its install's mirror where
 * it holds none; undefined when git gave no answer. What can't be read
 * (a version's commit, or anywhere to ask) is no step back.
 */
export async function cameBefore(
	version: string,
	root: string,
): Promise<boolean | undefined> {
	const theirs = headFromFiles(version) ?? commitNamed(version);
	const own = headFromFiles(root) ?? commitNamed(root);
	if (theirs === undefined || own === undefined || theirs === own) return false;
	const mirror = mirrorOf(root);
	const ownHistory = repositoryOf(root) !== undefined;
	const at = ownHistory
		? ["-C", root]
		: mirror !== undefined
			? ["--git-dir", mirror]
			: undefined;
	if (at === undefined) return false;
	return new Promise<boolean | undefined>((done) => {
		execFile(
			"git",
			[...at, "merge-base", "--is-ancestor", theirs, own],
			{ timeout: GIT_TIMEOUT_MS },
			// It exits 0 for an ancestor, 1 for none, and fails for a commit
			// the history lacks: in a version's own history that is one
			// after its own, and in a mirror, which is fetched before a
			// version is built, a fetch not yet whole, which says neither.
			// A git killed at its timeout, or one that never started, said
			// neither.
			(error) => done(error === null ? true : gitAnswered(error, ownHistory)),
		);
	});
}

/** What `merge-base --is-ancestor` exits with for "not an ancestor". */
const NOT_AN_ANCESTOR = 1;

/**
 * false when git itself exited with a code, undefined when it was
 * killed or never ran; asked of a mirror, false only for the code
 * that says "not an ancestor".
 */
function gitAnswered(
	error: { readonly code?: unknown; readonly killed?: boolean },
	ownHistory: boolean,
): false | undefined {
	if (typeof error.code !== "number" || error.killed === true) return undefined;
	return ownHistory || error.code === NOT_AN_ANCESTOR ? false : undefined;
}
