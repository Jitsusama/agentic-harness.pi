/**
 * Trees standing where the broker cuts them that nothing can use.
 *
 * A tree is found again by its folder's name, so one the broker's
 * record forgot is handed over the next time somebody asks for it, as
 * long as git will read it. One git won't run in can be neither handed
 * over, released nor cut again, and no checkout's survey lists it: on
 * 20 November a council killed by a host restart left a snapshot cut
 * from a clone outside ~/src, whose settings the fence doesn't guard,
 * and every snapshot of that commit then failed on git's "already
 * exists".
 *
 * Such a tree is set aside whole rather than removed, since git can't
 * be asked whether it holds uncommitted work: moving it frees its name
 * and keeps every file it held.
 */

import { randomBytes } from "node:crypto";
import {
	existsSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	renameSync,
	rmSync,
	statSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { resolvedPath } from "./in-use.ts";
import { readPlain, readPlainSaying } from "./plain-file.ts";
import { goneGitDir } from "./sweep-orphan.ts";

/** A tree nothing can use, and why git can't read it. */
export interface StrandedTree {
	path: string;
	why: string;
}

/** A tree that looks stranded but stays, and why. */
export interface KeptTree {
	path: string;
	why: string;
}

/** What is known when asking which trees are stranded. */
export interface StrandedAsk {
	/** The folder the broker cuts its trees in. */
	dir: string;
	/**
	 * Every path something live holds, a running session's record, a
	 * claim or a checkout's git, with its links resolved. None of these
	 * is stranded, whatever git says of it: each has an owner who takes
	 * it down. A record whose sessions have all ended is no such hold.
	 */
	kept: ReadonlySet<string>;
	/** Why git won't run in the tree at a path, or nothing when it will. */
	refusal: (path: string) => string | undefined;
}

/** What the sweep names a tree it has moved aside to remove. */
const GOING = ".going-";

/**
 * How long after its `.git` file is written a tree is left alone. A cut
 * writes that file first and its record last, after checking out every
 * file, and a World checkout takes minutes; ten covers the slowest seen.
 */
export const CUT_GRACE_MS = 10 * 60 * 1000;

/**
 * How long git's `locked` file is taken as a cut still running. A cut
 * killed outright leaves it behind, and one read as running for ever
 * would keep its tree for ever; an hour is six times the slowest cut.
 */
export const LOCK_STALE_MS = 60 * 60 * 1000;

/**
 * Why git won't run in a tree the fence's guard refused, in words of
 * ours: the guard's own name a path a fenced command can choose.
 */
export const GUARD_WORDS =
	"the fence's guard won't run git there, as it can't trust what git would run in that folder";

/**
 * The trees in the folder the broker cuts them in that nothing live
 * holds and git won't read: one whose git folder is gone, or one git is
 * refused in. A folder with no `.git` file is no worktree, so whatever
 * put it there judges it.
 */
export function strandedTrees(ask: StrandedAsk): StrandedTree[] {
	let names: string[];
	try {
		names = readdirSync(ask.dir);
	} catch {
		// No folder yet means no tree was ever cut, so none is stranded.
		return [];
	}
	const stranded: StrandedTree[] = [];
	for (const name of names.sort()) {
		if (name.includes(GOING)) continue;
		const path = join(ask.dir, name);
		if (!isFolder(path) || ask.kept.has(resolvedPath(path))) continue;
		if (!looksCut(path)) continue;
		const why = strandedWhy(path, ask.refusal);
		if (why !== undefined) stranded.push({ path, why: plainWords(why) });
	}
	return stranded;
}

/**
 * Why git can't read the worktree at `path`, or nothing when it can:
 * its git folder is gone, or `refusal` says why git won't run there.
 */
export function strandedWhy(
	path: string,
	refusal: (path: string) => string | undefined,
): string | undefined {
	// The path a `.git` file names is anybody's to write, so it isn't
	// repeated: the file is there to read.
	return goneGitDir(path) === undefined
		? refusal(path)
		: "the git folder its .git file names is gone";
}

/** What tells a stranded tree is still being made or used. */
export interface StrandedSigns {
	/**
	 * Which of `paths`, each a real path, a process works in or holds a
	 * file open in. Nothing when the machine can't say, and then every
	 * tree is kept.
	 */
	busyAmong?(
		paths: readonly string[],
	): Promise<ReadonlySet<string> | undefined>;
	/** Now, in milliseconds since the epoch. */
	now?: number;
}

/** Stranded trees split into those reclaim may set aside and those kept. */
export interface StrandedSplit {
	free: StrandedTree[];
	kept: KeptTree[];
}

/**
 * Split stranded trees into those nothing is making or using, which
 * may be set aside, and those kept for now, each saying why: one git
 * marks locked, as it does while a cut runs; one locked for a reason
 * other than a cut's English one, which nothing here takes away; one cut within
 * {@link CUT_GRACE_MS}, whose record may not be written yet; and one
 * a process works in, or every one when the machine can't say.
 */
export async function splitStranded(
	trees: readonly StrandedTree[],
	signs: StrandedSigns,
): Promise<StrandedSplit> {
	const now = signs.now ?? Date.now();
	const kept: KeptTree[] = [];
	const quiet: StrandedTree[] = [];
	for (const tree of trees) {
		const why = makingWhy(tree.path, now);
		if (why === undefined) quiet.push(tree);
		else kept.push({ path: tree.path, why });
	}
	if (quiet.length === 0) return { free: [], kept };
	const busy = await signs.busyAmong?.(
		quiet.map((tree) => resolvedPath(tree.path)),
	);
	if (busy === undefined) {
		return {
			free: [],
			kept: [
				...kept,
				...quiet.map((tree) => ({ path: tree.path, why: CANT_SAY })),
			],
		};
	}
	return {
		free: quiet.filter((tree) => !busy.has(resolvedPath(tree.path))),
		kept: [
			...kept,
			...quiet
				.filter((tree) => busy.has(resolvedPath(tree.path)))
				.map((tree) => ({ path: tree.path, why: WORKED_IN })),
		],
	};
}

/** Why a stranded tree a process works in stays. */
export const WORKED_IN =
	"git won't read it, but something works in it, so it stays for now";

/** Why a stranded tree stays where the machine can't say what works in it. */
export const CANT_SAY =
	"git won't read it, but this machine can't say whether something works in it, so it stays";

/**
 * Why a stranded tree locked for a reason other than a cut's English
 * one stays, a lock a cut killed before git was told English included: a re-cut
 * never forgets such a lock, so setting the tree aside would leave its
 * name uncuttable. The lock is read where the tree's own `.git` points,
 * which whatever ran in it could have written, so this says what git's
 * files hold rather than who put it there. A lock in the entry of the
 * checkout reclaim runs from never gets here: git there lists the tree,
 * and reclaim leaves every tree it lists to git. A lock kept only in
 * another clone's entry, where the tree's `.git` doesn't point, can't be
 * seen from here, so that tree is set aside whole, and the clone's next
 * cut of its name fails with git's word that it is missing but locked.
 */
export const HAND_LOCKED =
	"git won't read it, but git's entry for it is locked for a reason other than the English one a cut gives, as `git worktree lock` leaves, or a cut killed before git here was told English, or a sandboxed command in it writes, so it stays until `git worktree unlock`, run from the clone that cut it and never inside it or in a folder its `.git` names, which a sandboxed command could have written, takes that lock away; a lock that is neither a plain file nor a link to one, such as a fifo or a folder, which git never writes, may hold `git worktree unlock` and `git worktree list` waiting or fail them, so delete it from that clone's entry by hand without reading it; where that clone doesn't know it, another checkout of the repository may have cut it, or a sandboxed command written the lock, so unlock it from a checkout of yours whose `git worktree list` names it, never one found through its `.git`, or move it aside by hand";

/**
 * Why a tree may still be being cut, or must stay where it is, or
 * nothing: git marks a worktree locked while `worktree add` fills it,
 * a cut writes its record only once it ends, and a lock no cut put
 * there is never taken away here.
 */
function makingWhy(path: string, now: number): string | undefined {
	const unseen = lockUnseen(path);
	if (unseen !== undefined) {
		return `git won't read it, and git's entry for it, where its .git points, couldn't be looked at (${unseen}), so whether it is locked can't be told and it stays; once that folder can be read, \`work tidy\` judges it again, or move it aside by hand`;
	}
	if (handLocked(path)) return HAND_LOCKED;
	if (cutRunning(path, now)) {
		return "git won't read it, but git marks it locked, as it does while a cut runs, so it stays; said again past an hour, something still running in it may be writing the lock";
	}
	try {
		if (now - statSync(join(path, ".git")).mtimeMs < CUT_GRACE_MS) {
			return "git won't read it, but it was cut in the last ten minutes and its cut may not have ended, so it stays";
		}
	} catch {
		// Its `.git` went since it was listed, which nothing explains as
		// well as somebody at work in it, so it isn't taken as free.
		return "its .git went while it was asked about, so it stays";
	}
	return undefined;
}

/**
 * Whether git marks the worktree at `path` locked within the last
 * {@link LOCK_STALE_MS}, as `worktree add` does while it fills one.
 */
export function cutRunning(path: string, now = Date.now()): boolean {
	const gitDir = namedGitDir(path);
	return (
		gitDir !== undefined && lockedSince(gitDir, now) && !lockedByHand(gitDir)
	);
}

/**
 * Whether the git entry the worktree at `path` names is locked for a
 * reason other than a cut's English one, as `git worktree lock` leaves
 * or a cut killed before git was told English, which nothing
 * here takes away, however old the lock.
 */
export function handLocked(path: string): boolean {
	const gitDir = namedGitDir(path);
	return gitDir !== undefined && lockedByHand(gitDir);
}

/**
 * The error that kept the lock in the git entry the worktree at `path`
 * names from being looked at, a folder it may not search or a loop of
 * links, or from being read, as too many open files or a failing disk
 * leave it, or nothing when it could be. Such a tree counts as locked,
 * so it is kept, but is told apart from one locked by hand, since a lock
 * that wouldn't read may be a cut's still running, and one that can't
 * be seen may not be there for `git worktree unlock` to take away.
 */
export function lockUnseen(path: string): string | undefined {
	const gitDir = namedGitDir(path);
	return gitDir === undefined ? undefined : entryLockUnseen(gitDir);
}

/**
 * The error that kept the lock of any of git's entries for a worktree at
 * `path`, in the repository whose common folder is `commonDir`, from
 * being looked at or read, or nothing: {@link lockUnseen} through the
 * clone's entries, which still name the tree once its `.git` points
 * elsewhere.
 */
export function lockUnseenIn(
	commonDir: string,
	path: string,
): string | undefined {
	for (const entry of entriesNaming(commonDir, path)) {
		const unseen = entryLockUnseen(entry);
		if (unseen !== undefined) return unseen;
	}
	return undefined;
}

/**
 * The error that kept git's entry `entry`'s lock from being looked at or
 * read, or nothing when none stands there, or one was read, or what
 * stands there is no plain file, which is read as a hand lock.
 */
function entryLockUnseen(entry: string): string | undefined {
	const lock = join(entry, "locked");
	try {
		lstatSync(lock);
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code === "ENOENT" || code === "ENOTDIR") return undefined;
		return code ?? "an error with no code";
	}
	const reading = readPlainSaying(lock);
	return reading.kind === "unread" ? reading.code : undefined;
}

