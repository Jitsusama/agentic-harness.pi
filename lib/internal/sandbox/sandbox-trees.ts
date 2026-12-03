/**
 * Which tree a fenced session's command stands in, and the git folder a
 * call outside the fence is held to there: a worktree's own folder, a
 * tree the work tool's records hold for the session, or a checkout the
 * fence guards.
 */

import { lstatSync, mkdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { guardsGitFolder } from "../fence/fence.ts";
import type { BrokerTrees } from "../fence/fence-broker-trees.ts";
import type { HeldWorktree, Worktrees } from "../fence/fence-worktrees.ts";
import type { HeldGit } from "../fence/offload-exemption.ts";
import { roomWorkFolder, treesFellHome } from "../paths.ts";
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
	const standing = worktreeFolder(cwd);
	const above = worktreeAbove(cwd);
	return {
		cwd,
		ownGitFolder: standing && lanesOwn(trees, cwd) ? standing : undefined,
		heldWorktrees: [
			...(above && lanesOwn(trees, above.tree) ? [above] : []),
			...heldWorktrees(trees.held),
		],
		trees,
	};
}

/**
 * Whether a command standing at `path` may write the git folder of the
 * worktree there: off a room, or outside its shared work folder, as
 * before; inside it, only in a tree the lane holds, since another
 * lane's git folder runs that lane's hooks and so is its tree too
 * (1OGSE7's round 000005 on #2660, C; ISXEG8).
 */
export function lanesOwn(trees: BrokerTrees, path: string): boolean {
	if (trees.kept === undefined) return true;
	const named = resolve(path);
	const really = real(named);
	const inWork =
		inside(trees.kept, named) ||
		named === trees.kept ||
		inside(real(trees.kept), really);
	if (!inWork) return true;
	return trees.held.some((tree) => really === tree || inside(tree, really));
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
 * On a room, `work`, it names the shared work folder too, whatever this
 * session's own trees or state folder, which the fence keeps read-only
 * whole (`fence-broker-trees.ts`); it and the lane's trees folder are
 * made before the first fenced command, so none is ever left for a lane
 * to make its own.
 */
export function brokerTrees(
	session: string | undefined,
	namedRoot: string = cutTreeDir(),
	namedRecords: string = treeRecordDir(),
	work: string | undefined = roomWorkFolder(),
	fellHome: () => boolean = treesFellHome,
): BrokerTrees {
	// Root's would be a folder no worker could cut in (round 000005, E).
	if (work !== undefined && process.getuid?.() !== 0) {
		madeBeforeAnyCommand(work);
		if (inside(work, namedRoot)) madeBeforeAnyCommand(namedRoot);
	}
	// As they really are, as the held trees are, so a tree is found in
	// its folder whatever links lead there.
	const root = real(namedRoot);
	const records = real(namedRecords);
	const where =
		work === undefined ? { root, records } : { root, records, kept: work };
	if (!session) return { ...where, held: [] };
	return {
		...where,
		held: treesHeldBy(session, records)
			.map(real)
			.filter((tree) => laneHolds(tree, namedRoot, work, fellHome)),
	};
}

/** Whether `path` lies below `folder`. */
function inside(folder: string, path: string): boolean {
	return resolve(path).startsWith(`${resolve(folder)}${sep}`);
}

/**
 * Make the room's work folder, if it isn't there yet, before the first
 * fenced command runs, so the fence keeps it read-only from that first
 * command on and no lane can plant one of its own making there first.
 */
function madeBeforeAnyCommand(folder: string): void {
	try {
		mkdirSync(folder, { recursive: true });
	} catch {
		// A folder that can't be made, or a link already standing there:
		// the cut refuses it (`confined.ts`), and nothing is bound from it.
	}
}

/**
 * Whether the fence may grant `tree`, a held tree as it really is: off a
 * room, always; on one, only inside the lane's own trees folder in the
 * room's work folder, so a lane that swaps a link in at its tree's name
 * or above is granted nothing of another lane's. A tree named as it
 * really is lies below that folder, as written, only when every level
 * down to it is a real folder, so no link at any level leads there. A
 * room whose trees fell home when they belong in its work folder, as
 * when a link there sent them, is granted none: it fails closed (ISXEG8,
 * rounds 000007 and 000012 on #2660). One whose trees stay home by
 * design, as c60k's do, or in a folder the machine named, is judged as
 * off a room. `work` is the room's work folder, nothing off a room.
 * Above the work folder a link may stand, as where the machine mounts
 * its trees folder elsewhere, since no fence can write there: the
 * folders above it are read as they really are, and only the levels
 * from it down must be real folders (round 000008 on #2660, F18).
 */
function laneHolds(
	tree: string,
	namedRoot: string = cutTreeDir(),
	work: string | undefined = roomWorkFolder(),
	fellHome: () => boolean = treesFellHome,
): boolean {
	if (work === undefined) return true;
	if (!inside(work, namedRoot)) return !fellHome();
	const above = dirname(resolve(work));
	return inside(join(real(above), relative(above, resolve(namedRoot))), tree);
}
