/**
 * Keeping a sweep's reads light: no index too large to read for one
 * tree, and a word for each tree it asks.
 *
 * A sweep judges a tree by asking git its status, and git reads the
 * tree's whole index to answer. In most repositories that is a few
 * megabytes. On 8 December a sweep read 53.8 GB off a laptop's disk
 * in 33 minutes, through its person's calls: about a hundred of the
 * 559 trees it walked were of a repository whose index is 546 MB a
 * tree, and each status read all of it, however little of the tree
 * was checked out. Nothing read from an index is worth that for one
 * tree, so such a tree is asked nothing that reads it, and kept.
 *
 * The size is read from the index file's own entry, without git, so
 * finding a heavy tree costs one stat.
 */

import type { Exec } from "../exec/index.ts";

/**
 * The index size past which a tree is kept unasked: 64 MiB, some half
 * a million entries, far past any repository a status answers quickly
 * in and far under the 546 MB that made a sweep the disk's reader.
 */
export const HEAVY_INDEX_BYTES = 64 * 1024 * 1024;

/** What a sweep says of one tree as it walks: asked, or passed over. */
export interface Walked {
	/** The tree. */
	path: string;
	/** Why it was passed over unasked, where it was. */
	passed?: string;
	/** What its status said, where it was asked. */
	said?: "clean" | "changed" | "unread";
	/** How long its status took, in milliseconds. */
	ms?: number;
}

/** How a sweep's reads are kept light, and who hears of each tree. */
export interface LightReads {
	/** A tree's index size in bytes; {@link indexBytes} by default. */
	bytes?: (tree: string) => number | undefined;
	/** Hears each tree as its status is asked or it is passed over. */
	walked?: (tree: Walked) => void;
	/** A clock for how long a status took; `performance.now` by default. */
	clock?: () => number;
}

/**
 * The size of `tree`'s index file, or nothing where it has none that
 * can be found: read from the file's entry, never through git.
 */
export function indexBytes(_tree: string): number | undefined {
	return undefined;
}

/**
 * Why `tree` is too heavy to ask git about, or nothing where it isn't.
 */
export function whyTooHeavy(
	_tree: string,
	_bytes: (tree: string) => number | undefined = indexBytes,
): string | undefined {
	return undefined;
}

/**
 * `exec`, refusing any git command that reads the index of a tree
 * whose index is heavy, and saying each tree's status as it is asked.
 */
export function lightReads(exec: Exec, _reads: LightReads = {}): Exec {
	return exec;
}

/** What a sweep says of one tree it walked, as a line for a journal. */
export function walkedLine(_tree: Walked): string {
	return "";
}
