/**
 * What, among git's entries for worktrees, git would wait on reading,
 * judged before git is asked, and the words for every refusal, the
 * checkout's own (odd-checkout.ts) among them.
 *
 * Whatever runs in a tree can write its own entry, and a fenced command
 * a repository's refs, so a fifo or a link to one there held every
 * listing and cut until its time ran out. Git writes each of these files
 * as a plain file in a form of its own, so only those forms pass, judged
 * without reading anything that may wait; anything else is refused with
 * words saying how to mend it.
 */

import {
	type Dir,
	type Dirent,
	lstatSync,
	opendirSync,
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
export const CHECKOUT_HEAD_UNLIKE_GITS = "checkout's head unlike git's";

/**
 * What {@link oddCheckoutIn} answers for a main checkout holding, where
 * git reads, a fifo or a device, which git never makes; the entry's `at`
 * says where.
 */
export const CHECKOUT_NEITHER_FILE_NOR_FOLDER = "checkout's file unlike git's";

/**
 * What {@link oddCheckoutIn} answers for a main checkout holding, deep in
 * a folder walked whole, a link, which git never makes there; the
 * entry's `at` says where.
 */
export const CHECKOUT_LINKED = "checkout's file linked";

/**
 * What {@link oddCheckoutIn} answers for a main checkout holding, where
 * git reads, a folder that can't be listed or looked in here, though git
 * may open a name in it; the entry's `at` says where.
 */
export const CHECKOUT_UNLISTED = "checkout's folder unlisted";

/**
 * What {@link oddCheckoutIn} answers for a main checkout holding a
 * commondir, which git writes only in a worktree's entry, and which
 * sends git to read refs and settings in another folder.
 */
export const CHECKOUT_COMMONDIR = "checkout's commondir";

/**
 * What {@link oddCheckoutIn} answers for a main checkout holding a ref it
 * reads by name, HEAD's branch or one it names, as git never writes one:
 * neither a commit nor a ref named as git names one.
 */
export const CHECKOUT_REF_UNLIKE_GITS = "checkout's ref unlike git's";

/**
 * How a listing gives names, and a walk keeps them: a character for each
 * byte, so a name that isn't UTF-8, which git takes in a ref, names the
 * very file git does rather than another.
 */
export const BYTEWISE = "latin1";

/**
 * What {@link oddFileIn} answers for an entry holding a file git reads
 * that couldn't be read here for want of a file to open it with, which
 * git, with files of its own, may not share.
 */
export const UNREAD_NOW = "unread now";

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
export const OUT_OF_FILES = new Set(["EMFILE", "ENFILE"]);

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
export function branchNamedAsGitNames(name: string): boolean {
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
export function headOf(entry: string):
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
	const shared = new Map<string, string | undefined>();
	for (const entry of everyEntry(commonDir)) {
		const found = oddFileIn(
			entry,
			naming === undefined || naming.has(entry),
			shared,
		);
		if (found !== undefined) return { entry, found };
	}
	return undefined;
}

/**
 * The most names an entry's folder is listed for. Git keeps a score or
 * so there; past this many, each name judged is looked at alone, as
 * that costs no more than it would have before, however many there are.
 */
const LISTED_AT_MOST = 1_000;

/**
 * Every name judged in an entry, and the folders on their way, as git
 * spells them.
 */
const JUDGED_IN_AN_ENTRY = new Set<string>([
	"locked",
	"packed-refs",
	"rebase-apply",
	"rebase-merge",
	"head-name",
	"onto",
	...EVERY_ENTRY_READS.filter((name) => !name.includes("/")),
]);

/** The judged names, each in small letters. */
const JUDGED_FOLDED = new Set(
	[...JUDGED_IN_AN_ENTRY].map((name) => name.toLowerCase()),
);

/**
 * Whether a file system that folds names could open `name` where git
 * asks for one judged here by another spelling: one differing from a
 * judged name only in its letters' case, as macOS's and case-folding
 * Linux file systems take it, or one that isn't ASCII, which Unicode's
 * folding, such as the Kelvin sign's to `k`, or its normalizing may
 * take for one. A listing holding such a name can't say what is missing.
 */
function foldsToAJudgedName(name: string): boolean {
	if ([...name].some((character) => (character.codePointAt(0) ?? 0) > 0x7e)) {
		return true;
	}
	return !JUDGED_IN_AN_ENTRY.has(name) && JUDGED_FOLDED.has(name.toLowerCase());
}

/**
 * The names in `folder`, each with the kind its listing gives it, or
 * nothing where it won't list, lists past {@link LISTED_AT_MOST}, or
 * holds a name {@link foldsToAJudgedName}, so each name is looked at
 * alone. One listing reads the folder alone, where a look at each name
 * read each file's own record too: on a cold disk, those looks took
 * about 17 s over a repository of 2,276 entries, on pi's own thread.
 */
function listingOf(folder: string): Map<string, Dirent> | undefined {
	let dir: Dir | undefined;
	try {
		dir = opendirSync(folder);
		const listed = new Map<string, Dirent>();
		for (let name = dir.readSync(); name !== null; name = dir.readSync()) {
			if (listed.size >= LISTED_AT_MOST) return undefined;
			if (foldsToAJudgedName(name.name)) return undefined;
			listed.set(name.name, name);
		}
		return listed;
	} catch {
		// Unlisted, whatever the reason: each name is then looked at alone.
		return undefined;
	} finally {
		dir?.closeSync();
	}
}

/**
 * The kind of `name` in `folder`, listed as `listed`: none where the
 * listing hasn't it, else the listing's kind, or, where it gives none or
 * there is no listing, a look at the name alone, never followed. One
 * that won't be looked at is none, as git's own read fails too.
 */
function kindOf(
	folder: string,
	listed: Map<string, Dirent> | undefined,
	name: string,
): "file" | "folder" | "link" | "other" | "none" {
	const named = listed?.get(name);
	if (listed !== undefined && named === undefined) return "none";
	if (named?.isFile()) return "file";
	if (named?.isDirectory()) return "folder";
	if (named?.isSymbolicLink()) return "link";
	if (
		named?.isFIFO() ||
		named?.isSocket() ||
		named?.isBlockDevice() ||
		named?.isCharacterDevice()
	) {
		return "other";
	}
	try {
		const stat = lstatSync(join(folder, name));
		if (stat.isFile()) return "file";
		if (stat.isDirectory()) return "folder";
		return stat.isSymbolicLink() ? "link" : "other";
	} catch {
		// Not there, or one git couldn't read either, which fails git
		// rather than holding it.
		return "none";
	}
}

/** The code of a failed call to the file system, or nothing. */
export function errorCode(error: unknown): string {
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
export type OddEntry = {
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
 * file that couldn't be read for want of files to open it with. What
 * is judged of the repository's own refs, the same for every entry on
 * one branch, is judged once a call and kept in `shared` by branch.
 */
function oddFileIn(
	entry: string,
	withLock: boolean,
	shared: Map<string, string | undefined>,
): string | undefined {
	const folder = refFolderOf(entry);
	const names = [
		...(withLock ? ["locked"] : []),
		...EVERY_ENTRY_READS,
		...(folder === "own" ? ["packed-refs"] : []),
	];
	// Each file's kind first, since a file that is no plain file, or a
	// folder on its way that is a link, is said by its name, whatever
	// reading it would have answered. Each folder is listed once, and a
	// folder on the way only where the entry holds one.
	const listings = new Map<string, Map<string, Dirent> | undefined>();
	const listed = (folder: string) => {
		if (!listings.has(folder)) {
			listings.set(folder, listingOf(join(entry, folder)));
		}
		return listings.get(folder);
	};
	for (const name of names) {
		const slash = name.lastIndexOf("/");
		const folder = slash === -1 ? "" : name.slice(0, slash);
		if (folder !== "") {
			const way = kindOf(entry, listed(""), folder);
			if (way === "link") return folder;
			// Anything else fails git's read of a file in it at once.
			if (way !== "folder") continue;
		}
		const kind = kindOf(
			join(entry, folder),
			listed(folder),
			name.slice(slash + 1),
		);
		if (kind !== "file" && kind !== "none") return name;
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
	if (own) return branchJudged(entry, head.name, own);
	// The common folder's refs are the same for each entry on the branch.
	if (!shared.has(head.name)) {
		shared.set(
			head.name,
			branchJudged(dirname(dirname(entry)), head.name, own),
		);
	}
	return shared.get(head.name);
}

/**
 * What git would wait on reading the branch `name` where it reads it,
 * in `refs`, an entry's own folder where `own`, else the repository's:
 * a link on the way to it, the branch file unlike git's, or its packed
 * refs; or nothing.
 */
function branchJudged(
	refs: string,
	name: string,
	own: boolean,
): string | undefined {
	const way = own
		? linkOnTheWay(refs, `refs/heads/${name}`)
		: linkOnTheWay(join(refs, "refs"), `heads/${name}`);
	if (way !== undefined) return BRANCH_UNLIKE_GITS;
	const branch = branchFile(join(refs, "refs", "heads", name));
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