/**
 * Part a tree set aside from git's entry for it, keeping its `.git` file
 * as `.git-was` to read. A cut again at its name takes the entry's name
 * back, and a git run in the old folder would then read and write the
 * new tree's index and HEAD.
 */
function unlink(aside: string): void {
	// A `.git-was` the tree already holds is its own, which a rename
	// onto it would quietly replace, so the `.git` takes a free name.
	// The tries are few and each name wide, so a tree whose names were
	// filled in advance, as a command in the sandbox may fill them, is
	// refused rather than searched for good on pi's one thread.
	let was = join(aside, ".git-was");
	for (let tried = 0; existsLink(was); tried++) {
		if (tried === PART_TRIES) {
			throw new Error(`no free name was left in ${aside} to keep its .git as`);
		}
		was = join(aside, `.git-was-${randomBytes(4).toString("hex")}`);
	}
	try {
		renameSync(join(aside, ".git"), was);
	} catch (error) {
		// No `.git` left to part it from: nothing names an entry. Any
		// other refusal leaves it naming one, which the caller must hear.
		if (codeOf(error) !== "ENOENT") throw error;
	}
}

/** How many names past `.git-was` a parting tries before it is refused. */
const PART_TRIES = 16;

/** The code a failed file call left, where it left one. */
function codeOf(error: unknown): string | undefined {
	return error instanceof Error &&
		"code" in error &&
		typeof error.code === "string"
		? error.code
		: undefined;
}

