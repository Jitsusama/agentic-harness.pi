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

import { randomUUID } from "node:crypto";
import type { Dirent } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { PassBudget } from "../../internal/files/pass.ts";
import { MINTED_HANDLE_SHAPE } from "./store.ts";

/** What a pass over the stored payloads needs. */
export interface ResultAging {
	/** The folder every session's payload folder stands in. */
	root: string;
	/** How long since its last store or query a payload is kept. */
	olderThanMs: number;
	/** The least time between two passes, whoever starts them. */
	everyMs: number;
	/** The most one pass takes before it stops; the product's unless said. */
	most?: PassBudget;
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
	/** Said where it stopped at the most a pass takes, with more to go. */
	full?: true;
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
		// A root that can't be listed is left for the next start:
		// nothing here is owed to anybody waiting.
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
	// Stamped before the walk, so a session starting after this one
	// finds the pass begun rather than beginning its own. A stamp that
	// can't be put holds nothing off, and the pass walks all the same:
	// a disk with no room is when it is most owed, and then every
	// start walks until one can say it did. No root means nothing was
	// ever stored, and the listing says so by failing: this makes no
	// folder.
	await stamped(stamp, { began }).catch(() => undefined);
	const took: AgedResults = { folders: 0, payloads: 0, bytes: 0 };
	const before = began - opts.olderThanMs;
	for (const entry of await fs.readdir(opts.root, { withFileTypes: true })) {
		// A link is not a folder here, so a pass never leaves the root.
		if (!entry.isDirectory()) continue;
		took.folders += 1;
		await ageFolder(path.join(opts.root, entry.name), before, took);
	}
	try {
		await stamped(stamp, { began, ended: now(), ...took });
	} catch {
		// The stamp of its start stands, which is what holds the next
		// pass off; only what this one took goes unsaid.
	}
	return took;
}

/**
 * Put the stamp in place of whatever stands at its name.
 *
 * Written under a name nothing else has and moved over, never
 * written at the stamp's own name: a write there follows a link,
 * and one laid at a name this fixed would have the pass overwrite
 * whatever it points at.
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
		// Still a folder of its own: one swapped for a link since the
		// root was listed would have this read another folder. It
		// narrows that and does not close it, since each name below is
		// read through this path again; what is taken there is still
		// only a regular file with a minted payload's name.
		if (!(await fs.lstat(dir)).isDirectory()) return;
		entries = await fs.readdir(dir, { withFileTypes: true });
	} catch {
		// Removed since the root was listed, by its session's quit.
		return;
	}
	for (const entry of entries) {
		if (!entry.isFile() || !PAYLOAD.test(entry.name)) continue;
		const file = path.join(dir, entry.name);
		try {
			// Read as it is, not as what it may point at: a name swapped
			// for a link since the listing is not this pass's to take.
			const stat = await fs.lstat(file);
			if (!stat.isFile() || stat.mtimeMs >= before) continue;
			await fs.rm(file);
			took.payloads += 1;
			took.bytes += stat.size;
		} catch {
			// Gone already, or it will not delete: either way it is not
			// counted as taken, and the next pass meets it again.
		}
	}
}
