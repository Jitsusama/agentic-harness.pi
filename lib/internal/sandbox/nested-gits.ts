/**
 * Keeps pi's git out of a repository a command made inside the one it
 * was asked to run in.
 *
 * The guard (`tree-git.ts`) reads one repository: the one the folder
 * answers to. Git reads more. Where the index names a folder as a
 * submodule (a gitlink) and that folder holds a `.git`, `git status`,
 * `diff` and `add` each start `git status` inside it, and that one
 * reads the inner repository's own settings, attributes and hooks. A
 * sandboxed command can make such a repository anywhere in its working
 * folder, with a filter of its own, and put it in the index itself or
 * leave pi's `add --all` to; git asks for no `.gitmodules` and no
 * submodule setting. The inner program then runs outside the sandbox.
 *
 * So one rule: pi's git starts no git in any repository but the one the
 * guard read. Before git runs, the index's gitlinks are read, and each
 * whose folder holds a `.git` must be a submodule as git checks one
 * out: a `.git` file leading into `modules` in the repository's own git
 * folder, which the fence keeps read-only, settings and all. Anything
 * else there, a `.git` folder or a file leading elsewhere, is one a
 * command could have made, and git won't run. A submodule's own index
 * is read the same way, since git goes on down.
 *
 * Everything here is read as git reads it, or git doesn't run: a name
 * that isn't text, an index that isn't one plain file, a `.git` file in
 * any shape but the one git writes each count as unread, since a
 * reading that differs from git's is a way through.
 *
 * The look and git's start are two moments, and a command can put a
 * repository there between them, in a folder that stood empty. So git
 * enters a submodule only where none stands empty, at any depth
 * (`unfilled`); elsewhere
 * it is told not to go looking (`NOT_ENTERED`); a
 * `.gitmodules` in the working folder outranks that setting, so the
 * commands that take it as an option are given the option, and an
 * `add` or a `status` is told to leave out each gitlink's folder that
 * stood empty (`keptOut`): nothing of the outer repository's is in
 * one, and git then never looks there. `describe --dirty` and a
 * `stash` that reads the working tree take neither, so where a folder
 * stands empty they aren't run (`entersRegardless`). What is left open
 * is a command that swaps a kept submodule's `.git` for one of its
 * own in that instant, where every submodule is filled and so entered.
 *
 * The gitlinks are read with git itself and kept while the index file
 * stands unchanged and its stamp is past its clock's tick, and the
 * stamp is read only once the file is written out, so that no write
 * can pass under it (`stampOf`), since
 * listing a large index takes seconds, and pi has one loop: a git pi
 * runs and waits for has them read ahead, off that loop (`keptAhead`),
 * so the look that follows finds them kept. What
 * stands at each folder is looked at every time, since a command can
 * fill one in without touching the index.
 */

import { spawn, spawnSync } from "node:child_process";
import {
	closeSync,
	constants,
	fstatSync,
	fsyncSync,
	lstatSync,
	openSync,
	readdirSync,
	realpathSync,
} from "node:fs";
import { open } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { readPlainSaying } from "../../core/work/plain-file.ts";
import { errnoOf } from "../files/errno.ts";

/**
 * The paths an index names as gitlinks, for the repository `naming`
 * names to git, or nothing when they couldn't be read. With them, each
 * ending in a slash as no gitlink's path does, come the folders a
 * sparse index keeps closed.
 */
export type Gitlinks = (
	naming: readonly string[],
	gitDir: string,
) => readonly string[] | undefined;

/**
 * What git is told where an index keeps folders closed: to leave each
 * closed whatever stands at it in the working tree. Git otherwise
 * opens a closed folder that stands there, reading every tree under
 * every closed folder, and enters a repository a tree names inside it:
 * one put there after the look, where an index a command wrote keeps
 * a folder closed whose tree names a gitlink (lab 15 on git 2.56.1;
 * council 000009 on #2679, F1, F10, F15, F18). The listing is told it
 * too, so what stands in the folder git takes for its working tree,
 * pi's own for a checkout, opens nothing (F7, F17).
 */