/** What a thrown thing says, as words. */
function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/**
 * A tree moved aside whose `.git` couldn't be parted from git's entry
 * and that couldn't go back either: it stands at `aside`, every file in
 * it, still naming the entry, so a caller says where rather than gone.
 * Its reasons are kept apart from where it is, so a caller shortening
 * them never shortens the path.
 */
export class StuckAside extends Error {
	/** Where the tree stands now. */
	readonly aside: string;
	/** Why it is neither parted nor back, without where it is. */
	readonly reasons: string;

	constructor(aside: string, reasons: string) {
		super(`It is at ${aside}, every file in it, ${reasons}`);
		this.name = "StuckAside";
		this.aside = aside;
		this.reasons = reasons;
	}
}

/** Whether anything at all stands at `path`, a dangling link included. */
function existsLink(path: string): boolean {
	try {
		lstatSync(path);
		return true;
	} catch {
		// Nothing there to stat.
		return false;
	}
}

/**
 * Forget git's entry, in the repository whose common folder is
 * `commonDir`, for a worktree at `path` whose folder is gone or empty, as
 * `worktree prune` would but for that one entry alone, so the other
 * entries in that repository stay as they are. One git marks locked
 * stays while its lock is younger than {@link LOCK_STALE_MS}, as a
 * cut may still be running; an older one is a lock a killed cut left,
 * which reclaim sets aside on the same terms. A lock giving a reason
 * other than git's own while it cuts was put there by hand, with
 * `worktree lock`, and is git's to keep. Answers whether one went.
 * Every entry naming the path goes, as `git worktree prune` would take
 * them: a second is one git left when a folder was cut again after its
 * tree was moved by hand, or one a process outside the fence wrote, and
 * names only a folder that is gone.
 */
