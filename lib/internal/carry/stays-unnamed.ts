/**
 * The git repositories a carry leaves on this machine and names in
 * nothing that goes: those under the session's own folders that no
 * record names.
 *
 * A session's carry takes a tree by a record of the work tool's, and
 * names as left the trees its quest's README lists. A repository a
 * session made by hand in the folder it was started in is in neither:
 * the carry never sees it, so nothing takes it, nothing refuses it and
 * nothing says it stayed. Where the machine is a cloud room, stopped
 * once its sessions are carried, the commits such a repository holds
 * that no remote does are then out of reach, and nobody was told.
 *
 * So the session is told, in its own conversation and before that is
 * carried, and whoever ordered the carry is told the same lines: each
 * repository found two levels deep under the session's folders that
 * the carry neither takes nor names as left, with its branch, how many
 * commits no remote holds and how many files are changed. Nothing is
 * refused for one and none is taken: taking a folder on no record is
 * what the records are there to prevent.
 */

import { type Exec, spawnExec } from "../../core/exec/index.ts";

/**
 * How long each git of a read may take. What it gives: a carry never
 * waits on a repository too large or too broken to read, since three
 * gits a repository run before every carry. What it costs: one that
 * takes longer is named by its path alone, its commits uncounted.
 */
export const UNNAMED_READ_MS = 20_000;

/**
 * How many repositories are read. What it gives: a folder of a
 * thousand clones holds a carry no longer than one of fifty. What it
 * costs: each one past it, by path, is named and not read.
 */
export const UNNAMED_READS = 50;

/**
 * How long the reads may take in all. What it gives: a carry waits a
 * minute at most on what it only says. What it costs: each repository
 * not yet read by then is named by its path alone.
 */
export const UNNAMED_READS_MS = 60_000;

/** Git as a read runs it: bounded, taking no lock, fetching nothing. */
export function readsBounded(): Exec {
	return spawnExec({
		timeoutMs: UNNAMED_READ_MS,
		env: { GIT_OPTIONAL_LOCKS: "0", GIT_NO_LAZY_FETCH: "1" },
	});
}

/** One repository as it was read, or named by its path alone and why. */
export type Unnamed =
	| {
			readonly path: string;
			/** The branch it is on; `null` on none. */
			readonly branch: string | null;
			/** How many commits no remote holds; `null` with no commit yet. */
			readonly unheld: number | null;
			/** How many files are changed or never added. */
			readonly changed: number;
	  }
	| { readonly path: string; readonly unread: string };

/** A folder that wasn't looked in, or not whole, and why. */
export interface NotWalked {
	readonly folder: string;
	readonly why: string;
}

/** What a walk of the session's folders found. */
export interface Walked {
	/** Each repository found, by the folder holding its `.git`. */
	readonly found: readonly string[];
	/**
	 * Each folder whose `.git` is a file leading outside the folder
	 * walked: named, and never read.
	 */
	readonly unfollowed: readonly string[];
	readonly notWalked: readonly NotWalked[];
}

/** What a carry leaves here unnamed, as the session is told it. */
export interface StaysUnnamed {
	/** The machine the session is carried to. */
	readonly to: string;
	/** This machine. */
	readonly here: string;
	readonly repositories: readonly Unnamed[];
	readonly notWalked: readonly NotWalked[];
}

/** A carry about to go, as the repositories it names nowhere are looked for. */
export interface Walk {
	/** Runs git, bounded in time. */
	readonly exec: Exec;
	/** The session's folders: its log's, its pi's, its quest's scratch. */
	readonly folders: readonly string[];
	/** The trees the carry takes or names as left. */
	readonly named: readonly string[];
	/** The home folder, never walked. */
	readonly home: string;
	readonly to: string;
	readonly here: string;
	/** The time in milliseconds; the machine's clock when absent. */
	readonly clock?: () => number;
}

/**
 * The repositories two levels deep under `folders`, less each of
 * `named` and what lies in one.
 */
export function repositoriesUnder(
	_folders: readonly string[],
	_named: readonly string[],
	_home: string,
): Walked {
	return { found: [], unfollowed: [], notWalked: [] };
}

/** What is read of the repository at `path`, through `exec`. */
export function readOf(_exec: Exec, path: string): Promise<Unnamed> {
	return Promise.resolve({ path, unread: "nothing reads it yet" });
}

/** What the session is told of `stays`, or nothing where nothing does. */
export function saidOfUnnamed(_stays: StaysUnnamed): string | undefined {
	return undefined;
}

/** What the session of `walk`'s carry is told, or nothing where nothing stays. */
export function whatStaysUnnamed(_walk: Walk): Promise<string | undefined> {
	return Promise.resolve(undefined);
}

/**
 * Tells the session of `walk`'s carry, through `note`, and whoever
 * ordered it, through `orderer`, which repositories it names nowhere.
 * A carry never stops for what it says.
 */
export function tellOfUnnamed(
	_walk: Walk,
	_note: ((text: string) => void | Promise<void>) | undefined,
	_orderer?: (text: string) => void | Promise<void>,
): Promise<void> {
	return Promise.resolve();
}
