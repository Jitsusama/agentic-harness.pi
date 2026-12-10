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
 *
 * A pass takes a bounded amount and then stops (pass.ts): the first
 * one on a machine that was never aged would otherwise take every
 * old payload at once, under whoever is working there. One that
 * stopped full, or was cut short by its session ending, is taken up
 * an hour on.
 */

import type { Dirent } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import {
	lastPass,
	onePass,
	PASS_MOST,
	type PassBudget,
	passFull,
	passHeldOff,
	stampPass,
} from "../../internal/files/pass.ts";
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
	/** Said where it stopped at the most a pass takes, more left or not. */
	full?: true;
}

/** Where the last pass is written down, in the root. */
const STAMP = ".aged.json";

/** The stamp of the pass over the results stored under `root`. */
export function agedResultsStamp(root: string): string {
	return path.join(root, STAMP);
}

const PAYLOAD = new RegExp(`^${MINTED_HANDLE_SHAPE}\\.json$`);

/**
 * Remove every session's payloads past the bound, unless a pass
 * began within `everyMs`.
 *
 * Answers what it took, or nothing where it did not walk: a recent
 * pass, or no root to walk. It never rejects, since its caller
 * awaits nothing and has nobody to tell.
 */
export function ageStoredResults(
	opts: ResultAging,
): Promise<AgedResults | undefined> {
	// Starts that come together in one process are answered by the
	// one pass: a host starts every conversation it holds at once,
	// each before any has stamped the root, and each would otherwise
	// take a pass's worth of its own.
	return onePass(opts.root, async () => {
		try {
			return await aged(opts);
		} catch {
			// A root that can't be listed is left for the next start:
			// nothing here is owed to anybody waiting.
			return undefined;
		}
	});
}

async function aged(opts: ResultAging): Promise<AgedResults | undefined> {
	const now = opts.now ?? Date.now;
	const stamp = agedResultsStamp(opts.root);
	const began = now();
	if (passHeldOff(await lastPass(stamp), began, opts.everyMs)) return undefined;
	// Stamped before the walk, so a session starting after this one
	// finds the pass begun rather than beginning its own. A stamp that
	// can't be put holds nothing off, and the pass walks all the same:
	// a disk with no room is when it is most owed, and then every
	// start walks until one can say it did. No root means nothing was
	// ever stored, and the listing says so by failing: this makes no
	// folder.
	await stampPass(stamp, { began }).catch(() => undefined);
	const took: AgedResults = { folders: 0, payloads: 0, bytes: 0 };
	const most = opts.most ?? PASS_MOST;
	const before = began - opts.olderThanMs;
	for (const entry of await fs.readdir(opts.root, { withFileTypes: true })) {
		if (reached(took, most)) break;
		// A link is not a folder here, so a pass never leaves the root.
		if (!entry.isDirectory()) continue;
		took.folders += 1;
		await ageFolder(path.join(opts.root, entry.name), before, took, most);
	}
	// Full where it stopped at the most, whether or not more was left:
	// telling the two apart would mean reading on, and an hour's wait
	// for a pass that then finds nothing costs one listing.
	if (reached(took, most)) took.full = true;
	try {
		await stampPass(stamp, { began, ended: now(), ...took });
	} catch {
		// The stamp of its start stands, which is what holds the next
		// pass off; only what this one took goes unsaid.
	}
	return took;
}

/** Whether a pass has taken the most it may. */
function reached(took: AgedResults, most: PassBudget): boolean {
	return passFull({ entries: took.payloads, bytes: took.bytes }, most);
}

/** Remove one folder's payloads last stored or asked about before a moment. */
async function ageFolder(
	dir: string,
	before: number,
	took: AgedResults,
	most: PassBudget,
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
		if (reached(took, most)) return;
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