export const KEPT_CLOSED = [
	"-c",
	"sparse.expectFilesOutsideOfPatterns=true",
] as const;

/** How long the reading of an index may take. */
const LISTING_MS = 60_000;

/**
 * Git's listing of an index, cut to its gitlinks before it reaches pi:
 * an index of millions of entries is hundreds of megabytes otherwise.
 * Git ends each entry with a NUL and spells its name as it is, so the
 * two are swapped for grep to read an entry as a line, a newline in a
 * name arriving as a NUL, which grep is told to take as text. A git
 * that fails says so on a line no entry can be, since each starts with
 * its mode.
 *
 * A sparse index is listed as it stands, a folder it keeps closed as
 * one entry. Opening them has git read every tree under each, which in
 * a World tree on optimus, whose trees aren't all on disk, hadn't
 * ended after two minutes where this takes a twentieth of a second
 * (85PKB2's measure, 3 December).
 */
const LISTING = `{ git "$@" || printf 'FAILED\\0'; } | LC_ALL=C tr '\\0\\n' '\\n\\0' | LC_ALL=C grep -a -e '^160000 ' -e '^040000 ' -e '^FAILED$'`;

/** Bytes as the text they spell, or nothing where they spell none. */
function textOf(bytes: Uint8Array): string | undefined {
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	} catch {
		return undefined;
	}
}

/**
 * Git's own listing, with this process's environment: the whole index
 * by names from the top, whatever folder pi stands in.
 */
const listed: Gitlinks = (naming) => {
	const ran = spawnSync("sh", listing(naming), {
		timeout: LISTING_MS,
		stdio: ["ignore", "pipe", "ignore"],
	});
	return linksOf(ran.status, ran.stdout);
};

/** The shell's words for the listing of the repository `naming` names. */
const listing = (naming: readonly string[]) => [
	"-c",
	LISTING,
	"pi-gitlinks",
	"--no-pager",
	"-c",
	"core.fsmonitor=false",
	...KEPT_CLOSED,
	...naming,
	"ls-files",
	"--sparse",
	"--stage",
	"--full-name",
	"-z",
	"--",
	":/",
];

/**
 * The most a listing made ahead may write: what the synchronous one's
 * buffer holds, so an index naming more gitlinks than that gets the
 * one answer from both, none.
 */
const LISTING_BYTES = 1024 * 1024;

/**
 * The same listing made off pi's loop, or nothing when it couldn't be:
 * it failed, wrote more than {@link LISTING_BYTES}, or ran past
 * {@link LISTING_MS}. The shell runs in a process group of its own,
 * which is ended whole: its own end would leave git and the filters
 * running and holding the pipe this waits on (council 000006 on #2675,
 * F1, F14, F15, F21).
 */
function listedAhead(
	naming: readonly string[],
): Promise<readonly string[] | undefined> {
	return new Promise((resolve) => {
		const chunks: Buffer[] = [];
		let size = 0;
		const child = spawn("sh", listing(naming), {
			detached: true,
			stdio: ["ignore", "pipe", "ignore"],
		});
		const end = (links: readonly string[] | undefined) => {
			clearTimeout(clock);
			resolve(links);
		};
		const stop = () => {
			try {
				if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
			} catch {
				// Gone already.
			}
			end(undefined);
		};
		const clock = setTimeout(stop, LISTING_MS);
		// No pipe where the shell couldn't start: `error` says so.
		child.stdout?.on("data", (chunk: Buffer) => {
			size += chunk.length;
			if (size > LISTING_BYTES) stop();
			else chunks.push(chunk);
		});
		child.on("error", () => end(undefined));
		child.on("close", (status) => end(linksOf(status, Buffer.concat(chunks))));
	});
}

