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
 * it wrote in the folder, which the folder's own date then says,
 * and that date always counts as a write. A store's shared-memory
 * file and an empty log don't, by their own dates: a read of the
 * store in place moves them and writes no word.
 *
 * A key's first sighting is the one exception, ruled by our disk
 * desk on 12 December: what stood there before anything dated a
 * let-go is marked at its own last write, so a week's quiet counts
 * once as the week since it was let go, and the folders a machine
 * gathered before this go at its first passes, not a week on. The
 * one it could take early was held idle over a week, let go within
 * days, and held again inside the week: that conversation opens on
 * its log with its store made anew, as any whose folder went.
 *
 * A machine can hold every pass: while anything stands at
 * `engine-pass-held` beside the engine's folder, no folder is taken
 * and no pass is stamped, and removing that file alone lets the next
 * run take again. A key sighted before the hold goes on being marked
 * under it; a key never sighted is left unsighted where no pass has
 * yet stamped, so a machine held from before its first sighting has
 * that sighting, and what it dates at a last write, whole for the
 * first run after the hold. A hold laid under a pass stops it, and
 * the pass says so.
 *
 * What stays is counted and never guessed at: a folder a roster
 * holds, one whose rosters can't all be read, one written within
 * seven days, one not yet marked seven days, and one that is not a
 * plain folder of plain files, which no host makes. One more stays
 * at any age, ruled by our disk desk on 12 December: a folder that
 * may go by all of that, whose store still holds a task that never
 * ended or an input never taken up, or can't be told of
 * (engine-holding.ts). The pass says how many it left so with
 * their bytes, names the first twelve left for an input queued and
 * the first it couldn't tell of, with why, and what becomes of them
 * is for whoever reads that. These are counted among the folders a
 * pass reached: one stopped full, by its clock or by a hold says
 * nothing of the stores it never came to.
 *
 * A pass stops once it has freed its most, takes the longest quiet
 * first, and stamps what it took (pass.ts). A folder is moved aside
 * before it is removed and the rosters read once more: a host writes
 * its hold before it opens a store, so one held since it was judged
 * is put back. One that can't be put back stays aside, whole, unless
 * its host has made another in its place, which is then the
 * conversation's store. Only then, or read unheld again, is it moved
 * to the name of what is going and removed: so what a cut-off pass
 * left under the first name was never begun on and is put back by
 * the next, and what it left under the second is removed further and
 * never put back half gone.
 */

import type { Dirent } from "node:fs";
import * as fs from "node:fs/promises";
import { dirname, join } from "node:path";
import { errnoOf } from "../../internal/files/errno.ts";
import {
	lastPass,
	onePass,
	passHeldOff,
	stampPass,
	TAKEN_UP_AFTER_MS,
} from "../../internal/files/pass.ts";
import { stateDir } from "../../internal/paths.ts";
import { madeByRead } from "./engine-folders.ts";
import { type StoreHolds, storeHolds } from "./engine-holding.ts";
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

/** What it is called once its removal has begun. */
const GONE = ".gone-";

/** Where the last pass is written down, in the engine's folder. */
const STAMP = ".passed.json";

/** The name of the file that holds every pass while it stands. */
const HOLD = "engine-pass-held";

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
	/**
	 * How what a folder's store still holds is read; from the store
	 * itself unless a test says.
	 */
	readonly holds?: (folder: string) => Promise<StoreHolds>;
}

/**
 * Why a pass walked nothing: one began too lately, no engine folder
 * stands, or what stands there can't be read.
 */
export type NoEnginePass = "held-off" | "no-folder" | "unread";

/** A pass the hold's file kept from beginning, with the hold it read. */
export interface EnginePassHeld {
	readonly heldBy: EngineHold;
}

/**
 * The file that holds every pass over the folders under `engine`
 * while anything stands at its name: `engine-pass-held`, beside the
 * engine's folder, so in the package's state folder on a machine.
 */
export function enginePassHold(
	engine: string = stateDir("host-engine"),
): string {
	return join(dirname(engine), HOLD);
}

