/**
 * What, among git's entries for worktrees and a checkout's own git
 * files, git would wait on reading, judged before git is asked.
 *
 * Whatever runs in a tree can write its own entry, and a fenced command
 * a repository's refs, so a fifo or a link to one there held every
 * listing and cut until its time ran out. Git writes each of these files
 * as a plain file in a form of its own, so only those forms pass, judged
 * without reading anything that may wait; anything else is refused with
 * words saying how to mend it.
 *
 * Long because the entries' judgement and the checkout's share their
 * readers, their errors and one table of words for every refusal; the
 * checkout's walk moves to a file of its own when the entries' judgement
 * is next rewritten, to list each entry once.
 */

import {
	type Dir,
	type Dirent,
	lstatSync,
	opendirSync,
	readlinkSync,
	statSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { readPlainSaying } from "./plain-file.ts";
import { entriesNaming, everyEntry } from "./tree-entries.ts";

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
 * no plain file, nor a link reaching one, or holds what git never
 * writes there.
 */
const CHECKOUT_HEAD_UNLIKE_GITS = "checkout's head unlike git's";

/**
 * What {@link oddCheckoutIn} answers for a main checkout holding, where
 * git reads, a fifo or a device, which git never makes; the entry's `at`
 * says where.
 */
const CHECKOUT_NEITHER_FILE_NOR_FOLDER = "checkout's file unlike git's";

/**
 * What {@link oddCheckoutIn} answers for a main checkout holding, deep in
 * a folder walked whole, a link, which git never makes there; the
 * entry's `at` says where.
 */
const CHECKOUT_LINKED = "checkout's file linked";

/**
 * What {@link oddCheckoutIn} answers for a main checkout holding, where
 * git reads, a folder that can't be listed or looked in here, though git
 * may open a name in it; the entry's `at` says where.
 */
const CHECKOUT_UNLISTED = "checkout's folder unlisted";

/**
 * What {@link oddCheckoutIn} answers for a main checkout holding a
 * commondir, which git writes only in a worktree's entry, and which
 * sends git to read refs and settings in another folder.
 */
const CHECKOUT_COMMONDIR = "checkout's commondir";

/**
 * What {@link oddCheckoutIn} answers for a main checkout holding a ref it
 * reads by name, HEAD's branch or one it names, as git never writes one:
 * neither a commit nor a ref named as git names one.
 */
const CHECKOUT_REF_UNLIKE_GITS = "checkout's ref unlike git's";

/**
 * The codes of a look that found nothing there, or a link leading nowhere
 * or round a ring, which git's own open fails on at once.
 */
const NOTHING_THERE = new Set(["ENOENT", "ENOTDIR", "ELOOP"]);

/**
 * The folders of a checkout's git folder whose every file a fenced
 * command may write and git may read, walked whole: a ref, a remote's
 * ref, a reflog or a reftable's table, each looked up by a name git
 * builds, which no list of paths here would keep up with; and the files
 * that say where objects are, a split commit graph's chain, the
 * alternates and the packs' indexes among them. The loose objects beside
 * them are left out: a repository holds hundreds of thousands, too many
 * to look at on every cut, and a fifo among them is read only once its
 * object is.
 */
const WALKED_WHOLE = [
	"refs",
	"reftable",
	"objects/info",
	"objects/pack",
	"logs",
] as const;

/**
 * The folders of a checkout's git folder looked in one level deep, once
 * the roots are walked: its top, whose `config`, `packed-refs` and the
 * like every git run reads; `info`; the folders a rebase keeps, whose
 * `head-name` and `onto` a cut reads; and those naming remotes the old
 * way, which a fetch reads when the settings name none.
 */
const LOOKED_IN = [
	"",
	"info",
	"rebase-merge",
	"rebase-apply",
	"remotes",
	"branches",
] as const;

/**
 * The folders a walk follows where they are links, as git-new-workdir
 * links them to another checkout's. A link anywhere else in a walk is
 * one git never makes, and following it could wait on a mount that never
 * answers, lead back up or cross a whole disk, so it is refused unread
 * rather than followed, unless it is a symbolic ref; a walk then visits
 * each folder once and ends. The packs' folders aren't among them, since
 * git-new-workdir links the whole objects folder. Links one level deep,
 * at the top and in the folders looked in, are followed, since git opens
 * names there itself, as FETCH_HEAD or shallow, and no ring can form.
 */
const LINKS_FOLLOWED = new Set<string>([
	"refs",
	"reftable",
	"logs",
	"logs/refs",
]);

/**
 * How a listing gives names, and a walk keeps them: a character for each
 * byte, so a name that isn't UTF-8, which git takes in a ref, names the
 * very file git does rather than another.
 */
const BYTEWISE = "latin1";

/**
 * The most names a walk reads in any one folder it walks before it
 * leaves the rest of that folder to git: a sixfold margin over the
 * 16,000 the largest checkout here holds. The walk as a whole reads at
 * most twice that, about two thirds of a second warm, before it stops.
 * Stopping refuses nothing, since a checkout holding more, as one
 * logging tens of thousands of remote branches may, is sound.
 */
const MOST_LOOKED_AT = 100_000;

/**
 * The names at a git folder's top that git opens on every run, looked at
 * by name before any folder is listed, so no flood of names spends the
 * bound before them.
 */
const OPENED_AT_TOP = [
	"commondir",
	"config",
	"config.worktree",
	"packed-refs",
	"shallow",
	"index",
] as const;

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
 * it; or a branch git takes whose name isn't UTF-8, so no path here can
 * name its file as text. Each branch keeps its name `bytewise` too, a
 * character to a byte. A HEAD that is no plain file is found by the
 * entry's files' check.
 */
function headOf(entry: string):
	| {
			readonly kind: "branch";
			readonly name: string;
			readonly bytewise: string;
	  }
	| { readonly kind: "not UTF-8"; readonly bytewise: string }
	| { readonly kind: "commit" | "odd" | "unread" | "unjudged" } {
	// Read a character to a byte, as git takes any byte from 0x80 in a
	// branch's name, so a sound Latin-1 name is judged as git judges it.
	const reading = readPlainSaying(join(entry, "HEAD"), undefined, BYTEWISE);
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
	if (!branchNamedAsGitNames(name)) return { kind: "odd" };
	// A path is built from the name as text, so one that isn't UTF-8 would
	// name another file than git's.
	const bytes = Buffer.from(name, BYTEWISE);
	const text = bytes.toString();
	return Buffer.from(text).equals(bytes)
		? { kind: "branch", name: text, bytewise: name }
		: { kind: "not UTF-8", bytewise: name };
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
	return undefined;
}

/**
 * What in the main checkout whose git folder is `commonDir` git would
 * wait on reading, or nothing. Every git run there reads its HEAD, judged
 * as an entry's is, and a fenced command can write its refs, reflogs and
 * objects, which git reads by names it builds itself (a remote's branch,
 * a base, a reflog, an alternate), so rather than follow those names,
 * every file where git may read is judged by its kind alone: never a
 * fifo or a device, which git would wait on opening. A socket passes, as
 * git's own fsmonitor daemon keeps one there, and opening one fails at
 * once. Nothing is opened but HEAD. Past `mostLookedAt` names, a bound
 * tests lower, the rest is left to git and the clock its run is given,
 * as it was before any of it was looked at. Each of `asked`, the refs a
 * cut is about to ask git of, is looked at by name as HEAD's branch is.
 */
export function oddCheckoutIn(
	commonDir: string,
	mostLookedAt = MOST_LOOKED_AT,
	asked: readonly string[] = [],
): OddEntry | undefined {
	const odd = (found: string, at?: string): OddEntry => ({
		entry: commonDir,
		found,
		...(at === undefined ? {} : { at }),
	});
	// A HEAD linked as `core.preferSymlinkRefs` leaves it names its branch
	// by the link's text, which git reads as a ref's name; its branch is
	// judged by name, never through the link, whose stat would resolve a
	// further link from the wrong folder. A link saying anything else git
	// never makes, so it is refused unfollowed.
	const headPath = Buffer.from(join(commonDir, "HEAD"));
	const head = kindAt(headPath, false);
	if (head === "link") {
		const linkedTo = refNamedBy(headPath);
		if (linkedTo === undefined) return odd(CHECKOUT_LINKED, "HEAD");
		const found = refJudgedByName(commonDir, linkedTo);
		if (found === "unread") return odd(UNREAD_NOW);
		if (found !== undefined) return odd(STRAY_FOUND[found.found], found.at);
	}
	if (head === "neither") return odd(CHECKOUT_HEAD_UNLIKE_GITS);
	if (head === "unread") return odd(UNREAD_NOW);
	// A HEAD that can't be looked at fails git's own read at once.
	if (head === "file") {
		// A branch whose name isn't UTF-8 passes, its file judged by the
		// walk of refs below, which keeps names bytewise.
		const judged = headOf(commonDir);
		if (judged.kind === "odd") return odd(CHECKOUT_HEAD_UNLIKE_GITS);
		if (judged.kind === "unread") return odd(UNREAD_NOW);
		// The branch HEAD is on, which every run reads, is looked at by name,
		// so no flood among the refs hides it past the bound.
		if (judged.kind === "branch" || judged.kind === "not UTF-8") {
			const found = refJudgedByName(commonDir, `refs/heads/${judged.bytewise}`);
			if (found === "unread") return odd(UNREAD_NOW);
			if (found !== undefined) return odd(STRAY_FOUND[found.found], found.at);
		}
	}
	// The refs a cut asks git of before it lists an entry are looked at by
	// name too, so no flood hides them and no spelling git follows passes.
	for (const name of asked) {
		const bytewise = Buffer.from(name).toString(BYTEWISE);
		if (!refNamedAsGitNames(bytewise)) continue;
		const named = refJudgedByName(commonDir, bytewise);
		if (named === "unread") return odd(UNREAD_NOW);
		if (named !== undefined) return odd(STRAY_FOUND[named.found], named.at);
	}
	const found = strayIn(commonDir, mostLookedAt);
	if (found === undefined || found === "too many") return undefined;
	if (found === "unread") return odd(UNREAD_NOW);
	return odd(STRAY_FOUND[found.found], found.at);
}

/**
 * How deep git follows one symbolic ref to the next before it gives up,
 * its own `SYMREF_MAXDEPTH`.
 */
const SYMBOLIC_REFS_FOLLOWED = 5;

/** A loose ref as git writes one: a commit, and a newline. */
const LOOSE_REF_AS_GIT_WRITES = /^(?:[0-9a-f]{40}|[0-9a-f]{64})\n$/;

/**
 * A symbolic ref as git writes one in a plain file, the ref it names kept
 * a character to a byte, judged apart by {@link refNamedAsGitNames}.
 */
const SYMBOLIC_REF_AS_GIT_WRITES = /^ref: ([^\n]+)\n$/;

/**
 * A stray at the ref `at`, a name under refs as git names one, kept
 * bytewise in the git folder `git`, or at a ref it names, looked at by
 * name: a fifo or a device at it or on its way; a link on its way but at
 * git-new-workdir's roots, or at it but one saying a ref's name; a plain
 * file holding neither a commit nor a ref's name as git writes them,
 * `odd`; or for want of files, `unread`. Only what git writes passes, so
 * a spelling git would follow elsewhere is refused rather than followed.
 * A symbolic ref, as a link or as text, has the ref it names looked at in
 * turn, as deep as git follows one. No link is followed but those roots,
 * since a stat where one leads may wait on a mount that never answers.
 */
function refJudgedByName(
	git: string,
	at: string,
	depth = SYMBOLIC_REFS_FOLLOWED,
): Stray | "unread" | undefined {
	const pathOf = (name: string) =>
		Buffer.concat([Buffer.from(git), Buffer.from(`/${name}`, BYTEWISE)]);
	const shownOf = (name: string) => Buffer.from(name, BYTEWISE).toString();
	const parts = at.split("/");
	for (const end of parts.keys()) {
		if (end === 0) continue;
		const folder = parts.slice(0, end).join("/");
		const kind = kindAt(pathOf(folder), false);
		if (kind === "link" && !LINKS_FOLLOWED.has(folder)) {
			return { at: shownOf(folder), found: "link" };
		}
		if (kind === "neither") return { at: shownOf(folder), found: "fifo" };
		if (kind === "unread") return "unread";
		// Nothing there, or a folder not looked in, fails git's read at once.
		if (kind === "nothing" || kind === "unlooked") return undefined;
	}
	const path = pathOf(at);
	const shown = shownOf(at);
	const kind = kindAt(path, false);
	if (kind === "neither") return { at: shown, found: "fifo" };
	if (kind === "unread") return "unread";
	let names: string | undefined;
	if (kind === "link") {
		names = symbolicRefAt(path, at);
		if (names === undefined) return { at: shown, found: "link" };
	} else if (kind === "file") {
		// Only a plain file is opened, and never waited on, so no read here
		// holds; one past the read's bound matches nothing whole.
		const reading = readPlainSaying(path, undefined, BYTEWISE);
		if (reading.kind === "unread" && OUT_OF_FILES.has(reading.code)) {
			return "unread";
		}
		if (reading.kind !== "plain") return undefined;
		if (LOOSE_REF_AS_GIT_WRITES.test(reading.text)) return undefined;
		names = SYMBOLIC_REF_AS_GIT_WRITES.exec(reading.text)?.[1];
		if (names === undefined || !refNamedAsGitNames(names)) {
			return { at: shown, found: "odd" };
		}
	}
	// Past its depth, git gives up rather than reads further.
	if (names === undefined || depth === 0) return undefined;
	return refJudgedByName(git, names, depth - 1);
}

/**
 * What stands at `path`, by its kind alone: a plain file, or a link
 * reaching one where `follow`; a folder, or a link reaching one; a
 * socket, or nothing at all, which git's open of fails at once; a fifo
 * or a device, which git would wait on opening; a link not followed;
 * one that couldn't be looked at, as a folder on its way without leave
 * to search it or a name past the system's length leave it, though git,
 * reaching it some other way, may; or, for want of a file to look with,
 * nothing that can be told now.
 */
function kindAt(
	path: string | Buffer,
	follow: boolean,
):
	| "file"
	| "linked file"
	| "folder"
	| "linked folder"
	| "socket"
	| "nothing"
	| "neither"
	| "link"
	| "unlooked"
	| "unread" {
	try {
		const stood = lstatSync(path);
		if (stood.isFile()) return "file";
		if (stood.isDirectory()) return "folder";
		if (stood.isSocket()) return "socket";
		if (!stood.isSymbolicLink()) return "neither";
		// Following a link stats wherever it leads, which on a mount that
		// never answers waits with the host, so only those git-new-workdir
		// makes are followed.
		if (!follow) return "link";
		const reached = statSync(path);
		if (reached.isFile()) return "linked file";
		if (reached.isSocket()) return "socket";
		return reached.isDirectory() ? "linked folder" : "neither";
	} catch (error) {
		const code = errorCode(error);
		if (OUT_OF_FILES.has(code)) return "unread";
		// Nothing there, or a link leading nowhere or round in a ring, all
		// of which git's own open fails on at once.
		return NOTHING_THERE.has(code) ? "nothing" : "unlooked";
	}
}

/**
 * The first stray, within the checkout's git folder `git`, where git may
 * read: a fifo or a device; a link a walk doesn't follow; or a folder
 * that couldn't be listed or looked in. Otherwise `unread` when a folder
 * couldn't be listed for want of files, `too many` past `most` names, or
 * nothing. Folders are listed, never a file opened, so the walk itself
 * waits on no fifo, and each name is counted as it is read, so no folder
 * however wide is read past the bound. A name's kind is read from its
 * folder's listing, as the file system keeps it there, since looking at
 * each file on its own read 16,000 of them from a busy disk for 17
 * seconds; only a link followed, or a name whose kind isn't listed, is
 * looked at.
 */
function strayIn(
	git: string,
	most: number,
): Stray | "unread" | "too many" | undefined {
	let left = most;
	let inAll = most * 2;
	// Names are kept a character to a byte, as listed, and a path is built
	// from them as bytes, so each names the file git would open.
	const pathOf = (at: string) =>
		at === ""
			? Buffer.from(git)
			: Buffer.concat([Buffer.from(git), Buffer.from(`/${at}`, BYTEWISE)]);
	const shown = (at: string) => Buffer.from(at, BYTEWISE).toString();
	const listed = (at: string) => {
		const allowed = Math.min(left, inAll);
		const names = namesIn(pathOf(at), allowed);
		// A listing past its bound read all it was allowed.
		const read = Array.isArray(names) ? names.length : allowed;
		if (names !== "unlisted" && names !== "unread") {
			left -= read;
			inAll -= read;
		}
		return names;
	};
	for (const name of OPENED_AT_TOP) {
		const kind = kindAt(pathOf(name), true);
		// Git takes the refs and settings of the folder a commondir names,
		// none of which is judged here.
		if (name === "commondir" && kind !== "nothing") {
			return { at: name, found: "commondir" };
		}
		if (kind === "neither") return { at: name, found: "fifo" };
		if (kind === "unread") return "unread";
	}
	const walk: string[] = [];
	// The roots, any of which git-new-workdir may have made a link, are
	// looked at themselves; below them, the listing says each name's kind.
	const judged = (at: string, listedAs: Kind | undefined) => {
		const follow = LINKS_FOLLOWED.has(at);
		const seen = listedAs ?? kindAt(pathOf(at), follow);
		const kind = seen === "link" && follow ? kindAt(pathOf(at), true) : seen;
		if (kind === "neither") return { at: shown(at), found: "fifo" } as const;
		if (kind === "link" && symbolicRefAt(pathOf(at), at) === undefined) {
			return { at: shown(at), found: "link" } as const;
		}
		if (kind === "unlooked") {
			return { at: shown(at), found: "unlisted" } as const;
		}
		if (kind === "unread") return "unread";
		if (kind === "folder" || kind === "linked folder") walk.push(at);
		return undefined;
	};
	const walked = () => {
		for (let at = walk.pop(); at !== undefined; at = walk.pop()) {
			const names = listed(at);
			if (names === "unread" || names === "too many") return names;
			if (names === "unlisted") {
				return { at: shown(at), found: "unlisted" } as const;
			}
			for (const name of names) {
				const stray = judged(`${at}/${name.name}`, listedKind(name));
				if (stray !== undefined) return stray;
			}
		}
		return undefined;
	};
	// Each root, and each folder looked in, has a bound of its own, so a
	// flood in one spends nothing of another's; past it, the rest of that
	// one is left to git and the next is judged.
	for (const root of WALKED_WHOLE) {
		if (inAll <= 0) return "too many";
		left = most;
		walk.length = 0;
		const stray = judged(root, undefined) ?? walked();
		if (stray !== undefined && stray !== "too many") return stray;
	}
	for (const folder of LOOKED_IN) {
		if (inAll <= 0) return "too many";
		left = most;
		const names = listed(folder);
		if (names === "unread") return names;
		if (names === "too many") continue;
		if (names === "unlisted") return { at: folder || ".", found: "unlisted" };
		for (const name of names) {
			const at = folder === "" ? name.name : `${folder}/${name.name}`;
			// Entries are judged on their own, the roots, objects and the names
			// git opens on every run above.
			if (folder === "" && TOP_JUDGED_APART.has(name.name)) continue;
			// Following a link stats where it leads, which on a mount that
			// never answers holds the host, so only the names git opens at the
			// top are followed, and those in info, as git-new-workdir links it.
			// A link of another name at the top passes, as git opens none by
			// it; in a rebase's or a remote's folder git makes none.
			const follow =
				folder === "info" ||
				(folder === "" && GIT_NAMES_AT_TOP.test(name.name));
			const kind = listedKind(name) ?? kindAt(pathOf(at), follow);
			if (kind === "link" && !follow && folder !== "") {
				return { at: shown(at), found: "link" };
			}
			const reached =
				kind === "link" && follow ? kindAt(pathOf(at), true) : kind;
			if (reached === "neither") return { at: shown(at), found: "fifo" };
			if (reached === "unlooked") {
				return { at: shown(at), found: "unlisted" };
			}
			if (reached === "unread") return "unread";
		}
	}
	return undefined;
}

/**
 * The names git opens at its folder's top beside those it opens on every
 * run, whose links are followed: its pseudo-refs, as FETCH_HEAD and
 * ORIG_HEAD. A link of another name, as a tool keeps there, passes
 * unfollowed, since git opens none by it.
 */
const GIT_NAMES_AT_TOP = /^[A-Z][A-Z_]*$/;

/**
 * The names at the git folder's top judged apart from it: the entries,
 * the roots walked whole, the objects and the folders looked in.
 */
const TOP_JUDGED_APART = new Set<string>([
	// HEAD is judged by name, never stat'd through, since a stat resolves a
	// further link from the wrong folder.
	"HEAD",
	"worktrees",
	"objects",
	...WALKED_WHOLE,
	...LOOKED_IN,
	...OPENED_AT_TOP,
]);

/**
 * The ref the link at `path`, a git folder's `at`, names, bytewise, when
 * it is a symbolic ref as `core.preferSymlinkRefs` leaves one, a remote's
 * HEAD most often: under refs, saying a ref's name as git names one,
 * which git reads from the link itself rather than following it.
 */
function symbolicRefAt(path: Buffer, at: string): string | undefined {
	return at.startsWith("refs/") ? refNamedBy(path) : undefined;
}

/**
 * The ref the link at `path` names, bytewise, when it says one as git
 * names one, under refs.
 */
function refNamedBy(path: Buffer): string | undefined {
	try {
		const says = readlinkSync(path, { encoding: BYTEWISE });
		return refNamedAsGitNames(says) ? says : undefined;
	} catch {
		// Gone, or not looked at: the link is said as it was listed.
		return undefined;
	}
}

/** What {@link kindAt} says stands at a path. */
type Kind = ReturnType<typeof kindAt>;

/**
 * A name's kind as its folder's listing gives it, a link unfollowed, or
 * nothing where the file system lists no kind and it must be looked at.
 */
function listedKind(name: Dirent): Kind | undefined {
	if (name.isFile()) return "file";
	if (name.isDirectory()) return "folder";
	if (name.isSocket()) return "socket";
	if (name.isSymbolicLink()) return "link";
	if (name.isFIFO() || name.isBlockDevice() || name.isCharacterDevice()) {
		return "neither";
	}
	return undefined;
}

/**
 * Whether `name`, kept bytewise, names a ref under refs as git names one,
 * so a path built from it stays among the refs.
 */
function refNamedAsGitNames(name: string): boolean {
	return (
		name.startsWith("refs/") &&
		branchNamedAsGitNames(name.slice("refs/".length))
	);
}

/** A stray {@link strayIn} found, and where in the git folder. */
type Stray = {
	at: string;
	found: "fifo" | "link" | "unlisted" | "commondir" | "odd";
};

/** What {@link oddCheckoutIn} answers for each kind of stray. */
const STRAY_FOUND = {
	fifo: CHECKOUT_NEITHER_FILE_NOR_FOLDER,
	link: CHECKOUT_LINKED,
	unlisted: CHECKOUT_UNLISTED,
	commondir: CHECKOUT_COMMONDIR,
	odd: CHECKOUT_REF_UNLIKE_GITS,
} as const;

/**
 * The names in the folder `path`, read one at a time: none where there
 * is no folder to list; `too many` past `most`; `unlisted` where it
 * can't be listed, as one without leave to read it, which git may still
 * open names in; or `unread` for want of a file to list it with.
 */
function namesIn(
	path: Buffer,
	most: number,
): Dirent[] | "too many" | "unlisted" | "unread" {
	let folder: Dir;
	try {
		folder = opendirSync(path, { encoding: BYTEWISE });
	} catch (error) {
		const code = errorCode(error);
		if (OUT_OF_FILES.has(code)) return "unread";
		return NOTHING_THERE.has(code) ? [] : "unlisted";
	}
	// A read failing partway says nothing of the names not yet read, so
	// the folder is said unlisted, or unread for want of files, rather
	// than passed.
	try {
		const names: Dirent[] = [];
		for (
			let next = folder.readSync();
			next !== null;
			next = folder.readSync()
		) {
			if (names.length >= most) return "too many";
			names.push(next);
		}
		return names;
	} catch (error) {
		return OUT_OF_FILES.has(errorCode(error)) ? "unread" : "unlisted";
	} finally {
		folder.closeSync();
	}
}

/** The code of a failed call to the file system, or nothing. */
function errorCode(error: unknown): string {
	return typeof error === "object" &&
		error !== null &&
		"code" in error &&
		typeof error.code === "string"
		? error.code
		: "";
}

/**
 * One of git's entries that {@link oddLockIn} found git would wait on,
 * and what in it, as found that once, so the words for it read nothing
 * again that may answer otherwise; `at` is where in a checkout's git
 * folder, for what is judged by its kind.
 */
type OddEntry = {
	readonly entry: string;
	readonly found: string;
	readonly at?: string;
};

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
	// The branch file such a name has git read can't be named here to be
	// judged, and may be in the entry's own refs, which no walk reaches.
	if (head.kind === "odd" || head.kind === "not UTF-8") {
		return HEAD_UNLIKE_GITS;
	}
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
		return `the checkout whose git folder is ${entry} holds its HEAD as git never writes it, or as something other than a plain file or a link reaching one, which a sandboxed command may have written so git reads a file that waits, so git isn't asked; write the branch it should be on, or its commit, into that folder's HEAD by hand, and ask again`;
	}
	// Where in the folder is a name a sandboxed command may have chosen, so
	// it is quoted, its newlines and escapes written out rather than said.
	const at = JSON.stringify(odd.at ?? "");
	if (found === CHECKOUT_NEITHER_FILE_NOR_FOLDER) {
		return `the checkout whose git folder is ${entry} holds ${at} as a fifo or a device, which git never makes and a sandboxed command may have, and git would wait on opening it, so git isn't asked; move that ${at} aside by hand, without reading it, and ask again`;
	}
	if (found === CHECKOUT_LINKED) {
		return `the checkout whose git folder is ${entry} holds ${at} as a link, which git never makes there and a sandboxed command may have, and following it could wait on a mount that never answers or walk without end, so git isn't asked; move that ${at} aside by hand and ask again`;
	}
	if (found === CHECKOUT_REF_UNLIKE_GITS) {
		return `the checkout whose git folder is ${entry} holds ${at} as a ref git never writes, neither a commit nor a ref named as git names one, which a sandboxed command may have written so git reads a file that waits, so git isn't asked; write the commit it should hold into that ${at} by hand, or move it aside, and ask again`;
	}
	if (found === CHECKOUT_COMMONDIR) {
		return `the checkout whose git folder is ${entry} holds a commondir, which git writes only in a worktree's entry and a sandboxed command may have, and git would read refs and settings in the folder it names, none of them judged, so git isn't asked; move that commondir aside by hand and ask again`;
	}
	if (found === CHECKOUT_UNLISTED) {
		return `the checkout whose git folder is ${entry} holds ${at} as a folder that can't be listed or looked in here, as one without leave to read it leaves it, though git may still open what is in it by name and wait, so git isn't asked; give that ${at} back its leave to be read (chmod u+rwx), or move it aside, by hand, and ask again`;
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
