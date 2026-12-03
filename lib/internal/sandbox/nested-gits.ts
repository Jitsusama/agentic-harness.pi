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
 * repository there between them. That is narrowed, not closed. Where
 * nothing is entered git is told not to go looking (`NOT_ENTERED`); a
 * `.gitmodules` in the working folder outranks that setting, so the
 * commands that take it as an option are given the option, and an
 * `add` or a `status` is told to leave out each gitlink's folder that
 * stood empty (`keptOut`): nothing of the outer repository's is in
 * one, and git then never looks there. `describe --dirty` and `stash`
 * take neither.
 *
 * The gitlinks are read with git itself and kept while the index file
 * stands unchanged, since listing a large index takes seconds; what
 * stands at each folder is looked at every time, since a command can
 * fill one in without touching the index.
 */

import { spawnSync } from "node:child_process";
import { lstatSync, readdirSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { readPlainSaying } from "../../core/work/plain-file.ts";
import { errnoOf } from "../files/errno.ts";

/**
 * The paths an index names as gitlinks, for the repository `naming`
 * names to git, or nothing when they couldn't be read.
 */
export type Gitlinks = (
	naming: readonly string[],
) => readonly string[] | undefined;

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
 */
const LISTING = `{ git "$@" || printf 'FAILED\\0'; } | LC_ALL=C tr '\\0\\n' '\\n\\0' | LC_ALL=C grep -a -e '^160000 ' -e '^FAILED$'`;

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
	const ran = spawnSync(
		"sh",
		[
			"-c",
			LISTING,
			"pi-gitlinks",
			"--no-pager",
			"-c",
			"core.fsmonitor=false",
			...naming,
			"ls-files",
			"--stage",
			"--full-name",
			"-z",
			"--",
			":/",
		],
		{ timeout: LISTING_MS, stdio: ["ignore", "pipe", "ignore"] },
	);
	// grep answers 1 when no line matched: git ran and named none.
	if (ran.status === 1) return [];
	if (ran.status !== 0) return undefined;
	// A name that isn't text can't be looked for as git will look for it.
	const text = textOf(ran.stdout);
	if (text === undefined) return undefined;
	const paths: string[] = [];
	for (const line of text.split("\n")) {
		if (line === "") continue;
		const tab = line.indexOf("\t");
		if (tab < 0) return undefined;
		paths.push(line.slice(tab + 1).replaceAll("\0", "\n"));
	}
	return paths;
};

/** How many indexes' gitlinks are kept, the oldest read going first. */
const KEPT = 256;

/** The gitlinks last read from each index, with the index file as it stood. */
const kept = new Map<string, { stamp: string; links: readonly string[] }>();

/**
 * The index file as it stands, which a write of any kind changes;
 * `absent` where there is none, and nothing where what stands there
 * isn't a plain file or can't be looked at: git reads an index through
 * a link, and a link's own stamp says nothing of what it leads to.
 */
function stampOf(index: string): string | undefined {
	try {
		const found = lstatSync(index, { bigint: true });
		if (!found.isFile()) return undefined;
		return `${found.dev}:${found.ino}:${found.size}:${found.mtimeNs}:${found.ctimeNs}`;
	} catch (error) {
		const code = errnoOf(error);
		return code === "ENOENT" || code === "ENOTDIR" ? "absent" : undefined;
	}
}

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

/**
 * The gitlinks of the index in `gitDir`, read again only when the index
 * file has changed, or nothing when they can't be read.
 */
function gitlinksOf(
	gitDir: string,
	naming: readonly string[],
	list: Gitlinks,
): readonly string[] | undefined {
	const index = join(gitDir, "index");
	const stamp = stampOf(index);
	if (stamp === undefined) return undefined;
	// No index holds no entry, and git would make one to list it.
	if (stamp === "absent") return [];
	if (split(gitDir)) return list(naming);
	const last = kept.get(index);
	if (last?.stamp === stamp) return last.links;
	const links = list(naming);
	if (links === undefined) return undefined;
	kept.delete(index);
	kept.set(index, { stamp, links });
	const oldest = kept.keys().next().value;
	if (kept.size > KEPT && oldest !== undefined) kept.delete(oldest);
	return links;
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

/** The command `args` asks git for, or nothing where they name none. */
export function commandOf(args: readonly string[]): string | undefined {
	return args[commandAt(args)];
}

/**
 * `args` as git is given them so it stays out of what stood empty at
 * the look: a `status`, or an `add` that says what to add, leaves out
 * each of `empty`, folders from the repository's top, named from the
 * top and as spelled, whatever folder git runs in; and where git
 * enters no submodule at all (`entered` false), the commands that take
 * the option are told to pass by what a submodule's folder holds. Any
 * other command's are as they were.
 */
export function keptOut(
	args: readonly string[],
	empty: readonly string[],
	entered: boolean,
): readonly string[] {
	const at = commandAt(args);
	const command = args[at] ?? "";
	const told =
		!entered && TAKES_THE_OPTION.has(command)
			? [
					...args.slice(0, at + 1),
					"--ignore-submodules=dirty",
					...args.slice(at + 1),
				]
			: args;
	if (!TAKES_ONLY_PATHS.has(command) || empty.length === 0) return told;
	if (command === "add" && !saysWhat(args.slice(at + 1))) return told;
	const out = empty.map((path) => `:(exclude,literal,top)${path}`);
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
 * Whether git would enter a submodule in `outer`, each one read as the
 * fence keeps it, and the folders its own index names that stood
 * empty; or why git won't run there: a repository inside it that a
 * command could have made, or an index that can't be read.
 */
export function nestedGits(
	outer: Outer,
	list: Gitlinks = listed,
):
	| { readonly entered: boolean; readonly empty: readonly string[] }
	| { readonly refused: string; readonly curable?: true } {
	const { top, modules } = outer;
	const unread = {
		refused: `${top}'s index couldn't be read for the repositories inside it: it isn't one plain file, git failed to list it, or it names a folder in a way that isn't text. So git won't run there for pi outside the sandbox: git would start in each, with settings a sandboxed command can write.`,
	};
	const waiting = [
		{ at: top, gitDir: outer.gitDir, naming: outer.naming, under: "" },
	];
	let read = 0;
	const empty: string[] = [];
	for (let next = waiting.shift(); next; next = waiting.shift()) {
		const links = gitlinksOf(next.gitDir, next.naming, list);
		if (links === undefined) return unread;
		for (const link of links) {
			const folder = join(next.at, link);
			const found = standsAt(folder, modules);
			if (found === "empty") {
				if (next.at === top) empty.push(link);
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
					: "";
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
			});
		}
	}
	return { entered: read > 0, empty };
}
