/**
 * The move of an install that a session's watch didn't say, a version
 * removed from under the session among them.
 *
 * The follower reads an install's link for a move its watch missed
 * (follow.ts's `missedMove`), by the real paths of the version it runs
 * and the one the link leads onto. A version folder that no longer
 * exists has no real path, so that reading says nothing of it, and
 * such a session ran on from files that were gone unless its watch
 * had heard the link move.
 *
 * So a removed version is named here by where it sat beneath the
 * nearest folder above it that still stands, and judged as a standing
 * one is: by the install it sat in and by where the link leads. A
 * folder that was no version of the link's install says nothing, and
 * neither does a link onto nothing, which there is nothing to come up
 * to.
 *
 * It lies beside follow.ts rather than in it: the pi host loads that
 * file for another of its names, and this reading is the follower's
 * alone. The two readings are one question, though, and `missedMove`
 * there still says of itself that a version gone is nothing to come
 * up to: fold this into it when that file next changes for a reason
 * of its own.
 */

import { existsSync, lstatSync, realpathSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { type Moved, missedMove } from "./follow.ts";
import { installOfVersion } from "./loaded.ts";

/**
 * The move of the install named by `link` onto another version than
 * the one `running` is, read from the link rather than heard: one a
 * lost watch missed, or one off a version since removed; or nothing.
 */
export function unheardMove(running: string, link: string): Moved | undefined {
	return missedMove(running, link) ?? removedMove(running, link);
}

/**
 * The move of the install named by `link` off `running`, where that
 * version's folder is gone while the link leads on; or nothing.
 */
function removedMove(running: string, link: string): Moved | undefined {
	// A version that stands is read by its real path (missedMove).
	if (existsSync(running)) return undefined;
	let now: string;
	let install: string;
	try {
		if (!lstatSync(link).isSymbolicLink()) return undefined;
		now = realpathSync(link);
		install = realpathSync(dirname(link));
	} catch {
		// No link, or one onto nothing: nothing to come up to.
		return undefined;
	}
	if (installOfVersion(whereItSat(running)) !== install) return undefined;
	return { root: link, from: basename(running), to: basename(now) };
}

/**
 * The path a removed `folder` had beneath the nearest folder above it
 * that still stands, by that folder's real path: node names running
 * code by its real path, while settings name a link as written.
 */
function whereItSat(folder: string): string {
	const gone: string[] = [];
	let standing = folder;
	for (;;) {
		try {
			return join(realpathSync(standing), ...gone);
		} catch {
			// Removed, or never there: named by where it sat, a folder up.
		}
		const above = dirname(standing);
		if (above === standing) return folder;
		gone.unshift(basename(standing));
		standing = above;
	}
}
