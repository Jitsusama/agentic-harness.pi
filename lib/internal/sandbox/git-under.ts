/**
 * The git folders a working folder holds, and what of the folder a
 * sandbox may write around them, since a command that writes a git
 * folder's settings or hooks has them run outside every sandbox at the
 * person's next git.
 *
 * A working folder that lies in a git folder, or holds its own, is
 * refused outright (unfenced-folder.ts). One a level or two above a
 * repository is not: a World node starts its lanes in `/world`, beside
 * `world.git` and the trees cut from it (ISXEG8's
 * R-strict-cwd-above-world-git). Strict's rules on Linux are Landlock's,
 * which only ever add, so no later rule can close the git folder inside
 * a folder granted whole. The folder is granted read and run instead,
 * and write goes to each entry beside the way down to each git folder,
 * never to the git folders or the folders on that way. What follows is
 * that a command can't make, rename or remove an entry in a folder on
 * the way: in `/world`, no new file at its top. The fence's bubblewrap
 * can lay a read-only bind after a writable one, so it closes what
 * holds code instead (fence.ts).
 *
 * The same holds for a folder a machine grants write to, as a World
 * node grants `/world` whatever folder a lane starts in.
 *
 * Strict keeps only a bare repository so, as `world.git` is: a working
 * clone's commits write its index, `HEAD` and lock files beside its
 * settings, which Landlock can't part, so closing it would stop a
 * command committing in a clone below its folder, as it does on a
 * quest's scratch folder. Such a clone stays as writable as the folder
 * it lies in, under strict and the fence alike, and so does whatever a
 * clone the command works in holds, such as a test's bare repository.
 *
 * A folder with more than {@link MOST_AROUND} entries around its git
 * folders is written whole, as before any was kept: each entry is a
 * rule of its own, and enough of them would make every strict command
 * there fail for its arguments' length.
 *
 * Neither way out holds for a bare repository the machine's grants name
 * (`namedBare`), as a World node's name `world.git`: a command can plant
 * a `.git` or five hundred files in a folder it writes, and so lift the
 * keep for every command after it, but not edit the root-written grants
 * file. Such a repository is kept below any folder, however deep, even
 * where that makes a strict command there fail for its length.
 *
 * Found one and two levels down, where a node's and a quest's folders
 * hold their repositories; one deeper is not, and stays as writable as
 * the folder it lies in. A link is never followed nor granted, since
 * Landlock grants what a link leads to.
 */
import { basename, dirname, join } from "node:path";
import { DISK, type Disk } from "../fence/fence-disk.ts";
import type { MachineGrants } from "./machine-grants.ts";

/** How far below a working folder a repository is looked for. */
const DEPTH = 2;

/**
 * The most entries a folder is written around, beyond which it is
 * written whole: far more than `/world` holds, and far fewer than the
 * thousands of rules a command's arguments can carry.
 */
export const MOST_AROUND = 500;

/** A repository's git folder at `path`, working or bare, or nothing when it holds none. */
export function gitFolderAt(
	path: string,
	disk: Disk = DISK,
): string | undefined {
	if (disk.kind(join(path, ".git")) === "folder") return join(path, ".git");
	const bare =
		disk.kind(join(path, "HEAD")) === "file" &&
		disk.kind(join(path, "objects")) === "folder";
	return bare ? path : undefined;
}

/** Whether the git folder `git` is a bare repository's, not a working clone's `.git`. */
export function isBareGit(git: string): boolean {
	return basename(git) !== ".git";
}

/**
 * The bare repositories of `gits` a sandbox keeps whole: each but those
 * in `own`, the session's own quest scratch, which the session fetches
 * into and collects as it likes, as it did before any was kept.
 */
export function keptBare(
	gits: readonly string[],
	own: string | undefined,
): string[] {
	return gits.filter((git) => isBareGit(git) && !ownedBy(git, own));
}

/** Whether `git` lies in `own`, the session's own quest scratch. */
function ownedBy(git: string, own: string | undefined): boolean {
	return own !== undefined && (git === own || git.startsWith(`${own}/`));
}

/** The folders of a bare repository a machine grants write to, as a World node does. */
const GIT_PARTS = new Set(["objects", "refs", "reftable", "logs", "worktrees"]);

/**
 * The bare repositories the machine's grants name: each path granted
 * read that is one, and the folder holding a write grant to one of its
 * own folders, as a World node grants `/world/world.git` read and its
 * `objects` write, and a bare repository granted write whole whose name
 * says it is one (`*.git`). Any other folder granted write is never named
 * itself, nor the folder holding it, since a command there could plant a
 * `HEAD` and an `objects` and so have the grant kept from every command
 * after it.
 */
