/**
 * A checkout's HEAD commit, read from the files git keeps it in.
 *
 * Saying which code runs used to ask `git rev-parse HEAD`, and every
 * child process a hosted conversation starts is forked from the host's
 * one loop, which every other conversation waits on: 459 ms of one turn
 * in a soak of twelve (13 November). HEAD is a file naming a commit or a
 * ref, and a ref is a file of its own or a line of `packed-refs`, so
 * reading them answers the same without a child. A checkout these
 * files can't answer for, such as one keeping its refs in a reftable,
 * reads as nothing, and the caller may ask git.
 */

import { readFileSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";

/** A full commit name, as HEAD, a ref file or packed-refs writes it. */
export const COMMIT = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

/** How many refs naming refs to follow before giving up. */
const MOST_HOPS = 5;

/** The commit `root`'s HEAD names, or nothing when its files can't say. */
export function headFromFiles(root: string): string | undefined {
	const gitDir = gitDirOf(root);
	if (gitDir === undefined) return undefined;
	const commonDir = commonDirOf(gitDir);
	let said = read(join(gitDir, "HEAD"));
	for (let hop = 0; hop < MOST_HOPS && said !== undefined; hop++) {
		if (COMMIT.test(said)) return said;
		const ref = /^ref: (\S+)$/.exec(said)?.[1];
		if (ref === undefined) return undefined;
		said = refIn(gitDir, commonDir, ref);
	}
	return undefined;
}

/**
 * The commit `root`'s branch's upstream names, as of the last fetch,
 * read from HEAD, the branch's settings and the remote's ref; nothing
 * when those files can't say, or the branch has no upstream.
 */
export function upstreamFromFiles(root: string): string | undefined {
	const gitDir = gitDirOf(root);
	if (gitDir === undefined) return undefined;
	const commonDir = commonDirOf(gitDir);
	const branch = /^ref: refs\/heads\/(\S+)$/.exec(
		read(join(gitDir, "HEAD")) ?? "",
	)?.[1];
	if (branch === undefined) return undefined;
	const settings = branchSettings(read(join(commonDir, "config")), branch);
	const remote = settings.get("remote");
	const merge = /^refs\/heads\/(\S+)$/.exec(settings.get("merge") ?? "")?.[1];
	if (remote === undefined || remote === "." || merge === undefined)
		return undefined;
	const said = refIn(gitDir, commonDir, `refs/remotes/${remote}/${merge}`);
	return said !== undefined && COMMIT.test(said) ? said : undefined;
}

/** A branch's settings in a git config's text, by key in lower case. */
function branchSettings(
	config: string | undefined,
	branch: string,
): Map<string, string> {
	const settings = new Map<string, string>();
	let inBranch = false;
	for (const line of config?.split("\n") ?? []) {
		const section = /^\s*\[([^\]]+)\]/.exec(line)?.[1];
		if (section !== undefined) {
			inBranch = section.trim() === `branch "${branch}"`;
			continue;
		}
		const setting = /^\s*([A-Za-z][\w-]*)\s*=\s*(.*?)\s*$/.exec(line);
		if (inBranch && setting?.[1] && setting[2] !== undefined)
			settings.set(setting[1].toLowerCase(), setting[2]);
	}
	return settings;
}

/** Where a package's repository is checked out, and the package in it. */
export interface Kept {
	/** The checkout's top folder, which holds its `.git`. */
	readonly top: string;
	/** The package's folder in it, empty where it is the top. */
	readonly within: string;
}

/**
 * The checkout a package at `root` is kept in: its own, or the one a
 * folder above where the package is one folder of a larger repository,
 * as a package moved into the repository of what installs it is. No
 * further up, so a package installed under a checkout's
 * `node_modules`, two folders down, is never taken for that checkout's
 * own; a version of an install, which holds no repository, reads as
 * nothing.
 *
 * Known wrong: a copy of the package dropped one folder down a
 * checkout that does not track it reads as kept there, since only git
 * can say what a checkout tracks and this is read on a host's one
 * loop, where git is not asked.
 */
export function repositoryOf(root: string): Kept | undefined {
	if (holdsDotGit(root)) return { top: root, within: "" };
	const above = dirname(root);
	if (above === root) return undefined;
	return holdsDotGit(above)
		? { top: above, within: basename(root) }
		: undefined;
}

/** Whether `folder` holds a `.git`, as a folder or a worktree's file. */
function holdsDotGit(folder: string): boolean {
	try {
		statSync(join(folder, ".git"));
		return true;
	} catch {
		// No .git there: not a checkout's top.
		return false;
	}
}

/** The folder git keeps `root`'s repository in: `.git`, or where a worktree's `.git` file points. */
function gitDirOf(root: string): string | undefined {
	const top = repositoryOf(root)?.top;
	if (top === undefined) return undefined;
	const dotGit = join(top, ".git");
	try {
		if (statSync(dotGit).isDirectory()) return dotGit;
	} catch {
		// Gone since it was found: not a checkout.
		return undefined;
	}
	const pointer = /^gitdir: (.+)$/.exec(read(dotGit) ?? "")?.[1];
	if (pointer === undefined) return undefined;
	return isAbsolute(pointer) ? pointer : resolve(top, pointer);
}

/** Where a worktree's shared refs are: what its `commondir` names, or its own folder. */
function commonDirOf(gitDir: string): string {
	const common = read(join(gitDir, "commondir"));
	if (common === undefined) return gitDir;
	return isAbsolute(common) ? common : resolve(gitDir, common);
}

/** What a ref says: its own file, a worktree's first, else its line in packed-refs. */
function refIn(
	gitDir: string,
	commonDir: string,
	ref: string,
): string | undefined {
	const loose = read(join(gitDir, ref)) ?? read(join(commonDir, ref));
	if (loose !== undefined) return loose;
	const packed = read(join(commonDir, "packed-refs"));
	for (const line of packed?.split("\n") ?? []) {
		const [commit, name] = line.split(" ");
		if (name === ref && commit !== undefined) return commit;
	}
	return undefined;
}

/** A file's text, trimmed, or nothing when it can't be read. */
function read(path: string): string | undefined {
	try {
		return readFileSync(path, "utf8").trim();
	} catch {
		// No such file is a ref kept elsewhere, or none: the caller decides.
		return undefined;
	}
}
