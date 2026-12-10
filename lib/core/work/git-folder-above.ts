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
 * above it. Nothing follows `GIT_DIR` or a `core.worktree` setting: a
 * checkout laid some other way is not found, and what is keyed by its
 * folder is then not read for it.
 */

import { readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/** The common git folder of the checkout `path` is in, if one is above it. */
export function gitFolderAbove(path: string): string | undefined {
	let at = resolve(path);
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

/** A file's text, or nothing where it can't be read. */
function textOf(path: string): string | undefined {
	try {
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
