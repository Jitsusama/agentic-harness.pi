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
 * Where nothing is entered, git is also told not to go looking
 * (`NOT_ENTERED`), which covers a repository put there between this
 * reading and git's start for the commands those settings reach. They
 * don't reach `add`, so an `add` is told to leave out each gitlink's
 * folder that stood empty (`leavingOut`): nothing of the outer
 * repository's is in one, and git then never looks there.
 *
 * The gitlinks are read with git itself and kept while the index file
 * stands unchanged, since listing a large index takes seconds; what
 * stands at each folder is looked at every time, since a command can
 * fill one in without touching the index.
 */

import { spawnSync } from "node:child_process";
import { lstatSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { readPlain } from "../../core/work/plain-file.ts";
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
 * A git that fails says so on a line no entry can be, since each starts
 * with its mode.
 */
const LISTING = `{ git "$@" || echo FAILED; } | LC_ALL=C grep -e '^160000 ' -e '^FAILED$'`;

/** Git's own listing, with this process's environment. */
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
			"-c",
			"core.quotepath=false",
			...naming,
			"ls-files",
			"--stage",
		],
		{
			encoding: "utf8",
			timeout: LISTING_MS,
			stdio: ["ignore", "pipe", "ignore"],
		},
	);
	// grep answers 1 when no line matched: git ran and named none.
	if (ran.status === 1) return [];
	if (ran.status !== 0) return undefined;
	const paths: string[] = [];
	for (const line of ran.stdout.split("\n")) {
		if (line === "") continue;
		const tab = line.indexOf("\t");
		// A name git quotes, one holding a newline or a quote, isn't read
		// back here, so the index counts as unread.
		if (tab < 0 || line[tab + 1] === '"') return undefined;
		paths.push(line.slice(tab + 1));
	}
	return paths;
};

/** How many indexes' gitlinks are kept, the oldest read going first. */
const KEPT = 256;

/** The gitlinks last read from each index, with the index file as it stood. */
const kept = new Map<string, { stamp: string; links: readonly string[] }>();

/** The index file as it stands: a write of any kind changes this. */
function stampOf(index: string): string {
	try {
		const found = lstatSync(index, { bigint: true });
		return `${found.dev}:${found.ino}:${found.size}:${found.mtimeNs}:${found.ctimeNs}`;
	} catch {
		return "absent";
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
	// No index holds no entry, and git would make one to list it.
	if (stamp === "absent") return [];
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
	const named = /^gitdir: (.+)$/m.exec(readPlain(dotGit) ?? "")?.[1];
	if (!named) return "other";
	try {
		const gitDir = realpathSync(resolve(folder, named.trim()));
		return inside(gitDir, modules) ? { gitDir } : "other";
	} catch {
		return "other";
	}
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
const TAKES_A_WORD = new Set(["-C", "-c"]);

/**
 * `args` with each of `empty`, folders from the repository's top, left
 * out of what an `add` looks at; any other command's as they are. Each
 * is named from the top and as it is spelled, whatever folder git runs
 * in and whatever the name holds.
 */
export function leavingOut(
	args: readonly string[],
	empty: readonly string[],
): readonly string[] {
	let at = 0;
	while (at < args.length && args[at]?.startsWith("-")) {
		at += TAKES_A_WORD.has(args[at] ?? "") ? 2 : 1;
	}
	if (args[at] !== "add" || empty.length === 0) return args;
	const out = empty.map((path) => `:(exclude,literal,top)${path}`);
	return args.includes("--", at) ? [...args, ...out] : [...args, "--", ...out];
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
	| { readonly refused: string } {
	const { top, modules } = outer;
	const unread = {
		refused: `${top}'s index couldn't be read for the repositories inside it, or names one in a way git quotes, so git won't run there for pi outside the sandbox: git would start in each, with settings a sandboxed command can write.`,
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