/** The gitlinks a listing that ended with `status` wrote as `stdout`. */
function linksOf(
	status: number | null,
	stdout: Uint8Array,
): readonly string[] | undefined {
	// grep answers 1 when no line matched: git ran and named none.
	if (status === 1) return [];
	if (status !== 0) return undefined;
	// A name that isn't text can't be looked for as git will look for it.
	const text = textOf(stdout);
	if (text === undefined) return undefined;
	const paths: string[] = [];
	for (const line of text.split("\n")) {
		if (line === "") continue;
		const tab = line.indexOf("\t");
		if (tab < 0) return undefined;
		const path = line.slice(tab + 1).replaceAll("\0", "\n");
		// The mode says which it is, and the slash says it on: an index a
		// command wrote can name a gitlink with one, which git never does.
		if (line.startsWith("040000 ") !== closed(path)) return undefined;
		paths.push(path);
	}
	return paths;
}

/** How many indexes' gitlinks are kept, the oldest read going first. */
const KEPT = 256;

/** The gitlinks last read from each index, with the index file as it stood. */
const kept = new Map<string, { stamp: string; links: readonly string[] }>();

/**
 * How an index is opened to be stamped: itself, never what a link
 * leads to, and never waited for, as a pipe put in its place would be.
 */
const STAMPED =
	constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

/**
 * The index file as it stands, which a write of any kind changes;
 * `absent` where there is none, and nothing where what stands there
 * isn't a plain file or can't be looked at: git reads an index through
 * a link, and a link's own stamp says nothing of what it leads to.
 *
 * The file is written out to disk first. A write through a shared
 * mapping changes a file's times only when it first dirties a page: a
 * command that dirtied the index's pages before a look could change
 * what they hold afterwards, for as long as the kernel left them
 * unwritten, under the stamp the look had read (lab on ext4, 3
 * December; council 000006 on #2675, F17). Writing the file out has
 * the next write to any page change the times again, so a stamp read
 * after it, whose change time lies before `now`, taken before the
 * call, stands for what the file holds until it changes.
 */
function stampOf(index: string, now: number): Stamp | undefined {
	let file: number;
	try {
		file = openSync(index, STAMPED);
	} catch (error) {
		const code = errnoOf(error);
		return code === "ENOENT" || code === "ENOTDIR"
			? { says: "absent", settled: false }
			: undefined;
	}
	try {
		fsyncSync(file);
		const found = fstatSync(file, { bigint: true });
		if (!found.isFile()) return undefined;
		return {
			says: `${found.dev}:${found.ino}:${found.size}:${found.mtimeNs}:${found.ctimeNs}`,
			settled:
				BigInt(Math.floor(now)) * 1_000_000n - found.ctimeNs > SETTLED_NS,
		};
	} catch {
		return undefined;
	} finally {
		closeSync(file);
	}
}

/**
 * Has the index file written out off pi's loop, which for a large one
 * just written takes as long as the write, so the look's own stamp
 * finds nothing left to write. What stands there is the look's to say.
 */
async function writtenOut(index: string): Promise<void> {
	try {
		const file = await open(index, STAMPED);
		try {
			await file.sync();
		} finally {
			await file.close();
		}
	} catch {
		// Absent, a link or no plain file: `stampOf` says which.
	}
}

/**
 * An index file's stamp, and whether it is old enough to stand for
 * what the file holds: a file written twice inside one tick of its
 * filesystem's clock, in place and to the same size, keeps its stamp.
 * Once the clock has passed the tick a stamp was made in, any later
 * write makes another, so only a stamp older than {@link SETTLED_NS}
 * at the look names one reading (council 000002 on #2670, F9). The
 * change time is the one read, which a command can't set.
 */
interface Stamp {
	readonly says: string;
	readonly settled: boolean;
}