/** What holds the passes: the hold's file, or the doubt whether it stands. */
export interface EngineHold {
	/** The hold's file, whole. */
	readonly file: string;
	/** The fault that kept its name from being looked at, where one did. */
	readonly unread?: string;
}

/**
 * What holds the passes under `engine`, nothing where nothing does:
 * the hold's file where anything stands at its name, and the fault
 * where its name can't be looked at, since doubt takes nothing.
 */
export async function enginePassHeldBy(
	engine: string = stateDir("host-engine"),
): Promise<EngineHold | undefined> {
	const file = enginePassHold(engine);
	try {
		await fs.lstat(file);
		return { file };
	} catch (error) {
		// Nothing is there, or where it would lie is no folder, so
		// nothing can be.
		const errno = errnoOf(error);
		if (errno === "ENOENT" || errno === "ENOTDIR") return undefined;
		return { file, unread: errno ?? "unknown" };
	}
}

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
	/** Left: its store still holds work for its engine. */
	holding: number;
	/** The bytes those hold on the disk. */
	holdingBytes: number;
	/** Folders removed whose folder held no store, or one never written. */
	storeless: number;
	/**
	 * Of those, the first twelve left for an input still queued, each
	 * as its key and id.
	 */
	queued: string[];
	/** How many more were left for an input queued, and are not named. */
	queuedMore: number;
	/** The first whose store can't be told of, as its key and id, and why. */
	untoldWhy?: string;
	/** Left: what its store holds can't be told. */
	untold: number;
	/** The bytes those hold on the disk. */
	untoldBytes: number;
	/** Said where it stopped at the most a pass frees, more left or not. */
	full?: true;
	/** The hold laid under it, where one stopped it before it ran dry. */
	heldBy?: EngineHold;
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
 *
 * A key's first sighting, the one that makes its marks' folder while
 * no pass has yet stamped the engine's, dates each mark at the
 * folder's own last write, never ahead of the clock. It makes the
 * marks' folder whatever it marks, so the next is the second. While
 * the hold's file stands ({@link enginePassHold}) a key never
 * sighted is left so where no pass has stamped, nothing marked and
 * no marks' folder made: its first sighting is the first run after
 * the hold, whole. Where a pass has stamped no first sighting is
 * left to keep, and the key is sighted as any other.
 *
 * Answers the hold it ran under, nothing where none stood: a run
 * goes by that one reading, so a file removed since doesn't have its
 * pass stamp over a key this left unsighted.
 */
export async function sightEngineFolders(
	options: EnginePassOptions = {},
): Promise<EngineHold | undefined> {
	const engine = options.engine ?? stateDir("host-engine");
	const rosters = options.rosters ?? rosterDir();
	const now = (options.now ?? Date.now)();
	const heldOf = holdReader(options, rosters);
	// Read before any key's folder is walked: a pass that stamped here
	// judged by marks dated as they were seen, and so does this.
	const passedBefore = await stands(engineFoldersStamp(engine));
	// Under the hold a key never sighted is left unsighted, so its one
	// first sighting is whole for the first run after the hold. Once
	// a pass has stamped there is none to keep.
	const hold = await enginePassHeldBy(engine);
	const keptWhole = hold !== undefined && !passedBefore;
	for (const key of await foldersIn(engine)) {
		const keyFolder = join(engine, key);
		const listed = await listedIn(keyFolder);
		// One that won't list now says nothing of what stands in it:
		// its marks stay as they are.
		if (listed === undefined) continue;
		const ids = listed.filter(isSessionId);
		const sighted = await marksStand(keyFolder);
		if ((ids.length === 0 || keptWhole) && !sighted) continue;
		const first = (await madeMarks(keyFolder)) && !passedBefore;
		for (const id of ids) {
			const held = await heldOf(id, key);
			if (held === "held") await unmark(keyFolder, id);
			if (held !== "unheld") continue;
			const seen = first ? await lastWrite(join(keyFolder, id), now) : now;
			await mark(keyFolder, id, now, seen);
		}
		// A link laid at the marks' name is only listed here: the
		// unmarking refuses it.
		for (const name of await namesIn(join(keyFolder, MARKS)))
			if (!ids.includes(name)) await unmark(keyFolder, name);
	}
	return hold;
}