export function forgetGoneEntry(
	commonDir: string,
	path: string,
	now = Date.now(),
): boolean {
	// An empty folder is as gone to git, and is what the cut makes first
	// where each tree is a subvolume of its own.
	if (holdsSomething(path)) return false;
	// Every entry naming the path is for it, and one locked keeps them all,
	// since forgetting the rest would cut over a tree somebody locked.
	const entries = entriesNaming(commonDir, path);
	if (entries.length === 0) return false;
	if (entries.some((entry) => lockedSince(entry, now) || lockedByHand(entry))) {
		return false;
	}
	try {
		for (const entry of entries)
			rmSync(entry, { recursive: true, force: true });
		return true;
	} catch {
		// One going as it is forgotten: git's to finish.
		return false;
	}
}

/**
 * Whether the repository whose common folder is `commonDir` holds an
 * entry for a worktree at `path` locked for a reason other than a
 * cut's English one. This is git's own view of the lock, which still
 * stands where the tree's `.git` names some other folder, as it does
 * once the clone has moved, and where {@link handLocked} so sees none.
 */
export function handLockedIn(commonDir: string, path: string): boolean {
	// Any of them, so an unlocked entry naming the same path, which git
	// leaves when a folder is cut again after a move by hand, hides no lock.
	return entriesNaming(commonDir, path).some(lockedByHand);
}

/**
 * Whether the repository whose common folder is `commonDir` holds an
 * entry for a worktree at `path` that git marks locked within the last
 * {@link LOCK_STALE_MS}, as `worktree add` does while it fills one: the
 * clone's view of {@link cutRunning}, which still holds once the tree's
 * `.git` names some other folder.
 */
export function cutRunningIn(
	commonDir: string,
	path: string,
	now = Date.now(),
): boolean {
	return entriesNaming(commonDir, path).some(
		(entry) => lockedSince(entry, now) && !lockedByHand(entry),
	);
}

/**
 * Whether the repository whose common folder is `commonDir` holds any
 * entry for a worktree at `path`, so that its `git worktree list` names
 * the tree and reclaim from that checkout leaves it be.
 */
export function namedIn(commonDir: string, path: string): boolean {
	return namingCount(commonDir, path) > 0;
}

/**
 * How many of git's entries, in the repository whose common folder is
 * `commonDir`, name a worktree at `path`. More than one is git's leaving
 * when a folder was cut again after its tree was moved by hand, or a
 * process outside the fence writing one, so only one is the tree's own.
 */
