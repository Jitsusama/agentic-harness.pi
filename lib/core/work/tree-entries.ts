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

/**
 * What {@link oddFileIn} answers for an entry whose `commondir` says
 * anything but the `../..` git writes, so names some other folder.
 */
const COMMON_ELSEWHERE = "commondir elsewhere";

/**
 * What {@link oddFileIn} answers for an entry whose HEAD is neither of
 * the two things git writes there, so may name any ref git then reads.
 */
const HEAD_UNLIKE_GITS = "head unlike git's";

/**
 * What {@link oddFileIn} answers for an entry whose HEAD's branch, where
 * git reads it, is no plain file, is reached through a linked folder, or
 * names another ref, which git follows.
 */
const BRANCH_UNLIKE_GITS = "branch unlike git's";

/**
 * What {@link oddFileIn} answers for an entry whose packed refs, where
 * git reads them for its branch, are no plain file.
 */
const PACKED_UNLIKE_GITS = "packed refs unlike git's";

/**
 * What {@link oddCheckoutIn} answers for a main checkout whose HEAD is
 * no plain file, or holds what git never writes there.
 */
const CHECKOUT_HEAD_UNLIKE_GITS = "checkout's head unlike git's";

/**
 * What {@link oddCheckoutIn} answers for a main checkout whose branch,
 * or one a cut names, is unlike what git writes, as an entry's would be.
 */
const CHECKOUT_BRANCH_UNLIKE_GITS = "checkout's branch unlike git's";

/**
 * What {@link oddCheckoutIn} answers for a main checkout whose packed
 * refs are no plain file, nor a link reaching one.
 */
const CHECKOUT_PACKED_UNLIKE_GITS = "checkout's packed refs unlike git's";

/**
 * What {@link oddFileIn} answers for an entry holding a file git reads
 * that couldn't be read here for want of a file to open it with, which
 * git, with files of its own, may not share.
 */
const UNREAD_NOW = "unread now";

/**
 * What the words for a HEAD or commondir unlike git's say first: a
 * worktree add beside the entry writes each file in turn, so for a
 * moment one may be empty, which asking again finds whole.
 */
const UNLESS_BEING_MADE =
	"if a worktree is being cut beside it, ask again in a moment; otherwise";

/**
 * The errors of a process out of files to open: git, opening its own,
 * may read what these stop here. Any other error stops git's read too,
 * which then fails rather than waits.
 */
const OUT_OF_FILES = new Set(["EMFILE", "ENFILE"]);

/**
 * A HEAD as git writes one: a commit's hash, as a detached tree's is,
 * or the branch it is on, one line each. A HEAD naming anything else
 * would have git follow it to a file whatever ran in the tree chose, and
 * git's ways of reading a name are too many to follow here, so none is.
 */
const HEAD_AS_GIT_WRITES =
	/^(?:[0-9a-f]{40}|[0-9a-f]{64}|ref: refs\/heads\/([^\n]+))\n$/;

/**
 * The branch a reftable repository's entry names in HEAD, a name git
 * refuses as a branch, so that a git without reftable stops there. Its
 * refs are in reftable's tables, which aren't judged here.
 */
const REFTABLE_STUB = ".invalid";

