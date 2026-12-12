/**
 * The host engine's folders nothing holds any longer, taken off the
 * disk a bounded pass at a time.
 *
 * A host keeps a folder for each conversation under its key's engine
 * folder and never removed one: on 10 December one machine held 342
 * of them and 13 GiB, 321 held by no roster. A conversation whose log
 * stands opens again on an emptied store, so a folder goes once no
 * roster holds its conversation, nothing wrote in it for seven days
 * and it has been seen unheld for seven.
 *
 * Nothing writes down when a roster lets a conversation go, so that
 * is dated from outside: each sighting marks a folder the first time
 * it reads as unheld, with an empty file whose date is that moment,
 * and takes the mark away once a roster holds it again. A folder is
 * let go no later than it was first seen unheld, so one marked seven
 * days ago was let go at least that long ago. A hold that begins and
 * ends between two sightings is not seen; where it opened the store
 * it wrote in the folder, which the folder's own date then says.
 *
 * What stays is counted and never guessed at: a folder a roster
 * holds, one whose rosters can't all be read, one written within
 * seven days, one not yet marked seven days, and one that is not a
 * plain folder of plain files, which no host makes.
 *
 * A pass stops once it has freed its most, takes the longest quiet
 * first, and stamps what it took (pass.ts). A folder is moved aside
 * before it is removed and the rosters read once more: a host writes
 * its hold before it opens a store, so one held since it was judged
 * is put back. A folder a cut-off pass left moved aside is put back
 * by the next, or removed where a host has since made another in
 * its place, which is then the conversation's store.
 */

import type { Dirent } from "node:fs";
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { errnoOf } from "../../internal/files/errno.ts";
import {
	lastPass,
	onePass,
	passHeldOff,
	stampPass,
	TAKEN_UP_AFTER_MS,
} from "../../internal/files/pass.ts";
import { stateDir } from "../../internal/paths.ts";
import {
	type HeldStatus,
	heldSessionStatus,
	isSessionId,
	rosterDir,
} from "./roster.ts";

/** How long a folder is kept after its last write and after it was let go. */
const KEPT_MS = 7 * 24 * 60 * 60 * 1000;

/** The most one pass frees, in bytes on the disk. */
const PASS_MOST_BYTES = 2 * 1024 * 1024 * 1024;

/**
 * How far ahead of the clock a mark's date may be and still stand:
 * one further ahead is a clock that was set back, and is dated again.
 */
const AHEAD_MS = 60_000;

/** The folder, in a key's, holding a mark for each folder seen unheld. */
const MARKS = ".unheld";

/** What a folder is called while it is moved aside to be removed. */
const GOING = ".going-";

/** Where the last pass is written down, in the engine's folder. */
const STAMP = ".passed.json";

/** Where a sighting and a pass read, and when; this machine's and now by default. */
export interface EnginePassOptions {
	/** The folder every key's engine folder lies in. */
	readonly engine?: string;
	/** The folder every roster lies in. */
	readonly rosters?: string;
	/** The clock, for a test to move. */
	readonly now?: () => number;
	/** The most one pass frees, in bytes on the disk. */
	readonly mostBytes?: number;
	/** The least time between two passes. */
	readonly everyMs?: number;
	/** The moment, by the machine's clock, past which nothing more is taken. */
	readonly until?: number;
	/**
	 * How a conversation's hold is read under a host's key; from the
	 * rosters unless a test says, which alone can have one held
	 * between a pass's two reads.
	 */
	readonly held?: (id: string, hostKey: string) => Promise<HeldStatus>;
}

/**
 * Why a pass walked nothing: one began too lately, no engine folder
 * stands, or what stands there can't be read.
 */
export type NoEnginePass = "held-off" | "no-folder" | "unread";

/** What a pass took, and what it left with why. */
export interface EnginePass {
	/** Folders removed. */
	taken: number;
	/** The bytes those held on the disk, by their blocks. */
	bytes: number;
	/** Left: a roster holds the conversation. */
	held: number;
	/** Left: the rosters couldn't all be read. */
	unknown: number;
	/** Left: written within seven days. */
	recent: number;
	/** Left: not yet seen unheld for seven days. */
	undated: number;
	/** Left: not a plain folder of plain files. */
	odd: number;
	/** Said where it stopped at the most a pass frees, more left or not. */
	full?: true;
}

/** The stamp of the pass over the folders under `engine`. */
export function engineFoldersStamp(
	engine: string = stateDir("host-engine"),
): string {
	return join(engine, STAMP);
}

/**
 * Mark each conversation's folder no roster holds with the moment it
 * was first seen so, take the mark from one a roster holds, and from
 * one whose folder is gone. A folder whose rosters can't all be read
 * keeps what mark it has: it was not seen held. Never rejects, and
 * makes nothing where there is no engine folder.
 */
