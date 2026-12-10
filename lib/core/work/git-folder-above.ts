/**
 * The git folder a path's checkout shares with its siblings, read from
 * the files alone.
 *
 * What a machine's config keys by a checkout's common git folder (a
 * fetch rule, a push check, a push road) is found for a tree by asking
 * git for that folder. A guard reading a command before it runs can't
 * wait on git, and where it reads at all is where starting git is
 * what costs. So the folder is read as git lays it: a checkout's own
 * `.git`; for a worktree, the folder its `.git` file names, and from
 * there the one its `commondir` names; and a bare repository's own
 * folder, from inside it. A path not made yet is read by the folders
 * above it, and one that goes through a link by the folders really
 * above it, since that is where git runs. Nothing follows `GIT_DIR`
 * or a `core.worktree` setting: a checkout laid some other way is not
 * found, and what is keyed by its folder is then not read for it.
 */

import { readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

/**
 * The most of a `.git` file or a `commondir` that is read. Each holds
 * one path; a file past this is not one git wrote.
 */
const MOST_READ = 64 * 1024;

/** The common git folder of the checkout `path` is in, if one is above it. */
export function gitFolderAbove(path: string): string | undefined {
	let at = reallyAt(path);
	while (true) {
		const dotGit = join(at, ".git");
		const kind = kindOf(dotGit);
		if (kind === "folder") return dotGit;
		if (kind === "file") return namedBy(dotGit, at);
		if (looksBare(at)) return at;
		const above = dirname(at);
		if (above === at) return undefined;
		at = above;
	}
}

/** Whether `path` is a folder, a file, or neither that can be read. */
function kindOf(path: string): "folder" | "file" | undefined {
	try {
		const found = statSync(path);
		if (found.isDirectory()) return "folder";
		return found.isFile() ? "file" : undefined;
	} catch {
		return undefined;
	}
}

/**
 * The common folder a worktree's `.git` file leads to: the folder it
 * names, or the one that folder's `commondir` names. Nothing where the
 * file says neither, since a guess would read another checkout's keys.
 */
function namedBy(dotGit: string, tree: string): string | undefined {
	const named = /^gitdir:\s*(.+)$/m.exec(textOf(dotGit) ?? "")?.[1]?.trim();
	if (!named) return undefined;
	const own = resolve(tree, named);
	const common = textOf(join(own, "commondir"))?.trim();
	return common ? resolve(own, common) : own;
}

/**
 * Where `path` really is: its links followed as far as it is made,
 * with what isn't made yet kept as written below that.
 */
function reallyAt(path: string): string {
	const whole = resolve(path);
	let made = whole;
	while (true) {
		try {
			return join(realpathSync(made), relative(made, whole));
		} catch {
			// Not made, or not to be read: the folder above it is tried.
		}
		const above = dirname(made);
		if (above === made) return whole;
		made = above;
	}
}

/**
 * A file's text, or nothing where it can't be read. Only a plain file
 * of a size git writes is opened: a pipe put there would hold the one
 * thread a guard reads on until something wrote to it, and an endless
 * file would never end (the typed push's council).
 */
function textOf(path: string): string | undefined {
	try {
		const found = statSync(path);
		if (!found.isFile() || found.size > MOST_READ) return undefined;
		return readFileSync(path, "utf8");
	} catch {
		return undefined;
	}
}

/** Whether `folder` holds what a git folder does: HEAD, objects and refs. */
function looksBare(folder: string): boolean {
	return (
		kindOf(join(folder, "HEAD")) === "file" &&
		kindOf(join(folder, "objects")) === "folder" &&
		kindOf(join(folder, "refs")) === "folder"
	);
}