/** Characters git refuses anywhere in a ref's name. */
const REFUSED_IN_REFS = /[~^:?*[\\]|@\{|\.\./;

/**
 * Whether `part`, between a branch name's slashes, is as git allows it:
 * not empty, never `.`-led nor ending `.lock`, and with no control
 * character, space or DEL. A name in any script passes, as git takes
 * one; a byte that isn't UTF-8 reads here as U+FFFD, so would name one
 * file to this check and another to git, and is refused with the NUL.
 */
function partAsGitAllows(part: string): boolean {
	if (part === "" || part.startsWith(".") || part.endsWith(".lock")) {
		return false;
	}
	return [...part].every((character) => {
		const point = character.codePointAt(0) ?? 0;
		return point > 0x20 && point !== 0x7f && point !== 0xfffd;
	});
}

/**
 * Whether `name`, after `refs/heads/`, names a branch as git names one:
 * each part as {@link partAsGitAllows} takes it, and the whole ending in
 * no dot, which git asks of the whole name alone, so `v1./fix` passes.
 */
function branchNamedAsGitNames(name: string): boolean {
	return (
		!REFUSED_IN_REFS.test(name) &&
		!name.endsWith(".") &&
		name.split("/").every(partAsGitAllows)
	);
}

/**
 * The first folder on the way from `top` to `file`, a path of `/`-joined
 * names under it, that is a link, or nothing. A look at `file` itself
 * follows every folder on its way, and a link among them, which whatever
 * ran in a tree may have made, can lead to a mount that never answers.
 * A folder not there, or one that won't be looked at, fails git too.
 * Each folder is looked at once, and the file then reached through them
 * again, so a command swapping a folder for a link between the two looks
 * could still lead there; that needs such a mount already there, and
 * is accepted here.
 */
function linkOnTheWay(top: string, file: string): string | undefined {
	const names = file.split("/").slice(0, -1);
	for (const at of names.keys()) {
		const folder = names.slice(0, at + 1).join("/");
		try {
			if (lstatSync(join(top, folder)).isSymbolicLink()) return folder;
		} catch {
			// Not there, or not looked at: git's own read fails as well.
			return undefined;
		}
	}
	return undefined;
}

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
 * Where git reads the refs of `entry` that aren't its own: the common
 * folder, where its `commondir` says `../..` as git writes it; `own`
 * where it names none, as git then reads every ref from the entry;
 * or the repository's own folder by its whole path, with or without one
 * trailing slash, as libgit2 may write it; `elsewhere` for anything
 * else, which whatever ran in the tree may have chosen so git reads a
 * fifo it waits on; or `unread` where it couldn't be read for a reason
 * git may not share. It is judged as text, never followed, so a path the
 * tree chose, such as a mount that doesn't answer, is never looked up
 * here.
 */
function refFolderOf(entry: string): "common" | "own" | "elsewhere" | "unread" {
	const reading = readPlainSaying(join(entry, "commondir"));
	if (reading.kind === "none") return "own";
	if (reading.kind === "unread") {
		return OUT_OF_FILES.has(reading.code) ? "unread" : "common";
	}
	// One that isn't plain is found by its kind among the entry's files.
	if (reading.kind !== "plain") return "common";
	// Git strips only the line's ending before it reads the folder.
	const said = reading.text.replace(/[\r\n]+$/, "");
	const repository = dirname(dirname(entry));
	return ["../..", repository, `${repository}/`].includes(said)
		? "common"
		: "elsewhere";
}

/**
 * Whether the plain file at `path` is one git reads whole and stops at,
 * rather than a fifo, or one naming a further ref, which git would follow:
 * what {@link oddFileIn} asks of a HEAD's branch, where git reads it. Not
 * there, or unread as git's read fails too, is sound: git then fails
 * rather than waits.
 */
function branchFile(path: string): "sound" | "odd" | "unread" {
	const kind = packedFile(path, false);
	if (kind !== "sound") return kind;
	const reading = readPlainSaying(path);
	if (reading.kind === "unread") {
		return OUT_OF_FILES.has(reading.code) ? "unread" : "sound";
	}
	if (reading.kind === "other") return "odd";
	return reading.kind === "plain" && /^ref:/.test(reading.text)
		? "odd"
		: "sound";
}

/**
 * Whether `path` is a plain file, or none, judged by its kind alone, as
 * the packed refs git reads for a branch are: a line in them git can't
 * read fails git rather than holding it, so they are never read here.
 * Where `followingALink`, as in the repository's own folder, whose
 * packed refs a layout such as git-new-workdir's keeps as a link to a
 * store, a link is followed once and must reach a plain file; that look
 * waits only on a mount that never answers, already there.
 */
function packedFile(
	path: string,
	followingALink: boolean,
): "sound" | "odd" | "unread" {
	try {
		const stat = lstatSync(path);
		if (followingALink && stat.isSymbolicLink()) {
			return statSync(path).isFile() ? "sound" : "odd";
		}
		return stat.isFile() ? "sound" : "odd";
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code ?? "";
		return OUT_OF_FILES.has(code) ? "unread" : "sound";
	}
}

/**
 * What `entry`'s HEAD holds, judged against what git writes there: the
 * branch it names, a commit, a HEAD git never writes, one that won't read
 * for want of files, or none to read, which fails git rather than holds
 * it. A HEAD that is no plain file is found by the entry's files' check.
 */
function headOf(
	entry: string,
):
	| { readonly kind: "branch"; readonly name: string }
	| { readonly kind: "commit" | "odd" | "unread" | "unjudged" } {
	const reading = readPlainSaying(join(entry, "HEAD"));
	if (reading.kind === "unread") {
		return { kind: OUT_OF_FILES.has(reading.code) ? "unread" : "unjudged" };
	}
	if (reading.kind !== "plain") return { kind: "unjudged" };
	// A HEAD past the read's limit is cut short, so matches no whole line.
	const found = HEAD_AS_GIT_WRITES.exec(reading.text);
	if (found === null) return { kind: "odd" };
	const name = found[1];
	if (name === undefined) return { kind: "commit" };
	if (name === REFTABLE_STUB) return { kind: "unjudged" };
	// A name git refuses, a `..` that would climb out among them, or one
	// the file system would read otherwise, as a NUL ends it, which also
	// keeps every path built from it one node can open.
	return branchNamedAsGitNames(name)
		? { kind: "branch", name }
		: { kind: "odd" };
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
): OddEntry | undefined {
	const naming =
		path === undefined ? undefined : new Set(entriesNaming(commonDir, path));
	for (const entry of everyEntry(commonDir)) {
		const found = oddFileIn(entry, naming === undefined || naming.has(entry));
		if (found !== undefined) return { entry, found };
	}
	return oddCheckoutIn(commonDir);
}

/**
 * What in the main checkout whose git folder is `commonDir` git would
 * wait on reading, or nothing: its HEAD, the branch it is on, `branches`
 * a cut names, or its packed refs, each judged as an entry's are. Every
 * git run there reads HEAD, and a cut reads the branches it names before
 * it lists a single entry, and a fenced command can write a repository's
 * refs, so a fifo among them held the cut until its time ran out.
 */
export function oddCheckoutIn(
	commonDir: string,
	branches: readonly string[] = [],
): OddEntry | undefined {
	const odd = (found: string): OddEntry => ({ entry: commonDir, found });
	const head = join(commonDir, "HEAD");
	try {
		if (!lstatSync(head).isFile()) return odd(CHECKOUT_HEAD_UNLIKE_GITS);
	} catch {
		// No HEAD to read: git finds no repository here, and fails.
	}
	const judged = headOf(commonDir);
	if (judged.kind === "odd") return odd(CHECKOUT_HEAD_UNLIKE_GITS);
	if (judged.kind === "unread") return odd(UNREAD_NOW);
	const named = [
		...(judged.kind === "branch" ? [judged.name] : []),
		// A name git refuses is refused by git before it reads a file.
		...branches.filter(branchNamedAsGitNames),
	];
	for (const name of named) {
		if (linkOnTheWay(join(commonDir, "refs"), `heads/${name}`) !== undefined) {
			return odd(CHECKOUT_BRANCH_UNLIKE_GITS);
		}
		const branch = branchFile(join(commonDir, "refs", "heads", name));
		if (branch === "odd") return odd(CHECKOUT_BRANCH_UNLIKE_GITS);
		if (branch === "unread") return odd(UNREAD_NOW);
	}
	const packed = packedFile(join(commonDir, "packed-refs"), true);
	if (packed === "odd") return odd(CHECKOUT_PACKED_UNLIKE_GITS);
	return packed === "unread" ? odd(UNREAD_NOW) : undefined;
}

/**
 * One of git's entries that {@link oddLockIn} found git would wait on,
 * and what in it, as found that once, so the words for it read nothing
 * again that may answer otherwise.
 */
type OddEntry = { readonly entry: string; readonly found: string };

/**
 * What in `entry` git would wait on reading, its lock among the files
 * when `withLock`, or nothing: the first of its files that is there but
 * isn't a plain file, or has a link among the folders on its way; a
 * commondir naming another folder; a HEAD unlike
 * git's; the branch it names, where git reads it, unlike git's; or a
 * file that couldn't be read for want of files to open it with.
 */
function oddFileIn(entry: string, withLock: boolean): string | undefined {
	const folder = refFolderOf(entry);
	const names = [
		...(withLock ? ["locked"] : []),
		...EVERY_ENTRY_READS,
		...(folder === "own" ? ["packed-refs"] : []),
	];
	// Each file's kind first, since a file that is no plain file, or a
	// folder on its way that is a link, is said by its name, whatever
	// reading it would have answered.
	for (const name of names) {
		const link = linkOnTheWay(entry, name);
		if (link !== undefined) return link;
		try {
			if (!lstatSync(join(entry, name)).isFile()) return name;
		} catch {
			// Not there, or one git couldn't read either, which fails git
			// rather than holding it.
		}
	}
	if (folder === "elsewhere") return COMMON_ELSEWHERE;
	if (folder === "unread") return UNREAD_NOW;
	const head = headOf(entry);
	if (head.kind === "odd") return HEAD_UNLIKE_GITS;
	if (head.kind === "unread") return UNREAD_NOW;
	if (head.kind !== "branch") return undefined;
	// Where git reads the branch: the repository's own folder, or the
	// entry where it names none, its packed refs beside it.
	// A fenced command can write the repository's refs, so from below its
	// refs folder each folder and the branch are judged as in an entry. The
	// refs folder itself may be a link, as git-new-workdir makes it: a
	// link there to a fifo fails the walk below it rather than waiting.
	const own = folder === "own";
	const refs = own ? entry : dirname(dirname(entry));
	const way = own
		? linkOnTheWay(refs, `refs/heads/${head.name}`)
		: linkOnTheWay(join(refs, "refs"), `heads/${head.name}`);
	if (way !== undefined) return BRANCH_UNLIKE_GITS;
	const branch = branchFile(join(refs, "refs", "heads", head.name));
	if (branch === "odd") return BRANCH_UNLIKE_GITS;
	const packed = packedFile(join(refs, "packed-refs"), !own);
	if (packed === "odd") return PACKED_UNLIKE_GITS;
	return [branch, packed].includes("unread") ? UNREAD_NOW : undefined;
}

/**
 * What to say of git's entry `odd.entry`, in which {@link oddLockIn}
 * found what git would wait on, so that nothing runs git over it.
 */
export function oddLockWords(odd: OddEntry): string {
	const { entry, found } = odd;
	if (found === HEAD_UNLIKE_GITS) {
		return `git's entry at ${entry} holds its HEAD as git never writes it, neither a commit nor a branch named as git names one, which a sandboxed command may have written so git reads a file that waits, so git isn't asked; ${UNLESS_BEING_MADE} write the branch it should be on, or its commit, into that entry's HEAD by hand, and ask again`;
	}
	if (found === BRANCH_UNLIKE_GITS) {
		return `the branch git's entry at ${entry} has its HEAD on is something other than a plain file holding a commit, reached through folders that are no links, which a sandboxed command may have made so git reads a file that waits, so git isn't asked; put that entry's HEAD on another branch or a commit by hand, or mend that branch's ref without reading it, and ask again`;
	}
	if (found === CHECKOUT_HEAD_UNLIKE_GITS) {
		return `the checkout whose git folder is ${entry} holds its HEAD as git never writes it, or as something other than a plain file, which a sandboxed command may have written so git reads a file that waits, so git isn't asked; write the branch it should be on, or its commit, into that folder's HEAD by hand, and ask again`;
	}
	if (found === CHECKOUT_BRANCH_UNLIKE_GITS) {
		return `a branch the checkout whose git folder is ${entry} reads, the one it is on or one the cut names, is something other than a plain file holding a commit, reached through folders that are no links, which a sandboxed command may have made so git reads a file that waits, so git isn't asked; mend that branch's ref in that folder's refs/heads by hand, without reading it, and ask again`;
	}
	if (found === CHECKOUT_PACKED_UNLIKE_GITS) {
		return `the packed refs of the checkout whose git folder is ${entry} are something other than a plain file, which git never writes and a sandboxed command may have, and git would wait on reading them, so git isn't asked; move that packed-refs aside by hand, without reading it, and ask again`;
	}
	if (found === PACKED_UNLIKE_GITS) {
		return `the packed refs git reads for its entry at ${entry} are something other than a plain file, which git never writes and a sandboxed command may have, and git would wait on reading them, so git isn't asked; move that packed-refs aside by hand, without reading it, and ask again`;
	}
	if (found === COMMON_ELSEWHERE) {
		return `git's entry at ${entry} says, in its commondir, something other than the ../.. git writes there, so names another folder, which a sandboxed command may have chosen, and git would read refs there that may wait, so git isn't asked; ${UNLESS_BEING_MADE} write ../.. into that entry's commondir by hand, as git does, and ask again`;
	}
	if (found === UNREAD_NOW) {
		return `a file git reads for its entry at ${entry} couldn't be read just now, as too many open files leave it, so whether git would wait on it can't be told and git isn't asked; ask again in a moment`;
	}
	const held =
		found === "locked"
			? "is locked by something other than a plain file"
			: `holds its ${found} as something other than a plain file`;
	return `git's entry at ${entry} ${held}, which git never writes and a sandboxed command may have, and git would wait on reading it, so git isn't asked; move that entry's ${found} aside by hand, without reading it, and ask again`;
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