/** Whether anything stands at `path`; one that can't be read stands. */
async function stands(path: string): Promise<boolean> {
	try {
		await fs.lstat(path);
		return true;
	} catch (error) {
		return errnoOf(error) !== "ENOENT";
	}
}

/** Whether a key's marks' folder stands as a true folder, no link. */
async function marksStand(keyFolder: string): Promise<boolean> {
	try {
		return (await fs.lstat(join(keyFolder, MARKS))).isDirectory();
	} catch {
		return false;
	}
}

/**
 * Make a key's marks' folder, and say whether this made it: so only
 * one sighting of a key is ever its first.
 */
async function madeMarks(keyFolder: string): Promise<boolean> {
	try {
		await fs.mkdir(join(keyFolder, MARKS), { mode: 0o700 });
		return true;
	} catch {
		// It stands already, or can't be made: no first sighting.
		return false;
	}
}

/** When a folder was last written in, no later than `now`; `now` where that can't be read. */
async function lastWrite(folder: string, now: number): Promise<number> {
	const weight = await plainWeight(folder);
	return typeof weight === "object" ? Math.min(weight.newest, now) : now;
}

/**
 * Remove the folders that may go, the longest quiet first, until the
 * most a pass frees is met, unless a pass began within `everyMs`.
 *
 * Answers what it took and left, or why it did not walk. It never
 * rejects. While the hold's file stands it takes nothing and stamps
 * nothing, whatever its caller judged of the moment, and answers the
 * hold it read. One laid under a pass stops it before the next key
 * it walks and before the next folder it takes, and the pass says
 * the hold that stopped it. It marks nothing: a folder
 * {@link sightEngineFolders} has not marked stays.
 */
export function takeEngineFolders(
	options: EnginePassOptions = {},
): Promise<EnginePass | NoEnginePass | EnginePassHeld> {
	const engine = options.engine ?? stateDir("host-engine");
	return onePass(engine, async () => {
		try {
			// Read before anything is stamped: a held run is no pass.
			const heldBy = await enginePassHeldBy(engine);
			if (heldBy !== undefined) return { heldBy };
			return await passed(engine, options);
		} catch {
			// An engine folder that can't be read is left for the next
			// pass: nobody waits on this one.
			return "unread";
		}
	});
}