/**
 * How old a stamp must be before a reading is kept under it: a tenth
 * of a second. The filesystems pi's repositories live on (ext4, xfs,
 * btrfs, zfs, apfs) tick every hundredth or finer, and a longer wait
 * would have a large index listed twice after each write.
 */
const SETTLED_NS = 100_000_000n;

/**
 * Whether the index in `gitDir` may keep its entries in a file beside
 * it (a split index), which the index file's stamp says nothing of.
 */
function split(gitDir: string): boolean {
	try {
		return readdirSync(gitDir).some((name) => name.startsWith("sharedindex."));
	} catch {
		return true;
	}
}

/** Whether anything stands at `path`, read as nothing only where nothing can. */
function stands(path: string): boolean {
	try {
		lstatSync(path);
		return true;
	} catch (error) {
		const code = errnoOf(error);
		return code !== "ENOENT" && code !== "ENOTDIR";
	}
}

/** Whether `path` is a folder a sparse index keeps closed, as a listing names one. */
const closed = (path: string) => path.endsWith("/");

/**
 * The gitlinks of the index in `gitDir`, whose working folder is
 * `top`, or nothing when they can't be read.
 *
 * A sparse index keeps a folder closed as one entry, and what git
 * wrote that way holds no gitlink. A command can write an index of its
 * own, though, whose closed folder's tree names one, and git opens a
 * closed folder once it stands in the working tree. So the first
 * closed folder that stands there is answered as `shut`, at each look:
 * what git would find inside can't be read without opening every
 * closed folder, and a git told to leave it closed would pass over
 * what the person changed there. Where none stands, the answer says
 * whether any is `closed`, for git to be told to open none
 * ({@link KEPT_CLOSED}).
 */
function gitlinksOf(
	top: string,
	gitDir: string,
	naming: readonly string[],
	list: Gitlinks,
	now: number,
):
	| { readonly links: readonly string[]; readonly closed: boolean }
	| { readonly shut: string }
	| undefined {
	const listed = asStands(gitDir, naming, list, now);
	if (listed === undefined) return undefined;
	if (!listed.some(closed)) return { links: listed, closed: false };
	const shut = listed.find((path) => closed(path) && stands(join(top, path)));
	if (shut !== undefined) return { shut: shut.slice(0, -1) };
	return { links: listed.filter((path) => !closed(path)), closed: true };
}

/**
 * What the index in `gitDir` lists as it stands, read again only when
 * the index file has changed, or nothing when it can't be read.
 */
function asStands(
	gitDir: string,
	naming: readonly string[],
	list: Gitlinks,
	now: number,
): readonly string[] | undefined {
	const index = join(gitDir, "index");
	const stamp = stampOf(index, now);
	if (stamp === undefined) return undefined;
	// No index holds no entry, and git would make one to list it.
	if (stamp.says === "absent") return [];
	if (split(gitDir)) return list(naming, gitDir);
	const last = kept.get(index);
	if (last?.stamp === stamp.says) return last.links;
	const links = list(naming, gitDir);
	if (links === undefined) return undefined;
	kept.delete(index);
	if (stamp.settled) keep(index, stamp.says, links);
	return links;
}

/** Keeps `links` as what the index file at `index` held under `stamp`. */
function keep(index: string, stamp: string, links: readonly string[]): void {
	kept.delete(index);
	kept.set(index, { stamp, links });
	const oldest = kept.keys().next().value;
	if (kept.size > KEPT && oldest !== undefined) kept.delete(oldest);
}

/**
 * The size an index is read ahead from, 4 MiB: the look lists a
 * smaller one in a few milliseconds, less than a reading ahead costs
 * the git that waits for it. World's index on a cloud room is hundreds
 * of megabytes and took over a second; on optimus it is 1.5 MB
 * (council 000006 on #2675, F4, F13, F19, F23).
 */
const LARGE = 4 * 1024 * 1024;

