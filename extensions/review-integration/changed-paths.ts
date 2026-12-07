/**
 * The paths a merged change touched, for the areas its landing names
 * (lib/internal/session/changed-areas.ts).
 *
 * Read from the provider's own diff route and nothing else. When a
 * backend refuses a big change's diff, the engine's `diff` fetches the
 * change into the local checkout and diffs it against the local base
 * branch, which can be stale and so take in other people's commits, and
 * the fetch runs on after anyone has stopped waiting for it. A change too
 * big for its backend's diff is a sweep, whose areas say little about
 * what its quest works on, so it names none.
 */

import {
	type DiffFile,
	filePath,
	parseUnifiedDiff,
} from "../../lib/core/review/diff.ts";
import type { BoundTarget } from "../../lib/core/review/engine.ts";
import { settledWithin } from "../../lib/internal/settled.ts";

/**
 * The longest a merge's answer, or a look at the queue, waits on a
 * change's diff to say its areas.
 */
export const CHANGED_PATHS_MS = 15_000;

/**
 * The files `bound`'s change touched, as its provider's diff says within
 * {@link CHANGED_PATHS_MS}; none for a target that isn't a hosted
 * change, or a diff refused or late.
 */
async function changedFiles(bound: BoundTarget): Promise<DiffFile[]> {
	const { target, provider } = bound;
	if (target.kind !== "change" || !provider.changes) return [];
	try {
		const text = await settledWithin(
			provider.changes.diff(target.change),
			CHANGED_PATHS_MS,
		);
		return text === undefined ? [] : parseUnifiedDiff(text).files;
	} catch {
		// Refused, or too big for its backend: a caller reads it as a
		// change that shows no paths.
		return [];
	}
}

/**
 * The paths `bound`'s change touched, a moved file by its new place;
 * none where its diff couldn't be read, since it landed all the same
 * and only what its quest is said to work on misses this one.
 */
export async function changedPaths(bound: BoundTarget): Promise<string[]> {
	return (await changedFiles(bound)).map(filePath);
}

/**
 * Every path `bound`'s change touched, a moved file's old place as
 * well as its new one: what a rule about where a change stays reads,
 * since a file moved out of a folder changed that folder too.
 */
export async function touchedPaths(bound: BoundTarget): Promise<string[]> {
	const paths = new Set<string>();
	for (const file of await changedFiles(bound)) {
		if (file.oldPath) paths.add(file.oldPath);
		if (file.newPath) paths.add(file.newPath);
	}
	return [...paths];
}

/**
 * Every path `bound`'s change touched, as {@link touchedPaths} says
 * them, or nothing where that can't be vouched for whole: one of its
 * files shows no path, as one whose name git quotes does in a change
 * with no `---` and `+++` pair. A diff that couldn't be read, or that
 * holds no file, says none. What lifts a rule for a change that stays
 * inside some folders reads this, since a file left out may lie
 * outside them.
 */
export async function everyTouchedPath(
	bound: BoundTarget,
): Promise<string[] | undefined> {
	const paths = new Set<string>();
	for (const file of await changedFiles(bound)) {
		if (!file.oldPath && !file.newPath) return undefined;
		if (file.oldPath) paths.add(file.oldPath);
		if (file.newPath) paths.add(file.newPath);
	}
	return [...paths];
}
