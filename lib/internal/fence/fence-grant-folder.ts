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
 * unreadable, the fence hides nix-offload's whole folder instead, since
 * it could otherwise hide nothing there and hand the next command the
 * builder key and grants (council 000066, A). A folder of this account's
 * that a command took its own write or search from is given them back
 * first, and a link that still stands where the grants go refuses the
 * command: hiding the folder inside hides nothing of where nix-offload,
 * outside, would write its next grant through it (council 000106, A).
 * A link or file of this account's at nix-offload's own folder is set
 * aside too, since every grant would be written through it (council
 * 000054, B), and refuses only where it can't be: refusing at once let
 * one fenced command stop every fenced command after it (council
 * 000151, B). nix-offload's home module makes its folder again.
 */

import { randomBytes } from "node:crypto";
import { chmodSync, lstatSync, mkdirSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";

/** The grant folder, from the home folder, as the hidden list names it. */
export const GRANT_FOLDER = ".local/state/nix-offload/granted";

/** nix-offload's folder, from the home folder, in the hidden list's form. */
export const OFFLOAD_FOLDER = ".local/state/nix-offload/";

/**
 * How the grant folder stands once settled: `settled`, as this account's
 * own real folder or with no nix-offload folder to hold one; `hide`,
 * unproved, so the fence hides `OFFLOAD_FOLDER` whole; or `planted`,
 * something not a folder still standing where nix-offload writes grants.
 */
export type GrantFolder = "settled" | "hide" | "planted";

/** The owner's read, write and search, which nix-offload's folders have. */
const OWNER_ALL = 0o700;

/**
 * Set aside a link of this account's at `home`'s grant folder and make
 * the folder where it is missing and nix-offload's folder stands, first
 * giving that folder back the owner's write and search where it is this
 * account's. A link or file of this account's at nix-offload's own
 * folder is set aside the same way. Another account's is left, since
 * only its owner may move it, so it refuses rather than hides. It never
 * throws, so an unreadable folder hides rather than refuses every
 * command after. `move` is `renameSync` unless a test stands in a move
 * that fails.
 */
export function settleGrantFolder(
	home: string,
	now: () => number = Date.now,
	move: (from: string, to: string) => void = renameSync,
): GrantFolder {
	const folder = join(home, GRANT_FOLDER);
	const offload = dirname(folder);
	let parent: ReturnType<typeof lstatSync>;
	try {
		parent = lstatSync(offload, { throwIfNoEntry: false });
	} catch {
		// Unreadable above it: nothing here is proved, so the caller hides
		// nix-offload's whole folder.
		return "hide";
	}
	if (parent === undefined) return "settled";
	// A link or file at nix-offload's own folder leads every grant written
	// outside through it, which hiding the folder inside never stops, so
	// it is set aside, or refuses where it can't be (council 000054, B).
	if (!parent.isDirectory()) {
		if (!ownedHere(parent.uid)) return "planted";
		// The folder holding it is this account's too, and a fenced command
		// could take its write away to keep the link from moving (council
		// 000026, A), so it is given back first.
		giveBackOwnerAll(dirname(offload));
		try {
			move(offload, setAside(offload, now));
			return "settled";
		} catch {
			// Kept from moving, or moved meanwhile: whatever stands there now
			// says which, and a folder made meanwhile is unproved.
			return standing(offload, "settled");
		}
	}
	// Its mode may stay: what stands at the grant folder, read below,
	// still says whether a link leads grants away (council 000054, A).
	giveBackOwnerAll(offload, parent);
	let stat: ReturnType<typeof lstatSync>;
	try {
		stat = lstatSync(folder, { throwIfNoEntry: false });
	} catch {
		// Unreadable, or moved meanwhile: nothing here is proved, so the
		// caller hides nix-offload's whole folder.
		return "hide";
	}
	if (stat?.isDirectory()) return ownedHere(stat.uid) ? "settled" : "hide";
	try {
		if (stat) {
			if (!ownedHere(stat.uid)) return "planted";
			move(folder, setAside(folder, now));
		}
		mkdirSync(folder, { mode: OWNER_ALL });
		return "settled";
	} catch {
		// Kept from moving, or made meanwhile: whatever stands there now
		// says which.
		return standing(folder);
	}
}

/**
 * Give a folder of this account's at `path` back the owner's read, write
 * and search where a command took them, never throwing: where it can't
 * be, what is read or moved after it says what stands.
 */
function giveBackOwnerAll(
	path: string,
	seen?: ReturnType<typeof lstatSync>,
): void {
	try {
		const stat = seen ?? lstatSync(path);
		if (!stat.isDirectory() || !ownedHere(stat.uid)) return;
		if ((stat.mode & OWNER_ALL) === OWNER_ALL) return;
		chmodSync(path, (stat.mode & 0o7777) | OWNER_ALL);
	} catch {
		// Its mode stays, and the move or read after it answers.
	}
}

/** A name nobody can guess beside `path`, to set what stands there aside under. */
function setAside(path: string, now: () => number): string {
	return `${path}.set-aside-${now()}-${randomBytes(4).toString("hex")}`;
}

/**
 * What a failed settling leaves at `folder`: a link or file still there
 * is planted, a folder hides, and nothing at all is `gone`.
 */
function standing(folder: string, gone: GrantFolder = "hide"): GrantFolder {
	try {
		const left = lstatSync(folder, { throwIfNoEntry: false });
		if (left === undefined) return gone;
		return left.isDirectory() ? "hide" : "planted";
	} catch {
		// Unreadable now: nothing is proved standing, so it hides whole.
		return "hide";
	}
}

/**
 * Settle `home`'s grant folder, and say what the fence hides beyond its
 * list for it, nix-offload's whole folder where it couldn't be settled,
 * or why nothing runs while a link stands where the grants go.
 */
export function offloadHidden(
	home: string,
): { alsoHidden?: readonly string[] } | { refused: string } {
	switch (settleGrantFolder(home)) {
		case "settled":
			return {};
		case "hide":
			return { alsoHidden: [OFFLOAD_FOLDER] };
		case "planted":
			return {
				refused: `something not a folder stands at ~/${GRANT_FOLDER}, or at ~/${OFFLOAD_FOLDER} holding it, and can't be set aside, so nix-offload's next grant would be written through it; nothing fenced runs until it is removed`,
			};
	}
}

/** Whether a file of `uid`'s is this account's own, as any is where uids aren't. */
function ownedHere(uid: number): boolean {
	return process.getuid === undefined || uid === process.getuid();
}
