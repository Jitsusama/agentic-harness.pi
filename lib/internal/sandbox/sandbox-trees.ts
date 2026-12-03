/**
 * Which tree a fenced session's command stands in, and the git folder a
 * call outside the fence is held to there: a worktree's own folder, a
 * tree the work tool's records hold for the session, or a checkout the
 * fence guards.
 */

import { lstatSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { guardsGitFolder } from "../fence/fence.ts";
import type { BrokerTrees } from "../fence/fence-broker-trees.ts";
import type { HeldWorktree, Worktrees } from "../fence/fence-worktrees.ts";
import type { HeldGit } from "../fence/offload-exemption.ts";
import { roomConfinement } from "../paths.ts";
import { cutTreeDir, treeRecordDir, treesHeldBy } from "../work-records.ts";
import { ownWorktreeFolder, real, treeGit } from "./tree-git.ts";

/**
 * The worktrees a fenced command of `session` in `cwd` writes, and the
 * work tool's trees it holds.
 */
export function sessionWorktrees(
	cwd: string,
	session: string | undefined,
	treesRoot: string = cutTreeDir(),
): Worktrees & { readonly trees: BrokerTrees } {
	const trees = brokerTrees(session, treesRoot);
	const above = worktreeAbove(cwd);
	return {
		cwd,
		ownGitFolder: worktreeFolder(cwd),
		heldWorktrees: [...(above ? [above] : []), ...heldWorktrees(trees.held)],
		trees,
	};
}

/**
 * The worktree a working folder lies inside, below its top, as a lane
 * started in one of its tree's zones does: the nearest folder above
 * holding a `.git`, when that is a file naming a worktree's own folder.
 * Its `.git` is as writable as one in the working folder, so it is
 * trusted no further than that one is.
 */
export function worktreeAbove(cwd: string): HeldWorktree | undefined {
	for (let at = dirname(cwd); at !== dirname(at); at = dirname(at)) {
		const kind = gitEntryKind(join(at, ".git"));
		if (kind === "folder") return undefined;
		if (kind === "file") {
			const gitFolder = worktreeFolder(at);
			return gitFolder ? { tree: at, gitFolder } : undefined;
		}
	}
	return undefined;
}

function gitEntryKind(path: string): "file" | "folder" | undefined {
	try {
		const stat = lstatSync(path);
		if (stat.isDirectory()) return "folder";
		return stat.isFile() ? "file" : undefined;
	} catch {
		// Nothing there, or nothing this session may read: no tree here.
		return undefined;
	}
}

/** Each held tree that is a worktree, with the own git folder its `.git` file names. */
export function heldWorktrees(held: readonly string[]): HeldWorktree[] {
	return held.flatMap((tree) => {
		const gitFolder = worktreeFolder(tree);
		return gitFolder ? [{ tree, gitFolder }] : [];
	});
}

/**
 * The worktree's own folder the `.git` file in `cwd` names, when it
 * points back at that `.git`; nothing when `cwd` has none, or names a
 * folder that is another tree's, as a planted `.git` would.
 */
export function worktreeFolder(cwd: string): string | undefined {
	try {
		return ownWorktreeFolder(cwd);
	} catch {
		// No .git file here: a plain folder, or a clone's own git folder.
		return undefined;
	}
}

/**
 * `folder` as it really is, when it is a tree the work tool's records
 * hold for `session`, named as it is rather than through a link, whose
 * `.git` file, its git folder's way back and its `commondir` all agree
 * on one repository outside the home folder, with the git folder they
 * name; nothing otherwise. What a `cd` before an exempt nix-offload call
 * must be, and the git folder the call is held to.
 */
export function heldTree(
	folder: string,
	home: string,
	session: string | undefined,
	records?: string,
): HeldGit | undefined {
	if (!session) return undefined;
	const named = resolve(folder);
	if (real(named) !== named) return undefined;
	const held = treesHeldBy(session, records).some(
		(tree) => real(tree) === named && laneHolds(named),
	);
	if (!held) return undefined;
	const git = treeGit(named, home);
	return git ? { folder: named, gitDir: git.gitDir } : undefined;
}

/**
 * `folder` as it really is, with the git folder a call outside the fence
 * is held to there: a tree the session holds, as {@link heldTree} has
 * it, or the top of a checkout whose own `.git` folder the fence keeps
 * read-only; nothing for any other folder, a checkout's subfolder
 * among them.
 */
export function folderGit(
	folder: string,
	home: string,
	session: string | undefined,
	records?: string,
): HeldGit | undefined {
	const held = heldTree(folder, home, session, records);
	if (held) return held;
	const top = real(resolve(folder));
	const git = join(top, ".git");
	return guardsGitFolder(git, real(home))
		? { folder: top, gitDir: git }
		: undefined;
}

/**
 * The work broker's trees as the fence keeps them for `session`: the
 * folder they're cut in, the records saying who holds each, and the
 * trees the records hold for this session, as they really are. The
 * records are kept for the process by `recordedTrees`
 * (lib/internal/work-records.ts), so they aren't read for every command.
 */
export function brokerTrees(
	session: string | undefined,
	namedRoot: string = cutTreeDir(),
	namedRecords: string = treeRecordDir(),
): BrokerTrees {
	// As they really are, as the held trees are, so a tree is found in
	// its folder whatever links lead there.
	const root = real(namedRoot);
	const records = real(namedRecords);
	if (!session) return { root, records, held: [] };
	return {
		root,
		records,
		held: treesHeldBy(session, records)
			.map(real)
			.filter((tree) => laneHolds(tree, namedRoot)),
	};
}

/**
 * Whether the fence may grant `tree`, a held tree as it really is: off a
 * room, always; on one, only inside the lane's own trees folder, itself
 * no link, so a lane that swaps a link in at its tree's name or above
 * is granted nothing of another lane's (ISXEG8, round 000007 on #2660).
 */
function laneHolds(tree: string, namedRoot: string = cutTreeDir()): boolean {
	if (roomConfinement(namedRoot) === undefined) return true;
	const root = resolve(namedRoot);
	return real(root) === root && tree.startsWith(`${root}${sep}`);
}
