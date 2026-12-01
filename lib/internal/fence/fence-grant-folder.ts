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
 * then finds a folder there, and empties it whole.
 */

import { randomBytes } from "node:crypto";
import { lstatSync, mkdirSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";

/** The grant folder, from the home folder, as the hidden list names it. */
export const GRANT_FOLDER = ".local/state/nix-offload/granted";

/**
 * Set aside a link of this account's at `home`'s grant folder and make
 * the folder where it is missing and nix-offload's folder stands.
 * Another account's link is left, since only its owner may move it.
 * It never throws: a folder a fenced command made unreadable leaves the
 * fence to lay itself as it finds the disk, rather than refuse every
 * command after.
 */
export function settleGrantFolder(
	home: string,
	now: () => number = Date.now,
): void {
	const folder = join(home, GRANT_FOLDER);
	try {
		const parent = lstatSync(dirname(folder), { throwIfNoEntry: false });
		if (!parent?.isDirectory()) return;
		const stat = lstatSync(folder, { throwIfNoEntry: false });
		if (stat?.isDirectory()) return;
		if (stat && process.getuid && stat.uid !== process.getuid()) return;
		if (stat) {
			renameSync(
				folder,
				`${folder}.set-aside-${now()}-${randomBytes(4).toString("hex")}`,
			);
		}
		mkdirSync(folder, { mode: 0o700 });
	} catch {
		// Moved or made meanwhile, or unreadable; a link still there is
		// followed only where it leads aside, as every hidden link is.
	}
}
