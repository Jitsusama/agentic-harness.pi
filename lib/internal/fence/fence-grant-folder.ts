/**
 * nix-offload's grant folder, settled outside before the fence is laid.
 *
 * The fence binds nix-offload's folder writable inside (`fence.ts`), so
 * a fenced command can put a link where the grant folder is missing.
 * Followed into a place the fence lays, it can't be emptied, and the
 * fence lays itself as though nothing were planted; nix-offload outside
 * would then write its next grant through the link, beside what every
 * fenced command reads (council 000005, C, 1 December). nix-offload's
 * home module makes the folder itself on each activation, never as a
 * link, so a link there is set aside under a name nobody can guess,
 * and a missing folder is made, as nix-offload would make it. The fence
 * then finds a folder there, and empties it whole. Where it can't be
 * settled, as when a fenced command made nix-offload's folder
 * unreadable or kept a link from moving, the fence hides nix-offload's
 * whole folder instead, since it could otherwise hide nothing there and
 * hand the next command the builder key and grants (council 000066, A).
 */

import { randomBytes } from "node:crypto";
import { lstatSync, mkdirSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";

/** The grant folder, from the home folder, as the hidden list names it. */
export const GRANT_FOLDER = ".local/state/nix-offload/granted";

/** nix-offload's folder, from the home folder, in the hidden list's form. */
export const OFFLOAD_FOLDER = ".local/state/nix-offload/";

/**
 * Set aside a link of this account's at `home`'s grant folder and make
 * the folder where it is missing and nix-offload's folder stands.
 * Another account's link is left, since only its owner may move it.
 * Says whether the grant folder now stands as this account's own real
 * folder, or nix-offload's folder isn't there to hold one; anything
 * else, the fence hides `OFFLOAD_FOLDER` whole. It never throws, so an
 * unreadable folder hides rather than refuses every command after.
 */
export function settleGrantFolder(
	home: string,
	now: () => number = Date.now,
): boolean {
	const folder = join(home, GRANT_FOLDER);
	try {
		const parent = lstatSync(dirname(folder), { throwIfNoEntry: false });
		if (parent === undefined) return true;
		if (!parent.isDirectory()) return false;
		const stat = lstatSync(folder, { throwIfNoEntry: false });
		if (stat?.isDirectory()) return ownedHere(stat.uid);
		if (stat && !ownedHere(stat.uid)) return false;
		if (stat) {
			renameSync(
				folder,
				`${folder}.set-aside-${now()}-${randomBytes(4).toString("hex")}`,
			);
		}
		mkdirSync(folder, { mode: 0o700 });
		return true;
	} catch {
		// Unreadable, or moved or made meanwhile: nothing here is proved,
		// so the caller hides nix-offload's whole folder.
		return false;
	}
}

/**
 * Settle `home`'s grant folder, and say what the fence hides beyond its
 * list for it: nix-offload's whole folder where it couldn't be settled.
 */
export function offloadHidden(home: string): {
	alsoHidden?: readonly string[];
} {
	return settleGrantFolder(home) ? {} : { alsoHidden: [OFFLOAD_FOLDER] };
}

/** Whether a file of `uid`'s is this account's own, as any is where uids aren't. */
function ownedHere(uid: number): boolean {
	return process.getuid === undefined || uid === process.getuid();
}