/** Whether the index file at `index` is large enough to read ahead. */
function large(index: string): boolean {
	try {
		const found = lstatSync(index);
		return found.isFile() && found.size >= LARGE;
	} catch {
		return false;
	}
}

/** The readings ahead under way, by index file, which gits asked together share. */
const reading = new Map<string, Promise<boolean>>();

/**
 * Reads the gitlinks of the index in `gitDir` off pi's loop and keeps
 * them, so a look that follows while the index stands unchanged lists
 * nothing itself. Whether they were kept: where they weren't, since
 * the index is small, split, isn't a plain file or couldn't be listed,
 * the look reads it as it always did. A stamp its clock hasn't ticked
 * past is waited out first, as one is just after pi's own git wrote
 * the index. Gits asked together wait on one reading (F2, F22).
 */
export function keptAhead(
	gitDir: string,
	naming: readonly string[],
): Promise<boolean> {
	const index = join(gitDir, "index");
	if (!large(index)) return Promise.resolve(false);
	const under = reading.get(index);
	if (under !== undefined) return under;
	const made = readAhead(index, gitDir, naming).finally(() =>
		reading.delete(index),
	);
	reading.set(index, made);
	return made;
}

/** The reading {@link keptAhead} makes of one large index. */
async function readAhead(
	index: string,
	gitDir: string,
	naming: readonly string[],
): Promise<boolean> {
	await writtenOut(index);
	let stamp = stampOf(index, Date.now());
	if (stamp !== undefined && stamp.says !== "absent" && !stamp.settled) {
		await wait(Number(SETTLED_NS / 1_000_000n) + 20);
		stamp = stampOf(index, Date.now());
	}
	if (stamp === undefined || !stamp.settled || split(gitDir)) return false;
	if (kept.get(index)?.stamp === stamp.says) return true;
	const links = await listedAhead(naming);
	if (links === undefined) return false;
	// Kept only where the index still stands as it was stamped: the look
	// would pass over any other, and it would push out one worth keeping.
	if (stampOf(index, Date.now())?.says !== stamp.says) return false;
	keep(index, stamp.says, links);
	return true;
}

/** Whether `path` lies inside `folder`, neither's links followed. */
function inside(path: string, folder: string): boolean {
	const between = relative(folder, path);
	return !(
		between === "" ||
		between === ".." ||
		between.startsWith(`..${sep}`) ||
		isAbsolute(between)
	);
}

/** The most of a `.git` file that is read: git's own paths are shorter. */
const GITFILE_MOST = 4096;

/**
 * Where the `.git` file in `folder` leads git, links followed as the
 * system follows them, or nothing where it isn't in the one shape git
 * writes: `gitdir: `, a path of text, and at most a newline. Git takes
 * the path as it is spelled, a leading space included, and a `..` in
 * it after whatever link comes before, so nothing here trims or
 * shortens it.
 */
function ledTo(folder: string): string | undefined {
	const read = readPlainSaying(join(folder, ".git"), GITFILE_MOST, "latin1");
	if (read.kind !== "plain" || read.text.length >= GITFILE_MOST) {
		return undefined;
	}
	const spelled = /^gitdir: ([^\n\r\0]+)\n?$/.exec(read.text)?.[1];
	if (spelled === undefined) return undefined;
	const named = textOf(Buffer.from(spelled, "latin1"));
	if (named === undefined) return undefined;
	try {
		return realpathSync.native(
			named.startsWith("/") ? named : `${folder}/${named}`,
		);
	} catch {
		return undefined;
	}
}

/**
 * What stands at a gitlink's folder: nothing git would enter, a
 * submodule whose git folder lies in `modules`, or anything else.
 */
