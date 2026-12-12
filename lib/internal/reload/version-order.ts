/**
 * Which of two versions of an install came first, as each version's
 * own history says: what the host asks today, here so the mend that
 * follows can be held by cases.
 */

import { execFile } from "node:child_process";
import { headFromFiles } from "./head.ts";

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
	const theirs = headFromFiles(version);
	const own = headFromFiles(root);
	if (theirs === undefined || own === undefined || theirs === own) return false;
	return new Promise<boolean | undefined>((done) => {
		execFile(
			"git",
			["-C", root, "merge-base", "--is-ancestor", theirs, own],
			{ timeout: GIT_TIMEOUT_MS },
			(error) => done(error === null ? true : gitAnswered(error)),
		);
	});
}

/** false when git itself exited with a code, undefined when it was killed or never ran. */
function gitAnswered(error: {
	readonly code?: unknown;
	readonly killed?: boolean;
}): false | undefined {
	return typeof error.code === "number" && error.killed !== true
		? false
		: undefined;
}