export function namedBare(
	grants: MachineGrants | undefined,
	disk: Disk = DISK,
): string[] {
	if (grants === undefined) return [];
	const bare = (at: string) => gitFolderAt(at, disk) === at && isBareGit(at);
	const named = new Set(grants.read.filter(bare));
	for (const path of grants.write) {
		const at = dirname(path);
		if (GIT_PARTS.has(basename(path)) && bare(at)) named.add(at);
		if (path.endsWith(".git") && bare(path)) named.add(path);
	}
	return [...named].sort();
}

/**
 * The bare repositories a sandbox keeps below `cwd`: those found a level
 * or two down, and every one the machine names (`namedBare`) at any
 * depth, but for the session's own (`keptBare`), wherever `cwd` lies.
 */
export function keptUnder(
	cwd: string,
	own: string | undefined,
	named: readonly string[],
	disk: Disk = DISK,
): string[] {
	const found = keptBare(gitFoldersUnder(cwd, disk), own);
	const deeper = named.filter(
		(git) =>
			git.startsWith(`${cwd}/`) && !found.includes(git) && !ownedBy(git, own),
	);
	return [...found, ...deeper].sort();
}

/** Whether `cwd` or a folder above it holds a `.git`, so lies in a clone or a worktree. */
function inClone(cwd: string, disk: Disk): boolean {
	for (let at = cwd; ; at = dirname(at)) {
		if (disk.kind(join(at, ".git")) !== undefined) return true;
		if (dirname(at) === at) return false;
	}
}

/**
 * The git folders of the repositories one and two levels below `cwd`,
 * or none when `cwd` lies in a clone or a worktree: its `.git` is never
 * taken for a bare repository, which it would look like, and what the
 * clone holds is its own work, so a clone the command works in keeps
 * its settings and folders, and its tests' repositories, as writable as
 * before. A walk goes into a folder, never a link, and stops at a
 * repository.
 */
export function gitFoldersUnder(cwd: string, disk: Disk = DISK): string[] {
	if (inClone(cwd, disk)) return [];
	const found: string[] = [];
	const walk = (folder: string, depth: number) => {
		for (const entry of disk.entries(folder)) {
			const path = join(folder, entry);
			if (entry === ".git" || disk.kind(path) !== "folder") continue;
			const git = gitFolderAt(path, disk);
			if (git) found.push(git);
			else if (depth < DEPTH) walk(path, depth + 1);
		}
	};
	walk(cwd, 1);
	return found.sort();
}

/**
 * What a sandbox may write in `cwd` when it holds the git folders
 * `gits`: the folder itself where it holds none, and otherwise each
 * entry beside the way down to each, but for links. The folders on the
 * way are left out with the git folders, so a command writes in each
 * only what lies there already. So is an entry whose name holds a
 * comma, which landrun would read as two rules and so refuse the whole
 * command: it stays read and run, rather than one planted name in
 * `/world` stopping every strict command on the node.
 */
export function writableAround(
	cwd: string,
	gits: readonly string[],
	disk: Disk = DISK,
): string[] {
	if (gits.length === 0) return [cwd];
	const way = new Set<string>();
	for (const git of gits) {
		for (let path = git; path !== cwd && path.startsWith(`${cwd}/`); ) {
			way.add(path);
			path = path.slice(0, path.lastIndexOf("/"));
		}
	}
	const folders = [cwd, ...[...way].filter((path) => !gits.includes(path))];
	return folders
		.flatMap((folder) => disk.entries(folder).map((at) => join(folder, at)))
		.filter(
			(path) =>
				!(way.has(path) || path.includes(",")) && disk.kind(path) !== "link",
		)
		.sort();
}

/** Folders to write, split where they hold a repository. */
export interface AroundGits {
	/** The folders that hold one, read and run but not written whole. */
	readonly runnable: string[];
	/** What is written: each folder holding none, and what lies around those that do. */
	readonly written: string[];
}

/**
 * `folders` to be written, each written whole where it holds no bare
 * repository a level or two down, and otherwise read and run, with
 * write to what lies around those git folders (`writableAround`). One
 * in `own`, the session's quest scratch, is left as its folder is
 * (`keptBare`). One the machine names is kept at any depth, and its
 * folder is never written whole for its many entries (`keptUnder`).
 */
export function aroundGits(
	folders: readonly string[],
	own?: string,
	named: readonly string[] = [],
	disk: Disk = DISK,
): AroundGits {
	const runnable: string[] = [];
	const written: string[] = [];
	for (const folder of folders) {
		const gits = keptUnder(folder, own, named, disk);
		const around = writableAround(folder, gits, disk);
		const busy =
			around.length > MOST_AROUND && !gits.some((git) => named.includes(git));
		if (gits.length === 0 || busy) {
			written.push(folder);
			continue;
		}
		runnable.push(folder);
		written.push(...around);
	}
	return { runnable, written };
}