export function namingCount(commonDir: string, path: string): number {
	return entriesNaming(commonDir, path).length;
}

/**
 * The first of git's entries, in the repository whose common folder is
 * `commonDir`, whose lock is something other than a plain file, or
 * nothing. Git reads each entry's lock with a read that waits, every one
 * in `worktree list` and the one naming the path in `worktree add`, so a
 * fifo there holds either until its time runs out, and whatever ran in a
 * tree can write one in that tree's own entry. Given `path`, only the
 * entries naming it are looked at, as `worktree add` reads only those.
 */
export function oddLockIn(
	commonDir: string,
	path?: string,
): string | undefined {
	return (
		path === undefined ? everyEntry(commonDir) : entriesNaming(commonDir, path)
	).find((entry) => {
		try {
			return !lstatSync(join(entry, "locked")).isFile();
		} catch {
			// No lock, or one git couldn't read either, which fails git
			// rather than holding it.
			return false;
		}
	});
}

/**
 * What to say of git's entry `entry`, whose lock {@link oddLockIn} found
 * isn't a plain file, so that nothing runs git over it.
 */
export function oddLockWords(entry: string): string {
	return `git's entry at ${entry} is locked by something other than a plain file, which git never writes and a sandboxed command may have, and git would wait on reading it, so git isn't asked; delete that entry's locked by hand, without reading it, and ask again`;
}