function standsAt(
	folder: string,
	modules: string | undefined,
): "empty" | "other" | { readonly gitDir: string } {
	const dotGit = join(folder, ".git");
	let file: boolean;
	try {
		file = lstatSync(dotGit).isFile();
	} catch (error) {
		const code = errnoOf(error);
		// Only a folder that isn't there, or holds no .git, is empty: one
		// that can't be looked at is not known to be.
		return code === "ENOENT" || code === "ENOTDIR" ? "empty" : "other";
	}
	if (!file || modules === undefined) return "other";
	const gitDir = ledTo(folder);
	return gitDir !== undefined && inside(gitDir, modules) ? { gitDir } : "other";
}

/** How many submodules are read before git is refused rather than read on. */
const MOST = 256;

/** A path that reads the same in a sentence as on disk. */
const PLAIN = /^[A-Za-z0-9_.@+/-]+$/;

/** What git is told where it enters no repository inside this one. */
export const NOT_ENTERED = [
	"-c",
	"diff.ignoreSubmodules=dirty",
	"-c",
	"submodule.recurse=false",
	"-c",
	"fetch.recurseSubmodules=false",
	"-c",
	"push.recurseSubmodules=no",
] as const;

/** Git's options that take the word after them as their value. */
const TAKES_A_WORD = new Set([
	"-C",
	"-c",
	"--git-dir",
	"--work-tree",
	"--namespace",
	"--config-env",
	"--attr-source",
]);

/** The commands whose every word after the options is a pathspec. */
const TAKES_ONLY_PATHS = new Set(["add", "status"]);

/** The commands that take, as an option, what `.gitmodules` can't outrank. */
const TAKES_THE_OPTION = new Set([
	"status",
	"diff",
	"diff-index",
	"diff-files",
]);

/** An `add`'s options that have it take the whole tree with no pathspec. */
const ADDS_ALL =
	/^(--all|--update|--no-ignore-removal|-[a-zA-Z]*[Au][a-zA-Z]*)$/;

/**
 * Whether an `add`'s words after it, `rest`, say what to add. One that
 * says nothing adds nothing, and a pathspec leaving folders out would
 * turn it into one adding everything else (85PKB2 on #2670). It reads
 * the spellings pi's own callers use; an add spelled another way, an
 * abbreviated `--al` or a pathspec file, runs as it was asked, with no
 * folder left out, rather than as one it never was.
 */
function saysWhat(rest: readonly string[]): boolean {
	const end = rest.indexOf("--");
	const options = end < 0 ? rest : rest.slice(0, end);
	return (
		(end >= 0 && end < rest.length - 1) ||
		options.some((word) => !word.startsWith("-") || ADDS_ALL.test(word))
	);
}

/** Where git's command stands in `args`, past git's own options. */
function commandAt(args: readonly string[]): number {
	let at = 0;
	while (at < args.length && args[at]?.startsWith("-")) {
		at += TAKES_A_WORD.has(args[at] ?? "") ? 2 : 1;
	}
	return at;
}

/**
 * Whether `word` says the long option `option` as git reads one: in
 * full or cut short, with or without a value. Git takes any start of
 * an option that could be no other, so every start counts here, one
 * git itself would refuse as unclear among them.
 */
function says(word: string, option: string): boolean {
	const [name = ""] = word.split("=");
	return name.length > 2 && option.startsWith(name);
}

/**
 * Whether `args` ask git for a command that enters every submodule
 * whatever it is told: a `describe` that looks for changes, a `stash`
 * that reads or writes the working tree, and any command asked to
 * stash that tree first, as a rebase or a pull can be. None takes the
 * option or a pathspec that keeps the others out, and a `.gitmodules`
 * outranks the setting (council 000005 on #2673, F4, F5, F18, F22).
 */
export function entersRegardless(args: readonly string[]): boolean {
	const at = commandAt(args);
	const rest = args.slice(at + 1);
	const end = rest.indexOf("--");
	const options = end < 0 ? rest : rest.slice(0, end);
	if (STASHES_FIRST.has(args[at] ?? "")) {
		return options.some((word) => says(word, "--autostash"));
	}
	if (args[at] === "describe") {
		return options.some(
			(word) => says(word, "--dirty") || says(word, "--broken"),
		);
	}
	if (args[at] !== "stash") return false;
	// Only the word straight after `stash` names what it does: any other
	// start, an option among them, has git stash the working tree.
	const [what] = rest;
	return what === undefined || !STASH_READS_NO_TREE.has(what);
}

