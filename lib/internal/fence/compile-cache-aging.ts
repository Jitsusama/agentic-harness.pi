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
 */

import { randomUUID } from "node:crypto";
import type { Dir } from "node:fs";
import * as fs from "node:fs/promises";
import { join } from "node:path";
import type { PassBudget } from "../files/pass.ts";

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
	/** Said where it stopped at the most a pass takes, with more to go. */
	readonly full?: true;
}

/** When a pass runs and what it takes; the defaults are the product's. */
export interface CompiledAging {
	readonly now?: number;
	readonly idleMs?: number;
	readonly everyMs?: number;
	/** The most one pass takes before it stops. */
	readonly most?: PassBudget;
}

/** The pass under way on each folder in this process. */
const underWay = new Map<string, Promise<AgedCompiled>>();

/**
 * Remove the entries under `folder` neither read nor written within
 * `idleMs` of `now`, and the folders under it left empty and
 * unchanged for as long, unless a pass began within `everyMs`, or
 * within {@link RETRY_CUT_SHORT_MS} and never said it ended. Links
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
	const running = underWay.get(folder);
	if (running) return running;
	const pass = aged(folder, how).finally(() => underWay.delete(folder));
	underWay.set(folder, pass);
	return pass;
}

async function aged(folder: string, how: CompiledAging): Promise<AgedCompiled> {
	const now = how.now ?? Date.now();
	const stamp = join(folder, STAMP);
	const took = { removed: 0, folders: 0 };
	const last = await lastPass(stamp);
	const every = how.everyMs ?? AGE_EVERY_MS;
	// A pass that never said it ended was cut short by its pi ending,
	// and short-lived ones begin as many as any: it holds off an hour.
	const holds =
		last?.ended === undefined ? Math.min(every, RETRY_CUT_SHORT_MS) : every;
	// A stamp from the future is a clock that was set back.
	if (last !== undefined && last.began <= now && now - last.began < holds)
		return { walked: false, ...took };
	// No folder means no cache lies in pi's state: this makes none.
	const listing = await opened(folder);
	if (listing === undefined) return { walked: false, ...took };
	// Stamped before the walk, so a pi starting after this one finds a
	// pass begun. A stamp that can't be put holds nothing off and the
	// pass walks all the same: a disk with no room is when it is most
	// owed.
	await stamped(stamp, { began: now }).catch(() => undefined);
	await ageIn(listing, folder, now - (how.idleMs ?? IDLE_IN_STATE_MS), took);
	// Without it the stamp of its start stands, as a pass cut short.
	await stamped(stamp, { began: now, ended: Date.now(), ...took }).catch(
		() => undefined,
	);
	return { walked: true, ...took };
}

/** When the last pass began and ended, as far as the stamp says. */
async function lastPass(
	stamp: string,
): Promise<{ began: number; ended?: number } | undefined> {
	try {
		// A stamp is a file of the pass's own: a link laid at its name
		// would have whatever it points at read, and hold passes off by
		// what it says.
		if (!(await fs.lstat(stamp)).isFile()) return undefined;
		const read: unknown = JSON.parse(await fs.readFile(stamp, "utf-8"));
		if (typeof read !== "object" || read === null || !("began" in read))
			return undefined;
		if (typeof read.began !== "number") return undefined;
		const ended = "ended" in read ? read.ended : undefined;
		return {
			began: read.began,
			...(typeof ended === "number" ? { ended } : {}),
		};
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
		await fs.rm(fresh, { force: true }).catch(() => undefined);
		throw err;
	}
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

/** Remove what `listing` of `folder` gives that was last used before `before`. */
async function ageIn(
	listing: Dir,
	folder: string,
	before: number,
	took: { removed: number; folders: number },
): Promise<void> {
	try {
		for await (const { name } of listing) {
			await agedOne(join(folder, name), before, took);
		}
	} catch {
		// The listing failed part-way: what it had not given waits for
		// the next pass, and what was taken stays counted.
	}
}

/** Remove `path` if it was last used before `before`, entering a folder. */
async function agedOne(
	path: string,
	before: number,
	took: { removed: number; folders: number },
): Promise<void> {
	try {
		const seen = await fs.lstat(path);
		if (!seen.isDirectory()) {
			if (Math.max(seen.mtimeMs, seen.atimeMs) >= before) return;
			await fs.rm(path, { force: true });
			took.removed += 1;
			return;
		}
		const within = await opened(path);
		if (within !== undefined) await ageIn(within, path, before, took);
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
