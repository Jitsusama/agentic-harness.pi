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
 * does a version's folder nothing was put in for a week once it is
 * empty. A week rather than the runtime folder's day, since on disk
 * a read may not move an entry's time, and one swept while still in
 * use costs a compile and a write. It walks at most once a day, as a
 * stamp in the folder says, and in steps that each wait on the disk:
 * a session's start runs it and waits for none of it, where a walk
 * of this many entries on a host's thread would hold every
 * conversation it serves.
 */

import { randomUUID } from "node:crypto";
import type { Dir } from "node:fs";
import * as fs from "node:fs/promises";
import { join } from "node:path";

/** How long an entry may lie unread and unwritten in pi's state. */
export const IDLE_IN_STATE_MS = 7 * 24 * 60 * 60 * 1000;

/** How long after one pass a session's start leaves the folder alone. */
export const AGE_EVERY_MS = 24 * 60 * 60 * 1000;

/** How long a pass that began and never said it ended holds the next off. */
export const RETRY_CUT_SHORT_MS = 60 * 60 * 1000;

/** The file that says when the folder was last walked, and what went. */
const STAMP = ".aged.json";

/** What a pass did: whether it walked, and what it removed. */
export interface AgedCompiled {
	readonly walked: boolean;
	/** Entries removed. */
	readonly removed: number;
	/** Folders removed, each empty and unchanged past the bound. */
	readonly folders: number;
}

/** When a pass runs and what it takes; the defaults are the product's. */
export interface CompiledAging {
	readonly now?: number;
	readonly idleMs?: number;
	readonly everyMs?: number;
}

/**
 * Remove the entries under `folder` neither read nor written within
 * `idleMs` of `now`, and the folders under it left empty that
 * nothing was put in for as long, unless a pass began within
 * `everyMs`. Links go by their own times and are never followed.
 * Never rejects: what can't be read or removed is left for the next
 * pass.
 */
export async function ageCompiledInState(
	folder: string,
	how: CompiledAging = {},
): Promise<AgedCompiled> {
	const now = how.now ?? Date.now();
	const stamp = join(folder, STAMP);
	const took = { removed: 0, folders: 0 };
	try {
		const last = await lastBegan(stamp);
		if (
			last !== undefined &&
			last <= now &&
			now - last < (how.everyMs ?? AGE_EVERY_MS)
		)
			return { walked: false, ...took };
		// Stamped before the walk, so a session starting beside this one
		// finds a pass begun. No folder means no cache lies in pi's
		// state, and the write says so by failing: this makes none.
		await stamped(stamp, { began: now });
	} catch {
		return { walked: false, ...took };
	}
	await ageUnder(folder, now - (how.idleMs ?? IDLE_IN_STATE_MS), took);
	try {
		await stamped(stamp, { began: now, ended: Date.now(), ...took });
	} catch {
		// The stamp of its start stands, which holds the next pass off.
	}
	return { walked: true, ...took };
}

/** When the last pass began, if the stamp says. */
async function lastBegan(stamp: string): Promise<number | undefined> {
	try {
		const read: unknown = JSON.parse(await fs.readFile(stamp, "utf-8"));
		if (typeof read !== "object" || read === null || !("began" in read))
			return undefined;
		return typeof read.began === "number" ? read.began : undefined;
	} catch {
		// No stamp, or one cut short: no pass is known, so one runs.
		return undefined;
	}
}

/**
 * Put the stamp in place of whatever stands at its name: written
 * under a name nothing else has and moved over, since a write at a
 * fixed name follows a link laid there.
 */
async function stamped(stamp: string, said: object): Promise<void> {
	const fresh = `${stamp}.${randomUUID()}.part`;
	try {
		await fs.writeFile(fresh, JSON.stringify(said), {
			mode: 0o600,
			flag: "wx",
		});
		await fs.rename(fresh, stamp);
	} catch (err) {
		await fs.rm(fresh, { force: true });
		throw err;
	}
}

/** Remove what under `folder` was last used before `before`. */
async function ageUnder(
	folder: string,
	before: number,
	took: { removed: number; folders: number },
): Promise<void> {
	let listing: Dir;
	try {
		// Read as it goes, never as one list: a version's folder has
		// held four hundred thousand names.
		listing = await fs.opendir(folder);
	} catch {
		// Gone or unreadable: nothing here to take.
		return;
	}
	for await (const { name } of listing) {
		const path = join(folder, name);
		try {
			const seen = await fs.lstat(path);
			if (seen.isDirectory()) {
				await ageUnder(path, before, took);
				// Nothing put in or taken out for that long before this
				// pass, and nothing left in it now: a version no pi runs.
				if (seen.mtimeMs < before && (await removedEmpty(path)))
					took.folders += 1;
			} else if (Math.max(seen.mtimeMs, seen.atimeMs) < before) {
				await fs.rm(path, { force: true });
				took.removed += 1;
			}
		} catch {
			// Removed by another pass meanwhile, or unreadable: left for
			// the next.
		}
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