export async function sightEngineFolders(
	options: EnginePassOptions = {},
): Promise<void> {
	const engine = options.engine ?? stateDir("host-engine");
	const rosters = options.rosters ?? rosterDir();
	const now = (options.now ?? Date.now)();
	for (const key of await foldersIn(engine)) {
		const keyFolder = join(engine, key);
		const ids = (await foldersIn(keyFolder)).filter(isSessionId);
		for (const id of ids) {
			const held = await heldSessionStatus(id, { dir: rosters, hostKey: key });
			if (held === "held") await unmark(keyFolder, id);
			if (held === "unheld") await mark(keyFolder, id, now);
		}
		for (const name of await namesIn(join(keyFolder, MARKS)))
			if (!ids.includes(name)) await unmark(keyFolder, name);
	}
}

/**
 * Remove the folders that may go, the longest quiet first, until the
 * most a pass frees is met, unless a pass began within `everyMs`.
 *
 * Answers what it took and left, or nothing where it did not walk: a
 * recent pass, or no engine folder. It never rejects. It marks
 * nothing: a folder {@link sightEngineFolders} has not marked stays.
 */
export function takeEngineFolders(
	options: EnginePassOptions = {},
): Promise<EnginePass | NoEnginePass | undefined> {
	const engine = options.engine ?? stateDir("host-engine");
	return onePass(engine, async () => {
		try {
			return await passed(engine, options);
		} catch {
			// An engine folder that can't be read is left for the next
			// pass: nobody waits on this one.
			return undefined;
		}
	});
}

/** A folder that may go, when it was last written and what it holds. */
interface Ready {
	readonly keyFolder: string;
	readonly key: string;
	readonly id: string;
	readonly newest: number;
	readonly bytes: number;
}

async function passed(
	engine: string,
	options: EnginePassOptions,
): Promise<EnginePass | undefined> {
	const now = options.now ?? Date.now;
	const rosters = options.rosters ?? rosterDir();
	const most = options.mostBytes ?? PASS_MOST_BYTES;
	const until = options.until ?? Number.POSITIVE_INFINITY;
	const stamp = engineFoldersStamp(engine);
	const began = now();
	const every = options.everyMs ?? TAKEN_UP_AFTER_MS;
	if (passHeldOff(await lastPass(stamp), began, every)) return undefined;
	// No engine folder means no host ever kept a conversation here:
	// this makes none, and stamps nothing.
	if (!(await fs.lstat(engine)).isDirectory()) return undefined;
	// Stamped before the walk, so a pass starting beside this one finds
	// it begun. A stamp that can't be put holds nothing off.
	await stampPass(stamp, { began }).catch(() => undefined);
	const took: EnginePass = {
		taken: 0,
		bytes: 0,
		held: 0,
		unknown: 0,
		recent: 0,
		undated: 0,
		odd: 0,
	};
	const before = began - KEPT_MS;
	const ready: Ready[] = [];
	for (const key of await foldersIn(engine)) {
		const keyFolder = join(engine, key);
		await settleAside(keyFolder, took);
		for (const id of (await foldersIn(keyFolder)).filter(isSessionId)) {
			const held = await heldSessionStatus(id, { dir: rosters, hostKey: key });
			if (held !== "unheld") {
				took[held] += 1;
				continue;
			}
			const weight = await plainWeight(join(keyFolder, id));
			// Gone since the listing: nothing to count.
			if (weight === undefined) continue;
			if (weight === "odd") took.odd += 1;
			else if (weight.newest >= before) took.recent += 1;
			else if (!((await markedSince(keyFolder, id)) < before))
				took.undated += 1;
			else ready.push({ keyFolder, key, id, ...weight });
		}
	}
	ready.sort((a, b) => a.newest - b.newest || a.id.localeCompare(b.id));
	for (const one of ready) {
		if (took.bytes >= most || Date.now() > until) break;
		const end = await takeOne(one, rosters);
		if (end === "left") continue;
		took[end] += 1;
		if (end === "taken") took.bytes += one.bytes;
	}
	// Full where it met the most, whether or not more was left, as
	// every bounded pass says it.
	if (took.bytes >= most) took.full = true;
	try {
		await stampPass(stamp, { began, ended: now(), ...took });
	} catch {
		// The stamp of its start stands and holds the next pass off;
		// only what this one took goes unsaid there.
	}
	return took;
}

/**
 * Move one folder aside, read the rosters once more, and remove it.
 * One a roster holds by then, or whose rosters can't then all be
 * read, is put back where it was and counted as that; where a host
 * has by then made another in its place, the one moved aside is no
 * longer the conversation's store, and goes.
 */
async function takeOne(
	{ keyFolder, key, id }: Ready,
	rosters: string,
): Promise<"taken" | "held" | "unknown" | "left"> {
	const folder = join(keyFolder, id);
	const aside = join(keyFolder, `${GOING}${id}`);
	try {
		await fs.rename(folder, aside);
	} catch {
		// Gone already, or one moved aside before still stands there:
		// the next pass settles it.
		return "left";
	}
	const held = await heldSessionStatus(id, { dir: rosters, hostKey: key });
	if (held !== "unheld" && (await putBack(aside, folder))) return held;
	// One that won't go whole is left aside, for the next pass to put
	// back and judge again.
	if (!(await removeFlat(aside))) return "left";
	await unmark(keyFolder, id);
	return "taken";
}

