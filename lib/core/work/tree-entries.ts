/**
 * Git's entries for worktrees, and what their locks say.
 *
 * Each worktree has an entry in its repository's common git folder,
 * under `worktrees/`, whose `gitdir` names the tree and whose `locked`
 * says a cut is filling it or somebody locked it. These read them
 * without waiting on them: git writes each as a plain file, and a lock
 * that is anything else is taken as somebody's own, never opened.
 */

import { lstatSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { removeTree } from "../../internal/files/remove-tree.ts";
import { resolvedPath } from "./in-use.ts";
import { readPlain, readPlainSaying } from "./plain-file.ts";

/**
 * How long git's `locked` file is taken as a cut still running. A cut
 * killed outright leaves it behind, and one read as running for ever
 * would keep its tree for ever; an hour is six times the slowest cut.
 */
export const LOCK_STALE_MS = 60 * 60 * 1000;

/**
 * Whether git marks the worktree at `path` locked within the last
 * {@link LOCK_STALE_MS}, as `worktree add` does while it fills one.
 */
export function cutRunning(path: string, now = Date.now()): boolean {
	const gitDir = namedGitDir(path);
	// A `.git` that won't read says no cut, and {@link lockState} keeps it.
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
	const named = gitDirOf(path);
	if (named.kind === "unread") return true;
	return named.kind === "named" && lockedByHand(named.dir);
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
	const named = gitDirOf(path);
	if (named.kind === "unread") return named.code;
	return named.kind === "named" ? entryLockUnseen(named.dir) : undefined;
}

/**
 * What one look at a git entry's lock found: none standing, a cut's
 * English one, one locked for any other reason or standing as something
 * other than a plain file, which is read as a hand lock, or one that
 * couldn't be looked at or read, with the error that kept it and whether
 * it was the tree's own `.git` or the entry it names that wouldn't read.
 */
type LockState =
	| { readonly kind: "none" }
	| { readonly kind: "cut" }
	| { readonly kind: "hand" }
	| {
			readonly kind: "unseen";
			readonly code: string;
			readonly of: "git file" | "entry";
	  };

/**
 * What the lock in the git entry the worktree at `path` names says, read
 * once, so a caller telling an unseen lock from a hand lock asks a single
 * reading rather than two that may differ: nothing when `.git` names no
 * entry. A `.git` that won't read, as too many open files leave it, says
 * no more of a lock than one that won't read itself, so it answers as
 * unseen rather than as no entry, which would let a tree somebody locked
 * be moved.
 */
export function lockState(path: string): LockState | undefined {
	const named = gitDirOf(path);
	if (named.kind === "unread") {
		return { kind: "unseen", code: named.code, of: "git file" };
	}
	return named.kind === "named" ? entryLock(named.dir) : undefined;
}

/** What git's entry `entry`'s lock says, read once: {@link LockState}. */
function entryLock(entry: string): LockState {
	const lock = join(entry, "locked");
	try {
		lstatSync(lock);
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code === "ENOENT" || code === "ENOTDIR") return { kind: "none" };
		return {
			kind: "unseen",
			code: code ?? "an error with no code",
			of: "entry",
		};
	}
	const reading = readPlainSaying(lock);
	switch (reading.kind) {
		case "unread":
			return { kind: "unseen", code: reading.code, of: "entry" };
		case "plain":
			// An empty lock is `git worktree lock`'s with no reason given. A
			// read between git's open of its own lock and its write of
			// `initializing` reads empty too, and says the hand lock's words for
			// that moment, keeping the tree either way, the side to err on.
			return reading.text.trim() === "initializing"
				? { kind: "cut" }
				: { kind: "hand" };
		default:
			// Something other than a plain file, or one gone since it was looked
			// at, which keeps the tree.
			return { kind: "hand" };
	}
}

