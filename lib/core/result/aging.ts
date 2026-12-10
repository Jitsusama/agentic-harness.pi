/**
 * Stored payloads nothing has stored or asked about in a long
 * while, taken off the disk.
 *
 * A session's payloads go when its session does: a plain pi's quit
 * removes them, and a dead owner's are reaped. That leaves the
 * sessions of a process that never quits. A host keeps the folder
 * of every conversation it holds, and a plain pi left open keeps
 * the folder of every session it ran through, each up to its own
 * quota, so on 10 December one machine held 113 folders and 13 GiB
 * of which no rule could take a byte: every owner was alive.
 *
 * So age bounds what ownership can't. A payload is dated by its
 * last store or query, and one past the bound goes whoever owns
 * its folder. What that costs is a query of a handle cited over a
 * week ago, in a session still open, answering that the handle is
 * no longer available: the answer an evicted handle already gives,
 * and the tool that made the payload can be run again.
 *
 * It takes minted payloads only, never a folder or a file of
 * another shape, since a folder's ownership record is what the
 * reaping of dead sessions reads. And it walks at most once in a
 * while for the whole machine, by a stamp in the root, since every
 * session's start would otherwise list every other session's
 * folder.
 */

import type { Dirent } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { MINTED_HANDLE_SHAPE } from "./store.ts";

/** What a pass over the stored payloads needs. */
export interface ResultAging {
	/** The folder every session's payload folder stands in. */
	root: string;
	/** How long since its last store or query a payload is kept. */
	olderThanMs: number;
	/** The least time between two passes, whoever starts them. */
	everyMs: number;
	/** The clock, for a test to move. */
	now?: () => number;
}

/** What a pass took. */
export interface AgedResults {
	/** Session folders it read. */
	folders: number;
	/** Payloads it removed. */
	payloads: number;
	/** The bytes those held. */
	bytes: number;
}

/** Where the last pass is written down, in the root. */
const STAMP = ".aged.json";

const PAYLOAD = new RegExp(`^${MINTED_HANDLE_SHAPE}\\.json$`);

/**
 * Remove every session's payloads past the bound, unless a pass
 * began within `everyMs`.
 *
 * Answers what it took, or nothing where it did not walk: a recent
 * pass, or no root to walk. It never rejects, since its caller
 * awaits nothing and has nobody to tell.
 */
export async function ageStoredResults(
	opts: ResultAging,
): Promise<AgedResults | undefined> {
	try {
		return await aged(opts);
	} catch {
		// A root that can't be listed or stamped is left for the next
		// start: nothing here is owed to anybody waiting.
		return undefined;
	}
}

async function aged(opts: ResultAging): Promise<AgedResults | undefined> {
	const now = opts.now ?? Date.now;
	const stamp = path.join(opts.root, STAMP);
	const began = now();
	const last = await lastBegan(stamp);
	// A stamp from the future is a clock that was set back, and
	// waiting for the clock to pass it again could be waiting years.
	if (last !== undefined && last <= began && began - last < opts.everyMs)
		return undefined;
	// Stamped before the walk, so a second session starting beside
	// this one finds the pass begun rather than beginning its own. No
	// root means nothing was ever stored, and the write says so by
	// failing: this makes no folder.
	await fs.writeFile(stamp, JSON.stringify({ began }), { mode: 0o600 });
	const took: AgedResults = { folders: 0, payloads: 0, bytes: 0 };
	const before = began - opts.olderThanMs;
	for (const entry of await fs.readdir(opts.root, { withFileTypes: true })) {
		// A link is not a folder here, so a pass never leaves the root.
		if (!entry.isDirectory()) continue;
		took.folders += 1;
		await ageFolder(path.join(opts.root, entry.name), before, took);
	}
	await fs.writeFile(stamp, JSON.stringify({ began, ended: now(), ...took }), {
		mode: 0o600,
	});
	return took;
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

/** Remove one folder's payloads last stored or asked about before a moment. */
async function ageFolder(
	dir: string,
	before: number,
	took: AgedResults,
): Promise<void> {
	let entries: Dirent[];
	try {
		entries = await fs.readdir(dir, { withFileTypes: true });
	} catch {
		// Removed since the root was listed, by its session's quit.
		return;
	}
	for (const entry of entries) {
		if (!entry.isFile() || !PAYLOAD.test(entry.name)) continue;
		const file = path.join(dir, entry.name);
		try {
			const stat = await fs.stat(file);
			if (stat.mtimeMs >= before) continue;
			await fs.rm(file);
			took.payloads += 1;
			took.bytes += stat.size;
		} catch {
			// Gone already, or it will not delete: either way it is not
			// counted as taken, and the next pass meets it again.
		}
	}
}
