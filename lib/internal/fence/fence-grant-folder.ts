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

import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
	chmodSync,
	closeSync,
	constants,
	fstatSync,
	lstatSync,
	mkdirSync,
	openSync,
	renameSync,
	type Stats,
} from "node:fs";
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
	let parent: Stats | undefined;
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
	giveBackOwnerAll(offload);
	let stat: Stats | undefined;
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
 * Linux's O_PATH, which node's constants leave out: a descriptor naming
 * a file without reading it, so a folder with no read for its owner can
 * still be opened.
 */
const LINUX_O_PATH = 0o10000000;

/** How long a Mac's chmod may take to set one folder's mode. */
const MAC_CHMOD_MS = 5000;

/**
 * Give a folder of this account's at `path` back the owner's read, write
 * and search where a command took them, never throwing: where it can't
 * be, what is read or moved after it says what stands. A fenced command
 * may swap the folder for a link at any moment, and a mode set by path
 * would follow it to any file of the account's (council 000084, A), so
 * the mode is set on the folder itself: on Linux through a descriptor
 * opened without following a link, and on a Mac with `chmod -h`, whose
 * call sets a link's own mode rather than its target's. Node's lchmod
 * opens what it sets for writing, which a Mac refuses for a folder
 * (council 000097, A). A Mac's path is still read twice, so a hard link
 * to a file of the account's swapped in between takes the mode (council
 * 000127, B, a fix-after with the fence's risks).
 */
export function giveBackOwnerAll(path: string): void {
	try {
		if (process.platform === "darwin") {
			const stat = lstatSync(path);
			if (!stat.isDirectory() || !ownedHere(stat.uid)) return;
			if ((stat.mode & OWNER_ALL) === OWNER_ALL) return;
			const mode = ((stat.mode & 0o7777) | OWNER_ALL).toString(8);
			execFileSync("/bin/chmod", ["-h", mode, path], {
				stdio: "ignore",
				timeout: MAC_CHMOD_MS,
			});
			return;
		}
		const fd = openSync(
			path,
			LINUX_O_PATH | constants.O_NOFOLLOW | constants.O_DIRECTORY,
		);
		try {
			const stat = fstatSync(fd);
			if (!stat.isDirectory() || !ownedHere(stat.uid)) return;
			if ((stat.mode & OWNER_ALL) === OWNER_ALL) return;
			// The descriptor's own entry names the folder it opened, never a
			// link put in its place since.
			chmodSync(`/proc/self/fd/${fd}`, (stat.mode & 0o7777) | OWNER_ALL);
		} finally {
			closeSync(fd);
		}
	} catch {
		// A link, nothing there, or no way to open it: its mode stays, and
		// the move or read after it answers.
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