/** The commands that stash the working tree first when asked to. */
const STASHES_FIRST = new Set(["rebase", "pull", "merge"]);

/** The `stash` commands that look at no working tree. */
const STASH_READS_NO_TREE = new Set(["list", "show", "drop", "clear"]);

/**
 * What git is told besides, where a submodule's folder stands empty:
 * to stash no working tree before a rebase or a merge, whatever the
 * person's own settings say, since the stash enters every submodule.
 */
export const NOT_STASHED = [
	"-c",
	"rebase.autoStash=false",
	"-c",
	"merge.autoStash=false",
] as const;

/**
 * A caller's own word on what a submodule's folder holds, which pi's
 * replaces: said in full, cut short, or turned off.
 */
const ON_SUBMODULES = /^--(no-)?ignore-su[a-z]*(=|$)/;

/**
 * `args` as git is given them so it stays out of what stood empty at
 * the look: a `status`, or an `add` that says what to add, leaves out
 * each of `empty`, folders from the repository's top, named from the
 * top and as spelled, whatever folder git runs in; and where git
 * enters no submodule at all (`entered` false), the commands that take
 * the option are told to pass by what a submodule's folder holds. An
 * `add` leaves out each of `holding` too, the repository's own
 * submodules that hold an empty folder: it takes no option, and the
 * git it starts in one enters what that submodule's `.gitmodules`
 * says to (council 000005 on #2673, F17). Any other command's are as
 * they were.
 */
export function keptOut(
	args: readonly string[],
	empty: readonly string[],
	entered: boolean,
	holding: readonly string[] = [],
): readonly string[] {
	const at = commandAt(args);
	const command = args[at] ?? "";
	const told =
		!entered && TAKES_THE_OPTION.has(command)
			? [
					...args.slice(0, at + 1),
					"--ignore-submodules=dirty",
					// Git takes the last one said, so a caller's own goes: one
					// asking for `none` would have git enter each after all.
					...args
						.slice(at + 1)
						.filter(
							(word, i, rest) =>
								!ON_SUBMODULES.test(word) || rest.slice(0, i).includes("--"),
						),
				]
			: args;
	const left = command === "add" ? [...empty, ...holding] : empty;
	if (!TAKES_ONLY_PATHS.has(command) || left.length === 0) return told;
	if (command === "add" && !saysWhat(args.slice(at + 1))) return told;
	const out = left.map((path) => `:(exclude,literal,top)${path}`);
	return told.includes("--", at) ? [...told, ...out] : [...told, "--", ...out];
}

/** The repository pi's git is about to run in. */
export interface Outer {
	/** Its working folder, which a refusal names. */
	readonly top: string;
	/** The git folder holding its index. */
	readonly gitDir: string;
	/** What names it to git. */
	readonly naming: readonly string[];
	/**
	 * The `modules` folder the fence keeps read-only, as it really is,
	 * where a submodule's git folder may lie; nothing where the fence
	 * keeps none for this repository.
	 */
	readonly modules?: string;
	/** Whether a submodule the person absorbs would lie in `modules`. */
	readonly absorbs?: boolean;
}

/**
 * Whether git may enter the submodules of `outer`, each one read as
 * the fence keeps it, and the folders its own index names that stood
 * empty; or why git won't run there: a repository inside it that a
 * command could have made, or an index that can't be read.
 *
 * Git enters them only where no submodule's folder stands empty at any
 * depth (`unfilled`): a command can fill an empty one with a
 * repository of its own after this look, and a git that enters one
 * submodule enters that one too, from the outer repository or from a
 * submodule that holds it, where no pathspec of the outer one reaches
 * (council 000002 on #2670, F14, F25, F32). Where one stands empty
 * git is told to enter none, so what a kept submodule's folder holds
 * goes unread there.
 */