/**
 * What the locks of git's entries for a worktree at `path`, in the
 * repository whose common folder is `commonDir`, say together, each read
 * once: {@link lockState} through the clone's entries, which still name
 * the tree once its `.git` points elsewhere. One that couldn't be looked
 * at or read answers first, since it may be a cut's still running; then
 * one locked by hand, then a cut's.
 */
export function cloneLockState(commonDir: string, path: string): LockState {
	const states = entriesNaming(commonDir, path).map(entryLock);
	return (
		states.find((state) => state.kind === "unseen") ??
		states.find((state) => state.kind === "hand") ??
		states.find((state) => state.kind === "cut") ?? { kind: "none" }
	);
}

/**
 * The error that kept git's entry `entry`'s lock from being looked at or
 * read, or nothing when none stands there, or one was read, or what
 * stands there is no plain file, which is read as a hand lock.
 */
function entryLockUnseen(entry: string): string | undefined {
	const state = entryLock(entry);
	return state.kind === "unseen" ? state.code : undefined;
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
		for (const entry of entries) removeTree(entry);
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

/** How many symbolic refs deep git follows a ref, as its SYMREF_MAXDEPTH. */
const SYMREF_DEPTH = 5;

/**
 * What {@link oddFileIn} answers for an entry whose `commondir` says
 * anything but the `../..` git writes, so names some other folder.
 */
const COMMON_ELSEWHERE = "commondir elsewhere";

/**
 * What {@link oddFileIn} answers for an entry whose HEAD, or a ref it
 * names, names a ref of another worktree, which git reads from there.
 */
const REF_ELSEWHERE = "ref elsewhere";

/**
 * What {@link oddFileIn} answers for an entry holding a file git reads
 * that couldn't be read here for a reason git, with files of its own to
 * open, may not share, as too many open files leave it.
 */
const UNREAD_NOW = "unread now";

/**
 * The errors a read here shares with git, which reads as the same user:
 * where these stop a read, git's own read fails rather than waits.
 */
const GIT_FAILS_TOO = new Set(["EACCES", "EPERM"]);

/**
 * The files of each entry git reads whenever it lists its worktrees, in
 * `worktree list` and in the listing `worktree add` makes before it cuts:
 * its HEAD, its gitdir and its commondir as it opens the entry's refs,
 * and, as a cut or a checkout asks whether the branch is checked out in
 * it, what a rebase or a bisect running there names. Files git reads only
 * when run inside the tree itself, its index among them, are not here:
 * nothing here runs git there.
 */
const EVERY_ENTRY_READS = [
	"HEAD",
	"gitdir",
	"commondir",
	"rebase-apply/head-name",
	"rebase-apply/onto",
	"rebase-merge/head-name",
	"rebase-merge/onto",
	"BISECT_START",
];

/**
 * The files {@link oddFileIn} looks at by a name of git's own, rather
 * than one a ref the tree wrote names.
 */
const FIXED_NAMES: ReadonlySet<string> = new Set([
	"locked",
	"packed-refs",
	...EVERY_ENTRY_READS,
]);

/**
 * Whether git keeps the ref `name` in a worktree's own entry rather than
 * in the common folder: those under `refs/worktree/`, `refs/bisect/` and
 * `refs/rewritten/`, and a root ref, named in capitals, `-` and `_` as
 * git's own root ref syntax allows, such as `ORIG_HEAD`.
 */
function keptInEntry(name: string): boolean {
	return (
		/^refs\/(?:worktree|bisect|rewritten)\//.test(name) ||
		/^[A-Z_-]+$/.test(name)
	);
}

/**
 * Where git reads the refs of `entry` that aren't its own: the common
 * folder, where its `commondir` says `../..` as git writes it; `own`
 * where it names none, as git then reads every ref from the entry;
 * `elsewhere` for anything else, which whatever ran in the tree may have
 * chosen so git reads a fifo it waits on; or `unread` where it couldn't
 * be read for a reason git may not share. It is judged as text, never
 * followed, so a path the tree chose, such as a mount that doesn't
 * answer, is never looked up here.
 */
function refFolderOf(entry: string): "common" | "own" | "elsewhere" | "unread" {
	const reading = readPlainSaying(join(entry, "commondir"));
	if (reading.kind === "none") return "own";
	if (reading.kind === "unread") {
		return GIT_FAILS_TOO.has(reading.code) ? "common" : "unread";
	}
	// One that isn't plain is found by its kind among the entry's files.
	if (reading.kind !== "plain") return "common";
	// Git strips only the line's ending before it reads the folder.
	return reading.text.replace(/[\r\n]+$/, "") === "../.."
		? "common"
		: "elsewhere";
}

/**
 * The refs git reads from the entry itself as it resolves its HEAD,
 * following symbolic refs as deep as git does: those it keeps in the
 * entry, or, where `everyRef` as the entry names no common folder, any.
 * A ref holding something other than a plain file ends the chain, as
 * the check of each names it. A ref naming another worktree's, which
 * git would read there, answers {@link REF_ELSEWHERE}, and one that
 * won't read for a reason git may not share, {@link UNREAD_NOW}.
 */
function ownRefsNamed(
	entry: string,
	everyRef: boolean,
): { readonly names: string[]; readonly odd?: string } {
	const names: string[] = [];
	const ownPrefix = `worktrees/${basename(entry)}/`;
	let at = "HEAD";
	for (let depth = 0; depth < SYMREF_DEPTH; depth += 1) {
		const reading = readPlainSaying(join(entry, at));
		if (reading.kind === "unread" && !GIT_FAILS_TOO.has(reading.code)) {
			return { names, odd: UNREAD_NOW };
		}
		// None there, or no plain file, which the check of each names.
		if (reading.kind !== "plain") break;
		// Git skips any space after `ref:`.
		let next = /^ref:\s*(\S+)/.exec(reading.text)?.[1];
		// Git refuses a ref with a `..` in it, and one would climb out.
		if (next === undefined || next.includes("..")) break;
		if (next.startsWith(ownPrefix)) next = next.slice(ownPrefix.length);
		else if (/^(?:worktrees|main-worktree)\//.test(next)) {
			return { names, odd: REF_ELSEWHERE };
		}
		if (!(everyRef || keptInEntry(next))) break;
		names.push(next);
		at = next;
	}
	return { names };
}

/**
 * The first of git's entries, in the repository whose common folder is
 * `commonDir`, holding a file git reads that is something other than a
 * plain file, or nothing. Git reads them with a read that waits, so a
 * fifo there holds git until its time runs out, and whatever ran in a
 * tree can write one in that tree's own entry. Every entry's HEAD and
 * gitdir are read by both `worktree list` and `worktree add`; a lock is
 * read in every entry by a listing, but only in those naming the path by
 * a cut, so given `path`, only their locks are looked at.
 */
export function oddLockIn(
	commonDir: string,
	path?: string,
): string | undefined {
	const naming =
		path === undefined ? undefined : new Set(entriesNaming(commonDir, path));
	return everyEntry(commonDir).find(
		(entry) =>
			oddFileIn(entry, naming === undefined || naming.has(entry)) !== undefined,
	);
}

/**
 * The name of the first file git would read in `entry`, its lock among
 * them when `withLock`, that is there but isn't a plain file, or nothing.
 */
function oddFileIn(entry: string, withLock: boolean): string | undefined {
	const folder = refFolderOf(entry);
	if (folder === "elsewhere") return COMMON_ELSEWHERE;
	if (folder === "unread") return UNREAD_NOW;
	const everyRef = folder === "own";
	const refs = ownRefsNamed(entry, everyRef);
	const names = [
		...(withLock ? ["locked"] : []),
		...EVERY_ENTRY_READS,
		...(everyRef ? ["packed-refs"] : []),
		...refs.names,
	];
	const odd = names.find((name) => {
		try {
			return !lstatSync(join(entry, name)).isFile();
		} catch {
			// Not there, or one git couldn't read either, which fails git
			// rather than holding it.
			return false;
		}
	});
	return odd ?? refs.odd;
}

/**
 * What to say of git's entry `entry`, in which {@link oddLockIn} found a
 * file git reads that isn't a plain file, so that nothing runs git over it.
 */
export function oddLockWords(entry: string): string {
	const found = oddFileIn(entry, true) ?? "locked";
	if (found === COMMON_ELSEWHERE) {
		return `git's entry at ${entry} says, in its commondir, something other than the ../.. git writes there, so names another folder, which a sandboxed command may have chosen, and git would read refs there that may wait, so git isn't asked; write ../.. into that entry's commondir by hand, as git does, and ask again`;
	}
	if (found === REF_ELSEWHERE) {
		return `git's entry at ${entry} has its HEAD name a ref of another worktree, which git never writes and a sandboxed command may have, and git would read it there, so git isn't asked; write the branch it should be on into that entry's HEAD by hand, and ask again`;
	}
	if (found === UNREAD_NOW) {
		return `a file git reads in its entry at ${entry} couldn't be read just now, as too many open files leave it, so whether git would wait on it can't be told and git isn't asked; ask again in a moment`;
	}
	// A ref's name is whatever ran in the tree wrote into HEAD, so it is
	// said in words of ours rather than repeated.
	const named = !FIXED_NAMES.has(found);
	const file = named ? "the ref its HEAD names" : `its ${found}`;
	const held =
		found === "locked"
			? "is locked by something other than a plain file"
			: `holds ${file} as something other than a plain file`;
	const moved = named ? "that ref" : `that entry's ${found}`;
	return `git's entry at ${entry} ${held}, which git never writes and a sandboxed command may have, and git would wait on reading it, so git isn't asked; move ${moved} aside by hand, without reading it, and ask again`;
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
	// One that can't be looked at or read may be anybody's, so it keeps the
	// tree as a hand lock does.
	const state = entryLock(entry);
	return state.kind === "hand" || state.kind === "unseen";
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

/**
 * Whether the tree at `path` is away: its `.git` file names a worktree's
 * git folder, shaped as `<repository>/worktrees/<name>`, whose
 * repository's objects aren't there, as when the checkout that cut it
 * moved or its volume isn't mounted. `git worktree repair`, run from
 * that checkout where it stands now, mends it where it is, which moving
 * it would undo, so release leaves one its session holds; reclaim sets
 * one nothing holds aside, keeping its `.git`. An entry gone
 * from a repository that stands was pruned, which a repair can't bring
 * back. Objects that are a link to a folder stand, as the guard reads
 * them, as `git-new-workdir` or objects moved to another disk leave them.
 */
export function awayFromRepository(path: string): boolean {
	const named = namedGitDir(path);
	const own = named === undefined ? undefined : resolvedPath(named);
	if (own === undefined || basename(dirname(own)) !== "worktrees") {
		return false;
	}
	try {
		return !statSync(join(dirname(dirname(own)), "objects")).isDirectory();
	} catch {
		// Nothing there, or nothing that may be looked at.
		return true;
	}
}

/**
 * The git folder a worktree's `.git` file names, nothing named, or the
 * error that kept it from being read, as too many open files leave it,
 * which says nothing of what it names.
 */
function gitDirOf(
	path: string,
):
	| { readonly kind: "named"; readonly dir: string }
	| { readonly kind: "none" }
	| { readonly kind: "unread"; readonly code: string } {
	const reading = readPlainSaying(join(path, ".git"));
	if (reading.kind === "unread") return reading;
	const text = reading.kind === "plain" ? reading.text : "";
	const said = /^gitdir: (.+)$/m.exec(text)?.[1];
	return said === undefined
		? { kind: "none" }
		: { kind: "named", dir: resolve(path, said.trim()) };
}

/** The git folder a worktree's `.git` file names, or nothing. */
function namedGitDir(path: string): string | undefined {
	const named = gitDirOf(path);
	return named.kind === "named" ? named.dir : undefined;
}