/** Every folder among git's entries in the repository at `commonDir`. */
function everyEntry(commonDir: string): string[] {
	const entries = join(commonDir, "worktrees");
	try {
		return readdirSync(entries, { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => join(entries, entry.name));
	} catch {
		// No worktrees folder: git has no entries to read.
		return [];
	}
}

/**
 * The git folder of a main checkout, whose `.git` is a folder, or
 * nothing for one whose `.git` is a file or a link, which another could
 * have written. A clone that is itself a linked worktree is left out:
 * the broker cuts from main checkouts, and a `.git` file is no surer
 * than the tree's own.
 */
export function checkoutGitFolder(checkout: string): string | undefined {
	const dotGit = join(checkout, ".git");
	try {
		return lstatSync(dotGit).isDirectory() ? dotGit : undefined;
	} catch {
		// No checkout there to read.
		return undefined;
	}
}

/**
 * Git's entries, in the repository whose common folder is `commonDir`,
 * whose way back names a worktree at `path`.
 */
function entriesNaming(commonDir: string, path: string): string[] {
	const entries = join(commonDir, "worktrees");
	// git writes the real path, which only the folder's parent still has.
	const wanted = new Set([
		resolve(path, ".git"),
		join(resolvedPath(dirname(path)), basename(path), ".git"),
	]);
	let names: string[];
	try {
		names = readdirSync(entries);
	} catch {
		// No worktrees folder: git has no entry for it.
		return [];
	}
	const naming: string[] = [];
	for (const name of names) {
		const entry = join(entries, name);
		try {
			if (!lstatSync(entry).isDirectory()) continue;
			const named = readPlain(join(entry, "gitdir"))?.trim();
			if (named !== undefined && wanted.has(resolve(entry, named))) {
				naming.push(entry);
			}
		} catch {
			// An entry git can't have written, or one going as it is read.
		}
	}
	return naming;
}

/**
 * Whether git's entry `entry` is locked for a reason of somebody's own
 * rather than the word `worktree add` writes while it fills a tree. Git
 * writes its lock as a plain file, so a lock that is a link or a fifo,
 * or anything else standing there, is no cut's either, and is never read as one still running,
 * which would only ask again in a minute for as long as it stands.
 */
function lockedByHand(entry: string): boolean {
	const lock = join(entry, "locked");
	// Asked in this order, a cut's lock written between the two reads is
	// read as the cut's, and one gone between them keeps the tree.
	if (!standsAt(lock)) return false;
	// An empty lock is `git worktree lock`'s with no reason given. A read
	// between git's open of its own lock and its write of `initializing`
	// reads empty too, and says the hand lock's words for that moment,
	// keeping the tree either way, which is the side to err on.
	const reason = readPlain(lock);
	return reason === undefined || reason.trim() !== "initializing";
}

/**
 * Whether anything at all stands at `path`, a link included. Only an
 * answer that nothing is there says no: one that can't be looked at, a
 * folder it won't search or a loop of links, may hold a lock, and a lock
 * read as none would set aside a tree somebody locked.
 */
function standsAt(path: string): boolean {
	try {
		lstatSync(path);
		return true;
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		return code !== "ENOENT" && code !== "ENOTDIR";
	}
}

/** Whether anything stands at `path` other than an empty folder. */
function holdsSomething(path: string): boolean {
	try {
		return !lstatSync(path).isDirectory() || readdirSync(path).length > 0;
	} catch {
		// Nothing there at all.
		return false;
	}
}

/** Whether git's entry `entry` holds a lock younger than an hour. */
function lockedSince(entry: string, now: number): boolean {
	try {
		return now - statSync(join(entry, "locked")).mtimeMs < LOCK_STALE_MS;
	} catch {
		// No lock on it.
		return false;
	}
}

/** The git folder a worktree's `.git` file names, or nothing. */
function namedGitDir(path: string): string | undefined {
	const said = /^gitdir: (.+)$/m.exec(readPlain(join(path, ".git")) ?? "")?.[1];
	return said === undefined ? undefined : resolve(path, said.trim());
}

/** What became of one stranded tree. */
export type SetAsideTree =
	| { kind: "set-aside"; path: string; aside: string }
	/** Moved to `aside`, but neither parted from git's entry nor back. */
	| { kind: "stuck"; path: string; aside: string; why: string }
	| { kind: "kept"; path: string; why: string }
	| { kind: "gone"; path: string }
	| { kind: "refused"; path: string; why: string };

/** The broker's records, as far as setting a tree aside needs them. */
export interface StrandedRecords {
	/** Every tree a record names. */
	recall(): readonly { path: string }[];
	/**
	 * Run `take` on a recorded tree only while every session its record
	 * names has ended, judged under the record's lock, and forget the
	 * record once it is taken. Answers nothing when `take` didn't run.
	 */
	whileUnheld(path: string, take: () => Promise<boolean>): Promise<unknown>;
}

/** What setting stranded trees aside needs. */
export interface SetAsideDeps {
	/** Where they go: {@link strandedDir}. */
	into: string;
	/** The broker's records, or nothing where there are none. */
	records?: StrandedRecords;
	/** How a moved tree's `.git` is parted from git's entry, as {@link setAsideWhole} takes it. */
	part?: (aside: string) => void;
}

/** Where stranded trees are set aside: beside the trees' folder, never in it. */
export function strandedDir(treesDir: string): string {
	return join(dirname(treesDir), "stranded");
}

/** How many trees wait in `into`, set aside by earlier reclaims. */
export function setAsideEarlier(into: string): number {
	try {
		return readdirSync(into).filter((name) => isFolder(join(into, name)))
			.length;
	} catch {
		// Nothing was ever set aside.
		return 0;
	}
}

/**
 * Move each stranded tree aside whole, under a name of its own in
 * `into`, and say where each went. One with a record moves only under
 * that record's lock while every session it names has ended, as the
 * sweep takes a tree, and its record goes with it. One gone by its turn,
 * as another reclaim or the sweep took it, is said to be. A move
 * refused leaves the tree where it was and says why, without holding
 * up the rest. One that moved but could neither be parted nor go back
 * has left its path, so its record goes as a moved one's does, and it
 * is said as stuck where it stands.
 */
export async function setAside(
	trees: readonly StrandedTree[],
	deps: SetAsideDeps,
): Promise<SetAsideTree[]> {
	const done: SetAsideTree[] = [];
	for (const tree of trees) {
		if (!existsSync(tree.path)) {
			done.push({ kind: "gone", path: tree.path });
			continue;
		}
		let aside = "";
		let refused: string | undefined;
		let gone = false;
		let stuck: StuckAside | undefined;
		const moved = (): SetAsideTree =>
			stuck === undefined
				? { kind: "set-aside", path: tree.path, aside }
				: {
						kind: "stuck",
						path: tree.path,
						aside: stuck.aside,
						why: plainWords(stuck.reasons),
					};
		const move = async () => {
			try {
				aside = setAsideWhole(tree.path, deps.into, deps.part);
			} catch (error) {
				// It has left its path, so a record kept would name
				// whatever stands there next.
				if (error instanceof StuckAside) {
					stuck = error;
					return true;
				}
				// Another reclaim, or the sweep, may have taken it first,
				// unless it was this move that left it elsewhere.
				gone = !existsSync(tree.path);
				refused = plainWords(
					error instanceof Error ? error.message : String(error),
				);
				return false;
			}
			return true;
		};
		const real = resolvedPath(tree.path);
		const recorded = deps.records
			?.recall()
			.find((one) => resolvedPath(one.path) === real);
		if (recorded !== undefined && deps.records !== undefined) {
			const took = await deps.records.whileUnheld(recorded.path, move);
			if (took !== undefined) {
				done.push(moved());
			} else if (gone) {
				done.push({ kind: "gone", path: tree.path });
			} else if (refused !== undefined) {
				done.push({ kind: "refused", path: tree.path, why: refused });
			} else if (!existsSync(tree.path)) {
				done.push({ kind: "gone", path: tree.path });
			} else if (
				!deps.records.recall().some((one) => resolvedPath(one.path) === real)
			) {
				done.push({
					kind: "kept",
					path: tree.path,
					why: "its record went while it was asked about, so it stays for the next reclaim",
				});
			} else {
				done.push({
					kind: "kept",
					path: tree.path,
					why: "its record names a session that may still hold it, so it stays",
				});
			}
			continue;
		}
		if (await move()) done.push(moved());
		else if (gone) done.push({ kind: "gone", path: tree.path });
		else done.push({ kind: "refused", path: tree.path, why: refused ?? "" });
	}
	return done;
}

/**
 * Move the tree at `path` aside whole, under a name of its own in
 * `into`, parted from git's entry for it, and answer where it went.
 * Running no git, so it serves a tree git won't run in as well as one
 * git can't read. Throws, leaving the tree where it was, when the move
 * or the parting is refused, or when `path` is a link rather than a
 * folder; throws {@link StuckAside}, naming where it is, when the
 * parting is refused and the tree can't go back. `part` stands in for
 * the parting, so a test can refuse it.
 */
export function setAsideWhole(
	path: string,
	into: string,
	part: (aside: string) => void = unlink,
): string {
	// A link moves as itself, but parting its `.git` would rename the
	// `.git` of whatever it points at, somewhere nothing chose.
	if (!lstatSync(path).isDirectory()) {
		throw new Error(`${path} isn't a folder of its own`);
	}
	const aside = join(
		into,
		`${basename(path)}-${randomBytes(4).toString("hex")}`,
	);
	mkdirSync(into, { recursive: true });
	renameSync(path, aside);
	try {
		part(aside);
	} catch (error) {
		// Still naming git's entry, it isn't set aside: it goes back.
		try {
			renameSync(aside, path);
		} catch (back) {
			// Neither parted nor back: where it is is kept apart from why,
			// so no shortening of the words loses it.
			throw new StuckAside(
				aside,
				`still naming git's entry: its .git couldn't be renamed (${messageOf(error)}) and it couldn't go back to ${path} (${messageOf(back)})`,
			);
		}
		throw error;
	}
	return aside;
}

/** The longest stretch of git's words said back. */
const WORDS_MAX = 200;

/**
 * Words from git or the guard, as one plain line said back: a path in
 * them may be anything a sandboxed command wrote into a `.git` file, so
 * its line breaks and control characters go and a long one is cut.
 */
export function plainWords(said: string): string {
	// Control characters of both sets, the marks that turn text's
	// direction, and the separators some readers break lines at.
	const flat = said
		.replace(
			// biome-ignore lint/suspicious/noControlCharactersInRegex: what it removes.
			/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]+/g,
			" ",
		)
		.trim();
	return flat.length > WORDS_MAX ? `${flat.slice(0, WORDS_MAX)}...` : flat;
}

/**
 * Whether the folder at `path` is shaped as a cut worktree, its `.git`
 * a file naming a git folder, which is all a stranded tree can be.
 */
export function looksCut(path: string): boolean {
	return isFile(join(path, ".git"));
}

function isFolder(path: string): boolean {
	try {
		const stat = lstatSync(path);
		return stat.isDirectory() && !stat.isSymbolicLink();
	} catch {
		// Gone between the listing and now: nothing to judge.
		return false;
	}
}

function isFile(path: string): boolean {
	try {
		return lstatSync(path).isFile();
	} catch {
		// No `.git` here at all.
		return false;
	}
}