export function nestedGits(
	outer: Outer,
	list: Gitlinks = listed,
	now: () => number = Date.now,
):
	| {
			readonly entered: boolean;
			readonly empty: readonly string[];
			readonly unfilled: boolean;
			/**
			 * The repository's own submodules that hold, at any depth, a
			 * folder that stands empty: an `add` starts a git in each, and
			 * that one enters what is put in the folder after this look.
			 */
			readonly holding: readonly string[];
			/** Whether an index read keeps a folder closed. */
			readonly closed?: true;
	  }
	| { readonly refused: string; readonly curable?: true } {
	const { top, modules } = outer;
	const unread = {
		refused: `${top}'s index couldn't be read for the repositories inside it: it isn't one plain file, git failed to list it, or it names a folder in a way that isn't text. So git won't run there for pi outside the sandbox: git would start in each, with settings a sandboxed command can write.`,
	};
	const waiting: {
		at: string;
		gitDir: string;
		naming: readonly string[];
		under: string;
		/** The repository's own submodule this one is, or lies in. */
		within?: string;
	}[] = [{ at: top, gitDir: outer.gitDir, naming: outer.naming, under: "" }];
	let read = 0;
	let unfilled = false;
	let keepsClosed = false;
	const empty: string[] = [];
	const holding = new Set<string>();
	for (let next = waiting.shift(); next; next = waiting.shift()) {
		const links = gitlinksOf(next.at, next.gitDir, next.naming, list, now());
		if (links === undefined) return unread;
		if ("shut" in links) {
			const path = join(next.under, links.shut);
			const where = PLAIN.test(path) ? ` at ${path}` : "";
			return {
				curable: true,
				refused: `${top} holds a folder its sparse index keeps closed${where}. Git left to open it reads every closed folder's trees and enters any repository one names inside, and git told to leave it closed passes over what changed there. So git won't run there for pi outside the sandbox. Remove that folder, or open it (\`git sparse-checkout add\`).`,
			};
		}
		if (links.closed) keepsClosed = true;
		for (const link of links.links) {
			const folder = join(next.at, link);
			const found = standsAt(folder, modules);
			if (found === "empty") {
				unfilled = true;
				if (next.within === undefined) empty.push(link);
				else holding.add(next.within);
				continue;
			}
			const path = join(next.under, link);
			if (found !== "other" && ++read > MOST) {
				return {
					refused: `${top} holds more than ${MOST} submodules, more than are read before git runs, so git won't run there for pi outside the sandbox.`,
				};
			}
			if (found === "other") {
				const where = PLAIN.test(path) ? ` at ${path}` : "";
				const absorb = outer.absorbs
					? " A submodule of your own is taken once its git folder lies in the repository's (`git submodule absorbgitdirs`, outside the sandbox)."
					: " A submodule of your own isn't taken here, where the git folder it would lie in is a sandboxed command's to write: work on it in a checkout whose git folder the sandbox keeps read-only.";
				return {
					curable: true,
					refused: `${top} holds a repository of its own${where}, in a folder its index names as a submodule, so git would start there too, with settings and hooks a sandboxed command can write, and pi runs git outside the sandbox. Remove that folder's .git, or take the folder out of the index (\`git rm --cached\`).${absorb}`,
				};
			}
			waiting.push({
				at: folder,
				gitDir: found.gitDir,
				naming: [`--git-dir=${found.gitDir}`],
				under: path,
				within: next.within ?? link,
			});
		}
	}
	return {
		entered: read > 0 && !unfilled,
		empty,
		unfilled,
		holding: [...holding],
		...(keepsClosed ? { closed: true as const } : {}),
	};
}
