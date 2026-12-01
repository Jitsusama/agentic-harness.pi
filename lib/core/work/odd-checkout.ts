/**
 * What in a main checkout's own git folder git would wait on reading,
 * judged before git runs there: its HEAD and the refs a cut asks for,
 * looked at by name, then a walk of every folder where git reads. The
 * words for each refusal are odd-entries.ts's, shared with the entries'.
 */

import {
	type Dir,
	type Dirent,
	lstatSync,
	opendirSync,
	readlinkSync,
	statSync,
} from "node:fs";
import { join } from "node:path";
import {
	BYTEWISE,
	branchNamedAsGitNames,
	CHECKOUT_COMMONDIR,
	CHECKOUT_HEAD_UNLIKE_GITS,
	CHECKOUT_LINKED,
	CHECKOUT_NEITHER_FILE_NOR_FOLDER,
	CHECKOUT_REF_UNLIKE_GITS,
	CHECKOUT_UNLISTED,
	errorCode,
	headOf,
	type OddEntry,
	OUT_OF_FILES,
	UNREAD_NOW,
} from "./odd-entries.ts";
import { readPlainSaying } from "./plain-file.ts";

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
 * as it was before any of it was looked at. Each of `asked`, the paths
 * a cut is about to have git read, as {@link pathsGitReadsFor} gives
 * them, is looked at by name: a ref as HEAD's branch is, a reflog by its
 * kind, and a name at the top as git reads one there.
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
	// What a cut has git read before it lists an entry is looked at by
	// name too, so no flood hides it, no folder left unwalked holds it and
	// no spelling git follows passes.
	// Names are kept bytewise from here, as a symbolic ref's target is
	// read, each with how many symbolic refs led to it.
	const queued = asked.map((name) => ({
		bytewise: Buffer.from(name).toString(BYTEWISE),
		depth: 0,
	}));
	const seen = new Set(queued.map((name) => name.bytewise));
	for (const { bytewise, depth } of queued) {
		let named: Stray | "unread" | undefined;
		const ref = refNamedAsGitNames(bytewise);
		if (bytewise.startsWith("logs/") || ref) {
			named = ref
				? refJudgedByName(commonDir, bytewise)
				: logJudgedByName(commonDir, bytewise);
			// A cut hands git the ref a symbolic one names, as origin's
			// default, in full or as a remote's branch, which git reads by
			// each rule and its reflog, and git reads a name at the top under
			// logs as a ref too; as far as git follows one to the next.
			// Past `QUEUED_AT_MOST` more, the rest is left to the walk and git,
			// but for a name asked itself, so refs planted beside origin's
			// default can't spend the budget before it.
			const target =
				named === undefined &&
				depth < SYMBOLIC_REFS_FOLLOWED &&
				(depth === 0 || queued.length < asked.length + QUEUED_AT_MOST)
					? symbolicTargetOf(commonDir, bytewise)
					: undefined;
			for (const path of target === undefined ? [] : targetPaths(target)) {
				if (seen.has(path)) continue;
				seen.add(path);
				queued.push({ bytewise: path, depth: depth + 1 });
			}
		} else if (bytewise !== "HEAD" && branchNamedAsGitNames(bytewise)) {
			named = topJudgedByName(commonDir, bytewise);
		}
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
	const way = strayOnTheWay(git, at);
	if (way !== undefined) return way === "none" ? undefined : way;
	const path = pathOf(git, at);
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

/** The path of `name`, kept bytewise, in the git folder `git`. */
function pathOf(git: string, name: string): Buffer {
	return Buffer.concat([Buffer.from(git), Buffer.from(`/${name}`, BYTEWISE)]);
}

/** A name kept bytewise, as it is shown. */
function shownOf(name: string): string {
	return Buffer.from(name, BYTEWISE).toString();
}

/**
 * A stray among the folders on the way to `at`, kept bytewise, in the
 * git folder `git`, each looked at unfollowed: a fifo or a device, or a
 * link but at git-new-workdir's roots; `unread` for want of files; or
 * `none` where one is missing or won't be looked in, which fails git's
 * own read at once; else nothing.
 */
function strayOnTheWay(
	git: string,
	at: string,
): Stray | "unread" | "none" | undefined {
	const parts = at.split("/");
	for (const end of parts.keys()) {
		if (end === 0) continue;
		const folder = parts.slice(0, end).join("/");
		const kind = kindAt(pathOf(git, folder), false);
		if (kind === "link" && !LINKS_FOLLOWED.has(folder)) {
			return { at: shownOf(folder), found: "link" };
		}
		if (kind === "neither") return { at: shownOf(folder), found: "fifo" };
		if (kind === "unread") return "unread";
		if (kind === "nothing" || kind === "unlooked") return "none";
	}
	return undefined;
}

/**
 * A stray at the reflog `at`, a path under logs kept bytewise, in the
 * git folder `git`, looked at by name as a cut reads or adds to it: a
 * fifo or a device at it or on its way, or a link, which git never makes
 * a reflog; `unread` for want of files; else nothing. What a plain file
 * holds fails git at once where it isn't a reflog, so it isn't read.
 */
function logJudgedByName(
	git: string,
	at: string,
): Stray | "unread" | undefined {
	const way = strayOnTheWay(git, at);
	if (way !== undefined) return way === "none" ? undefined : way;
	const kind = kindAt(pathOf(git, at), false);
	if (kind === "neither") return { at: shownOf(at), found: "fifo" };
	if (kind === "link") return { at: shownOf(at), found: "link" };
	return kind === "unread" ? "unread" : undefined;
}

/**
 * A stray at `at`, a name kept bytewise at the top of the git folder
 * `git`, which git reads first of every name it is given, as a ref: a
 * fifo or a device at it or on its way; a symbolic ref there, as a link
 * or as text, has the ref it names judged as one; a link git-new-workdir
 * makes, on its way or at it, passes unfollowed, and any other link is
 * refused unfollowed, since a stat where it leads may wait on a mount
 * that never answers, with the host; a plain file holding anything
 * else, the settings or the index for a branch of their name, fails
 * git's read as a ref at once, so passes.
 */
function topJudgedByName(
	git: string,
	at: string,
): Stray | "unread" | undefined {
	const parts = at.split("/");
	for (const end of parts.keys()) {
		if (end === 0) continue;
		const folder = parts.slice(0, end).join("/");
		const kind = kindAt(pathOf(git, folder), false);
		// git-new-workdir's links lead to another checkout's folder, which is
		// judged as that checkout is; any other link is git's never.
		if (kind === "link") {
			return LINKED_BY_NEW_WORKDIR.has(folder)
				? undefined
				: { at: shownOf(folder), found: "link" };
		}
		if (kind === "neither") return { at: shownOf(folder), found: "fifo" };
		if (kind === "unread") return "unread";
		if (kind === "nothing" || kind === "unlooked") return undefined;
	}
	const path = pathOf(git, at);
	const kind = kindAt(path, false);
	if (kind === "neither") return { at: shownOf(at), found: "fifo" };
	if (kind === "unread") return "unread";
	// A link is never followed, since a stat where one leads may wait on a
	// mount that never answers, with the host.
	if (kind === "link") {
		const names = refNamedBy(path);
		if (names !== undefined) return refJudgedByName(git, names);
		return LINKED_BY_NEW_WORKDIR.has(at)
			? undefined
			: { at: shownOf(at), found: "link" };
	}
	if (kind !== "file") return undefined;
	const reading = readPlainSaying(path, undefined, BYTEWISE);
	if (reading.kind === "unread" && OUT_OF_FILES.has(reading.code)) {
		return "unread";
	}
	if (reading.kind !== "plain") return undefined;
	const names = SYMBOLIC_REF_AS_GIT_WRITES.exec(reading.text)?.[1];
	if (names === undefined) return undefined;
	return refNamedAsGitNames(names)
		? refJudgedByName(git, names)
		: { at: shownOf(at), found: "odd" };
}

/**
 * The names git-new-workdir links at a new checkout's git folder's top
 * to the checkout it shares, its own list.
 */
const LINKED_BY_NEW_WORKDIR = new Set<string>([
	"config",
	"refs",
	"logs/refs",
	"objects",
	"info",
	"hooks",
	"packed-refs",
	"remotes",
	"rr-cache",
	"svn",
	"reftable",
]);

/**
 * How many names past those asked symbolic refs may add to be looked
 * at, each adding a dozen, so a tree of them written to branch keeps
 * off the host's thread.
 */
const QUEUED_AT_MOST = 1_000;

/**
 * The paths git reads `target`, a ref a symbolic one names, bytewise,
 * by: in full, and as a remote's branch where it is one, as a cut hands
 * origin's default to git.
 */
function targetPaths(target: string): string[] {
	const remote = "refs/remotes/";
	return pathsGitReadsFor(
		target.startsWith(remote)
			? [target, target.slice(remote.length)]
			: [target],
	);
}

/**
 * The ref the symbolic ref `at`, kept bytewise in the git folder `git`,
 * names, as a link or as text git writes, or nothing.
 */
function symbolicTargetOf(git: string, at: string): string | undefined {
	const path = pathOf(git, at);
	const kind = kindAt(path, false);
	if (kind === "link") return refNamedBy(path);
	if (kind !== "file") return undefined;
	const reading = readPlainSaying(path, undefined, BYTEWISE);
	if (reading.kind !== "plain") return undefined;
	const names = SYMBOLIC_REF_AS_GIT_WRITES.exec(reading.text)?.[1];
	return names !== undefined && refNamedAsGitNames(names) ? names : undefined;
}

/**
 * The paths git reads a name by, in a git folder, in the order of its
 * own `ref_rev_parse_rules`. With `core.warnAmbiguousRefs` as it is by
 * default, git reads every one of them for each name it is handed, a
 * full name or a whole commit's id among them, to warn where two match.
 */
const NAME_RULES = [
	(name: string) => name,
	(name: string) => `refs/${name}`,
	(name: string) => `refs/tags/${name}`,
	(name: string) => `refs/heads/${name}`,
	(name: string) => `refs/remotes/${name}`,
	(name: string) => `refs/remotes/${name}/HEAD`,
] as const;

/**
 * Every path git reads in a git folder as it takes each of `names`, as
 * a cut hands them to it, for {@link oddCheckoutIn} to judge: each of
 * git's rules for a name, and the reflog of each ref among them, which
 * git reads for when a fetch moved it and adds to as it moves it. A
 * name's suffix walking from it, such as `~2`, `^{commit}` or `@{1}`, is
 * dropped, as git reads the name alone; a name git can't take reads
 * nothing. The checkout's HEAD is judged apart.
 */
export function pathsGitReadsFor(names: readonly string[]): string[] {
	const paths = new Set<string>();
	for (const given of names) {
		const name = given.split(/[~^:]|@\{/)[0] ?? "";
		if (!branchNamedAsGitNames(name)) continue;
		for (const rule of NAME_RULES) {
			const path = rule(name);
			if (path === "HEAD") continue;
			paths.add(path);
			if (path.startsWith("refs/")) paths.add(`logs/${path}`);
		}
	}
	return [...paths];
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