/**
 * Remove a folder of plain files, name by name and then itself, and
 * say whether it went. Nothing is walked, so nothing is followed: a
 * name that is a folder refuses to go as a file, and the folder then
 * stands with what is left in it.
 */
async function removeFlat(folder: string): Promise<boolean> {
	try {
		for (const name of await fs.readdir(folder))
			await fs.unlink(join(folder, name));
		await fs.rmdir(folder);
		return true;
	} catch {
		return false;
	}
}

/** Whether the folder moved aside is back where it was. */
async function putBack(aside: string, folder: string): Promise<boolean> {
	try {
		// Onto nothing, or onto a folder a host made and has not yet
		// written in; one with a store in it refuses the move.
		await fs.rename(aside, folder);
		return true;
	} catch {
		return false;
	}
}

/**
 * Settle what a cut-off pass left moved aside in a key's folder: put
 * back where its place stands empty, to be judged again as any other,
 * and removed, counted as taken, where a host has since made another.
 */
async function settleAside(keyFolder: string, took: EnginePass): Promise<void> {
	for (const name of await foldersIn(keyFolder)) {
		if (!name.startsWith(GOING)) continue;
		const id = name.slice(GOING.length);
		if (!isSessionId(id)) continue;
		const aside = join(keyFolder, name);
		if (await putBack(aside, join(keyFolder, id))) continue;
		const weight = await plainWeight(aside);
		if (typeof weight !== "object" || !(await removeFlat(aside))) continue;
		took.taken += 1;
		took.bytes += weight.bytes;
	}
}

/** The names of the folders in `dir`, links left out; none where it won't list. */
async function foldersIn(dir: string): Promise<string[]> {
	let entries: Dirent[];
	try {
		entries = await fs.readdir(dir, { withFileTypes: true });
	} catch {
		// No such folder, or one that won't list: nothing here to mark
		// or take, and the count's own line says what went unread.
		return [];
	}
	return entries.filter((entry) => entry.isDirectory()).map((e) => e.name);
}

/** Every name in `dir`; none where it won't list. */
async function namesIn(dir: string): Promise<string[]> {
	try {
		return await fs.readdir(dir);
	} catch {
		return [];
	}
}

/**
 * When `folder` was last written in, by its own date and each
 * entry's, and the bytes it holds on the disk by its blocks and
 * theirs. Odd where it is no folder or holds anything but plain
 * files, undefined where it is gone.
 */
async function plainWeight(
	folder: string,
): Promise<{ newest: number; bytes: number } | "odd" | undefined> {
	try {
		const own = await fs.lstat(folder);
		if (!own.isDirectory()) return "odd";
		let newest = own.mtimeMs;
		let bytes = own.blocks * 512;
		for (const name of await fs.readdir(folder)) {
			const entry = await fs.lstat(join(folder, name));
			if (!entry.isFile()) return "odd";
			newest = Math.max(newest, entry.mtimeMs);
			bytes += entry.blocks * 512;
		}
		return { newest, bytes };
	} catch (error) {
		// Changed under the read: left for a pass that reads it whole.
		return errnoOf(error) === "ENOENT" ? undefined : "odd";
	}
}

/**
 * The moment a folder was first seen unheld, by its mark's date; not
 * a number where no plain file marks it.
 */
async function markedSince(keyFolder: string, id: string): Promise<number> {
	try {
		// The marks' folder is one this made: a link laid at its name
		// would have another folder's files read as marks.
		if (!(await fs.lstat(join(keyFolder, MARKS))).isDirectory())
			return Number.NaN;
		const mark = await fs.lstat(join(keyFolder, MARKS, id));
		return mark.isFile() ? mark.mtimeMs : Number.NaN;
	} catch {
		return Number.NaN;
	}
}

/**
 * Mark a folder as first seen unheld at `now`, unless a mark stands
 * whose date is not ahead of the clock.
 */
async function mark(keyFolder: string, id: string, now: number): Promise<void> {
	const since = await markedSince(keyFolder, id);
	if (since <= now + AHEAD_MS) return;
	const at = join(keyFolder, MARKS, id);
	try {
		await fs.mkdir(join(keyFolder, MARKS), { mode: 0o700 }).catch(() => {
			// It stands already, or can't be made, which the write says.
		});
		// Written only into a folder of this one's own making, never
		// through a link laid at its name.
		if (!(await fs.lstat(join(keyFolder, MARKS))).isDirectory()) return;
		// A plain file of this pass's own making: what stands at its
		// name and is no file is left, and the folder stays unmarked.
		if (Number.isNaN(since))
			await fs.writeFile(at, "", { mode: 0o600, flag: "wx" });
		const when = new Date(now);
		await fs.utimes(at, when, when);
	} catch {
		// Unmarked, it stays: the next sighting tries again.
	}
}

/** Take away a folder's mark, where one stands. */
async function unmark(keyFolder: string, id: string): Promise<void> {
	await fs.rm(join(keyFolder, MARKS, id), { force: true }).catch(() => {
		// A mark that won't go only keeps an older date, and a held
		// folder stays whatever its mark says.
	});
}
