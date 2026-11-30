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
 * Found one and two levels down, where a node's and a quest's folders
 * hold their repositories; one deeper is not, and stays as writable as
 * the folder it lies in. A link is never followed nor granted, since
 * Landlock grants what a link leads to.
 */
import { basename, join } from "node:path";
import { DISK, type Disk } from "../fence/fence-disk.ts";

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
	const owned = (git: string) =>
		own !== undefined && (git === own || git.startsWith(`${own}/`));
	return gits.filter((git) => isBareGit(git) && !owned(git));
}

/**
 * The git folders of the repositories one and two levels below `cwd`,
 * or none when `cwd` is a clone's own top: its `.git` is never taken
 * for a bare repository, which it would look like, and what the clone
 * holds is its own work, so a clone the command works in keeps its
 * settings and folders as writable as before. A walk goes into a
 * folder, never a link, and stops at a repository.
 */
export function gitFoldersUnder(cwd: string, disk: Disk = DISK): string[] {
	if (disk.kind(join(cwd, ".git")) !== undefined) return [];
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
 * (`keptBare`).
 */
export function aroundGits(
	folders: readonly string[],
	own?: string,
	disk: Disk = DISK,
): AroundGits {
	const runnable: string[] = [];
	const written: string[] = [];
	for (const folder of folders) {
		const gits = keptBare(gitFoldersUnder(folder, disk), own);
		const around = writableAround(folder, gits, disk);
		if (gits.length === 0 || around.length > MOST_AROUND) {
			written.push(folder);
			continue;
		}
		runnable.push(folder);
		written.push(...around);
	}
	return { runnable, written };
}
