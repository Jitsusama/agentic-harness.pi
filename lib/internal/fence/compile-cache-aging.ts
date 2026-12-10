/**
 * Sweeping node's compile cache where it lies in pi's state. node
 * keeps an entry for each module it compiles and never removes one,
 * and every install of the harness lies at a path of its own, so each
 * adds a set. Where the cache lies in the runtime folder a host's
 * start sweeps it (compile-cache-sweep.ts); where a pi has no runtime
 * folder it can use, the cache lies on disk in pi's state and nothing
 * swept that copy: on 10 December one machine's held 4 GiB in 19
 * versions' folders, one of 410,593 entries.
 *
 * So an entry there neither read nor written for a week goes, and so
 * does a version's folder left empty and unchanged for a week. A
 * week rather than the runtime folder's day, since on disk a read
 * may not move an entry's time: where it moves none, an entry in use
 * goes a week after it was written, which costs the next pi to load
 * it a compile and a write, once a week. It walks at most once a day, as a
 * stamp in the folder says, and in steps that each wait on the disk:
 * a session's start runs it and waits for none of it, where a walk
 * of this many entries on a host's thread would hold every
 * conversation it serves.
 *
 * A pass takes a bounded amount and then stops (files/pass.ts),
 * since the first one on a machine never swept would otherwise take
 * hundreds of thousands of entries at once, under whoever is working
 * there. One that stopped full, or never said it ended, is taken up
 * an hour on.
 */

import type { Dir } from "node:fs";
import * as fs from "node:fs/promises";
import { join } from "node:path";
import {
	lastPass,
	onePass,
	PASS_MOST,
	type PassBudget,
	passFull,
	passHeldOff,
	stampPass,
} from "../files/pass.ts";

/** How long an entry may lie unread and unwritten in pi's state. */
export const IDLE_IN_STATE_MS = 7 * 24 * 60 * 60 * 1000;

/** How long after one pass a session's start leaves the folder alone. */
export const AGE_EVERY_MS = 24 * 60 * 60 * 1000;

/** The file that says when the folder was last walked, and what went. */
const STAMP = ".aged.json";

/** The stamp of the pass over the compiled code kept in `folder`. */
export function agedCompiledStamp(folder: string): string {
	return join(folder, STAMP);
}

/** What a pass did: whether it walked, and what it removed. */
export interface AgedCompiled {
	readonly walked: boolean;
	/** Entries removed. */
	readonly removed: number;
	/** Folders removed, each empty and unchanged past the bound. */
	readonly folders: number;
	/** Said where it stopped at the most a pass takes, more left or not. */
	readonly full?: true;
}

/** What a pass has taken so far. */
interface Taken {
	removed: number;
	folders: number;
	bytes: number;
}

/** When a pass runs and what it takes; the defaults are the product's. */
export interface CompiledAging {
	readonly now?: number;
	readonly idleMs?: number;
	readonly everyMs?: number;
	/** The most one pass takes before it stops. */
	readonly most?: PassBudget;
}

/**
 * Remove the entries under `folder` neither read nor written within
 * `idleMs` of `now`, and the folders under it left empty and
 * unchanged for as long, unless a pass began within `everyMs`, or
 * within an hour and stopped full or never said it ended. It stops
 * once it has taken `most`. Links
 * go by their own times and are never followed. Never rejects: what
 * can't be read or removed is left for the next pass.
 *
 * Starts that come together in one process are answered by the one
 * pass: a host starts every conversation it holds at once, each
 * before any has stamped the folder.
 */
export function ageCompiledInState(
	folder: string,
	how: CompiledAging = {},
): Promise<AgedCompiled> {
	return onePass(folder, () => aged(folder, how));
}

async function aged(folder: string, how: CompiledAging): Promise<AgedCompiled> {
	const now = how.now ?? Date.now();
	const stamp = agedCompiledStamp(folder);
	const none = { walked: false, removed: 0, folders: 0 };
	// A pass that never said it ended was cut short by its pi ending,
	// and short-lived ones begin as many as any: it holds off an hour,
	// as one that stopped full does.
	const last = await lastPass(stamp);
	if (passHeldOff(last, now, how.everyMs ?? AGE_EVERY_MS)) return none;
	// No folder means no cache lies in pi's state: this makes none.
	const listing = await opened(folder);
	if (listing === undefined) return none;
	const took: Taken = { removed: 0, folders: 0, bytes: 0 };
	const walk: Walk = {
		before: now - (how.idleMs ?? IDLE_IN_STATE_MS),
		most: how.most ?? PASS_MOST,
		took,
	};
	// Stamped before the walk, so a pi starting after this one finds a
	// pass begun. A stamp that can't be put holds nothing off and the
	// pass walks all the same: a disk with no room is when it is most
	// owed.
	await stampPass(stamp, { began: now }).catch(() => undefined);
	await ageIn(listing, folder, walk);
	const full = reached(walk) ? { full: true as const } : {};
	// Without it the stamp of its start stands, as a pass cut short.
	await stampPass(stamp, {
		began: now,
		ended: Date.now(),
		...took,
		...full,
	}).catch(() => undefined);
	return {
		walked: true,
		removed: took.removed,
		folders: took.folders,
		...full,
	};
}

/** What a walk takes, and what it has taken. */
interface Walk {
	/** Entries last used before this moment go. */
	readonly before: number;
	readonly most: PassBudget;
	readonly took: Taken;
}

/** Whether a walk has taken the most its pass may. */
function reached({ took, most }: Walk): boolean {
	return passFull(
		{ entries: took.removed + took.folders, bytes: took.bytes },
		most,
	);
}

/** `folder` opened to be read as it goes, or none where it can't be. */
async function opened(folder: string): Promise<Dir | undefined> {
	try {
		// Never as one list: a version's folder has held four hundred
		// thousand names.
		return await fs.opendir(folder);
	} catch {
		// Gone or unreadable: nothing here to take.
		return undefined;
	}
}

/** Remove what `listing` of `folder` gives that the walk takes, until it is full. */
async function ageIn(listing: Dir, folder: string, walk: Walk): Promise<void> {
	try {
		for await (const { name } of listing) {
			// Leaving the loop closes the listing.
			if (reached(walk)) break;
			await agedOne(join(folder, name), walk);
		}
	} catch {
		// The listing failed part-way: what it had not given waits for
		// the next pass, and what was taken stays counted.
	}
}

/** Remove `path` if the walk takes it, entering a folder. */
async function agedOne(path: string, walk: Walk): Promise<void> {
	const { before, took } = walk;
	try {
		const seen = await fs.lstat(path);
		if (!seen.isDirectory()) {
			if (Math.max(seen.mtimeMs, seen.atimeMs) >= before) return;
			await fs.rm(path, { force: true });
			took.removed += 1;
			took.bytes += seen.size;
			return;
		}
		const within = await opened(path);
		if (within !== undefined) await ageIn(within, path, walk);
		// A folder the walk stopped in was not read to its end.
		if (reached(walk)) return;
		// Read again once walked: a folder this pass took an entry from
		// changed just now, and a pi may still run from that version and
		// write there as it ends, so it waits a week from here.
		if ((await fs.lstat(path)).mtimeMs >= before) return;
		if (await removedEmpty(path)) took.folders += 1;
	} catch {
		// Removed by another pass meanwhile, or unreadable: left for
		// the next.
	}
}

/** Remove `folder` if nothing is in it, saying whether it went. */
async function removedEmpty(folder: string): Promise<boolean> {
	try {
		await fs.rmdir(folder);
		return true;
	} catch {
		// Something is in it, or it went already.
		return false;
	}
}