/** How a pass reads a conversation's hold: as it is given, else from the rosters. */
function holdReader(
	options: EnginePassOptions,
	rosters: string,
): (id: string, hostKey: string) => Promise<HeldStatus> {
	return (
		options.held ??
		((id, hostKey) => heldSessionStatus(id, { dir: rosters, hostKey }))
	);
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
): Promise<EnginePass | NoEnginePass> {
	const now = options.now ?? Date.now;
	const rosters = options.rosters ?? rosterDir();
	const heldOf = holdReader(options, rosters);
	const most = options.mostBytes ?? PASS_MOST_BYTES;
	const until = options.until ?? Number.POSITIVE_INFINITY;
	const stamp = engineFoldersStamp(engine);
	const began = now();
	const every = options.everyMs ?? TAKEN_UP_AFTER_MS;
	if (passHeldOff(await lastPass(stamp), began, every)) return "held-off";
	// No engine folder means no host ever kept a conversation here:
	// this makes none, and stamps nothing. A link or a file at its
	// name is no folder of a host's.
	try {
		if (!(await fs.lstat(engine)).isDirectory()) return "no-folder";
	} catch (error) {
		return errnoOf(error) === "ENOENT" ? "no-folder" : "unread";
	}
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
		holding: 0,
		holdingBytes: 0,
		storeless: 0,
		queued: [],
		queuedMore: 0,
		untold: 0,
		untoldBytes: 0,
	};
	const before = began - KEPT_MS;
	const ready: Ready[] = [];
	for (const key of await foldersIn(engine)) {
		// Laid while this pass judges: what a cut-off pass left in the
		// keys still to walk stays, and nothing judged so far goes.
		took.heldBy = await enginePassHeldBy(engine);
		if (took.heldBy !== undefined) break;
		const keyFolder = join(engine, key);
		await settleAside(keyFolder, took);
		for (const id of (await foldersIn(keyFolder)).filter(isSessionId)) {
			const held = await heldOf(id, key);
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
	const holdsOf = options.holds ?? ((folder: string) => storeHolds(folder));
	for (const one of ready) {
		if (took.bytes >= most || Date.now() > until) break;
		// Laid while this pass takes: nothing more goes under it.
		took.heldBy ??= await enginePassHeldBy(engine);
		if (took.heldBy !== undefined) break;
		// Read before the folder is moved aside, at its own name: a
		// store that still holds work, or can't be told of, stays.
		const holds = await holdsOf(join(one.keyFolder, one.id)).catch(
			(): StoreHolds => ({ kind: "untold", why: "its reader failed" }),
		);
		if (leftForItsStore(one, holds, took)) continue;
		const end = await takeOne(one, heldOf);
		if (end === "left") continue;
		took[end] += 1;
		if (end !== "taken") continue;
		took.bytes += one.bytes;
		if (holds.kind === "nothing" && holds.storeless) took.storeless += 1;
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

/** How many folders left for an input queued a pass names. */
const QUEUED_NAMED = 12;

/**
 * Whether `one` is left for what its store `holds`, counted in
 * `took` with its bytes: a task that has not ended or an input not
 * settled, or a store that can't be told of. The first twelve left
 * for an input are named and the rest counted, and the first that
 * can't be told of is named with why, so the stamp these are
 * written to stays one the next pass can read. No age takes such a
 * folder; what a pass left so is for whoever reads its line.
 */
function leftForItsStore(
	one: Ready,
	holds: StoreHolds,
	took: EnginePass,
): boolean {
	if (holds.kind === "nothing") return false;
	const name = `${one.key}/${one.id}`;
	if (holds.kind === "untold") {
		took.untold += 1;
		took.untoldBytes += one.bytes;
		took.untoldWhy ??= `${name}: ${holds.why}`;
		return true;
	}
	took.holding += 1;
	took.holdingBytes += one.bytes;
	if (holds.queued === 0) return true;
	if (took.queued.length < QUEUED_NAMED) took.queued.push(name);
	else took.queuedMore += 1;
	return true;
}

/**
 * Move one folder aside, read the rosters once more, and remove it.
 * One a roster holds by then, or whose rosters can't then all be
 * read, is put back where it was and counted as that. Where it can't
 * be put back it stays aside, whole, for the next pass, unless a
 * host has by then made another folder in its place: the one moved
 * aside is then no longer the conversation's store, and goes.
 */
async function takeOne(
	{ keyFolder, key, id }: Ready,
	heldOf: (id: string, hostKey: string) => Promise<HeldStatus>,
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
	const held = await heldOf(id, key);
	if (held !== "unheld") {
		if (await putBack(aside, folder)) return held;
		if (!(await isFolder(folder))) return "left";
	}
	// Named as going before the first of it goes, so one cut off
	// part-way is never taken for a store to put back.
	const gone = join(keyFolder, `${GONE}${id}`);
	try {
		await fs.rename(aside, gone);
	} catch {
		return "left";
	}
	// One that won't go whole is left for the next pass to go on with.
	if (!(await removeFlat(gone))) return "left";
	await unmark(keyFolder, id);
	return "taken";
}

/** Whether a true folder stands at `path`, no link. */
async function isFolder(path: string): Promise<boolean> {
	try {
		return (await fs.lstat(path)).isDirectory();
	} catch {
		return false;
	}
}

/**
 * Remove a folder of plain files, name by name and then itself, and
 * say whether it went. Nothing is walked, so nothing is followed: a
 * name that is a folder refuses to go as a file, and the folder then
 * stands with what is left in it.
 */
async function removeFlat(folder: string): Promise<boolean> {
	try {
		// Read as a true folder just before it is listed: a link laid
		// at its name since it was judged leads nowhere from here.
		if (!(await fs.lstat(folder)).isDirectory()) return false;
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
 * Settle what a cut-off pass left in a key's folder. One moved aside
 * and not begun on is put back where its place stands empty, to be
 * judged again as any other; removed, counted as taken, where a host
 * has since made another folder there; and left where neither. One
 * whose removal had begun is removed further, counted as taken.
 */
async function settleAside(keyFolder: string, took: EnginePass): Promise<void> {
	for (const name of await foldersIn(keyFolder)) {
		const begun = name.startsWith(GONE);
		if (!begun && !name.startsWith(GOING)) continue;
		const id = name.slice((begun ? GONE : GOING).length);
		if (!isSessionId(id)) continue;
		const aside = join(keyFolder, name);
		const place = join(keyFolder, id);
		if (!begun && (await putBack(aside, place))) continue;
		if (!begun && !(await isFolder(place))) continue;
		const weight = await plainWeight(aside);
		if (typeof weight !== "object" || !(await removeFlat(aside))) continue;
		took.taken += 1;
		took.bytes += weight.bytes;
	}
}

/** The names of the folders in `dir`, links left out; none where it won't list. */
async function foldersIn(dir: string): Promise<string[]> {
	// No such folder, or one that won't list: nothing here to mark or
	// take, and the count's own line says what went unread.
	return (await listedIn(dir)) ?? [];
}

/** The names of the folders in `dir`, links left out; nothing where it won't list. */
async function listedIn(dir: string): Promise<string[] | undefined> {
	let entries: Dirent[];
	try {
		entries = await fs.readdir(dir, { withFileTypes: true });
	} catch {
		return undefined;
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
 * When `folder` was last written in, and the bytes it holds on the
 * disk by its blocks and its entries'. Odd where it is no folder or
 * holds anything but plain files, undefined where it is gone.
 *
 * Written in is the latest of the folder's own date and each
 * file's, but for the files whose date a read of the store moves
 * ({@link madeByRead}), as the count reads it too.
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
			bytes += entry.blocks * 512;
			if (madeByRead(name, entry.size)) continue;
			newest = Math.max(newest, entry.mtimeMs);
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
		if (!(await marksStand(keyFolder))) return Number.NaN;
		const mark = await fs.lstat(join(keyFolder, MARKS, id));
		return mark.isFile() ? mark.mtimeMs : Number.NaN;
	} catch {
		return Number.NaN;
	}
}

/**
 * Mark a folder as seen unheld since `seen`, unless a mark stands
 * whose date is not ahead of the clock at `now`.
 */
async function mark(
	keyFolder: string,
	id: string,
	now: number,
	seen: number,
): Promise<void> {
	const since = await markedSince(keyFolder, id);
	if (since <= now + AHEAD_MS) return;
	const at = join(keyFolder, MARKS, id);
	try {
		await fs.mkdir(join(keyFolder, MARKS), { mode: 0o700 }).catch(() => {
			// It stands already, or can't be made, which the write says.
		});
		// Written only into a folder of this one's own making, never
		// through a link laid at its name.
		if (!(await marksStand(keyFolder))) return;
		// A plain file of this pass's own making: what stands at its
		// name and is no file is left, and the folder stays unmarked.
		if (Number.isNaN(since))
			await fs.writeFile(at, "", { mode: 0o600, flag: "wx" });
		const when = new Date(seen);
		await fs.utimes(at, when, when);
	} catch {
		// Unmarked, it stays: the next sighting tries again.
	}
}

/** Take away a folder's mark, where one stands. */
async function unmark(keyFolder: string, id: string): Promise<void> {
	// Never through a link laid at the marks' name.
	if (!(await marksStand(keyFolder))) return;
	await fs.rm(join(keyFolder, MARKS, id), { force: true }).catch(() => {
		// A mark that won't go only keeps an older date, and a held
		// folder stays whatever its mark says.
	});
}
