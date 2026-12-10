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
 * finding a heavy tree costs a stat or two. Whatever ran in a tree can
 * write its `.git`, so a tree whose index can't be found plainly is
 * kept as a heavy one is, never handed to git on a guess that it is
 * light: a link, a pipe or a padded file there would otherwise bring
 * the reading back.
 */

import { lstatSync, readdirSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import type { Exec } from "../exec/index.ts";
import { readPlainSaying } from "./plain-file.ts";

/**
 * The index size past which a tree is kept unasked: 64 MiB, some half
 * a million entries, far past any repository a status answers quickly
 * in and far under the 546 MB that made a sweep the disk's reader.
 */
export const HEAVY_INDEX_BYTES = 64 * 1024 * 1024;

/** The most a `.git` file is read for: one line naming a folder. */
const GIT_FILE_BYTES = 4096;

/**
 * What {@link indexBytes} answers for a tree whose index can't be found
 * plainly: past any bound, so the tree is kept.
 */
const UNPLAIN = Number.POSITIVE_INFINITY;

/**
 * The git commands that read a tree's whole index. A sweep runs the
 * first three; the rest are named so one added to it later is refused
 * in a heavy tree without anyone remembering this list.
 */
const READS_INDEX: ReadonlySet<string> = new Set([
	"status",
	"ls-files",
	"check-attr",
	"check-ignore",
	"diff",
	"diff-index",
	"diff-files",
	"add",
	"rm",
	"mv",
	"clean",
	"reset",
	"restore",
	"switch",
	"checkout",
	"read-tree",
	"write-tree",
	"update-index",
	"commit",
	"merge",
	"rebase",
	"grep",
	"sparse-checkout",
	"submodule",
]);

/** What a sweep says of one tree as it walks: asked, or passed over. */
export interface Walked {
	/** The tree. */
	path: string;
	/** Why it was passed over unasked, where it was. */
	passed?: string;
	/**
	 * The provider whose earlier answer stands for it, where it was
	 * passed over on one: an answer of that provider's, asked or not.
	 */
	stoodFor?: string;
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
 * The size of `tree`'s index, or nothing where it has none: its index
 * file and, where the repository splits its index, the shared files
 * beside it, read from their entries and never through git. A linked
 * worktree's `.git` is a file naming its folder, read for that one
 * line without waiting on it. Past any bound where a `.git` is there
 * and can't be read plainly: a link, a pipe, a file longer than one
 * line needs, or an index that is no plain file.
 */
export function indexBytes(tree: string): number | undefined {
	const dotGit = join(tree, ".git");
	let at: ReturnType<typeof lstatSync>;
	try {
		at = lstatSync(dotGit);
	} catch (error) {
		// No tree, or no git in it: nothing to read. Any other failure is
		// a `.git` that is there and unread.
		return isGone(error) ? undefined : UNPLAIN;
	}
	if (at.isDirectory()) return bytesIn(dotGit);
	if (!at.isFile() || at.size > GIT_FILE_BYTES) return UNPLAIN;
	const reading = readPlainSaying(dotGit, GIT_FILE_BYTES);
	if (reading.kind === "none") return undefined;
	if (reading.kind !== "plain") return UNPLAIN;
	const named = /^gitdir: (.+)$/m.exec(reading.text)?.[1]?.trim();
	// Naming no folder, it is no tree git would read either.
	if (named === undefined || named === "") return undefined;
	return bytesIn(isAbsolute(named) ? named : resolve(tree, named));
}

/** The index of the git folder `gitDir`, with any shared files of it. */
function bytesIn(gitDir: string): number | undefined {
	let names: string[];
	try {
		names = readdirSync(gitDir);
	} catch (error) {
		return isGone(error) ? undefined : UNPLAIN;
	}
	let bytes: number | undefined;
	for (const name of names) {
		if (name !== "index" && !name.startsWith("sharedindex.")) continue;
		try {
			const file = lstatSync(join(gitDir, name));
			if (!file.isFile()) return UNPLAIN;
			bytes = (bytes ?? 0) + file.size;
		} catch (error) {
			if (!isGone(error)) return UNPLAIN;
		}
	}
	// No index yet: nothing heavy to read.
	return bytes;
}

/** Whether a failed read says only that nothing is there. */
function isGone(error: unknown): boolean {
	const code =
		error instanceof Error && "code" in error ? error.code : undefined;
	return code === "ENOENT" || code === "ENOTDIR";
}

/**
 * Why `tree` is too heavy to ask git about, or nothing where it isn't:
 * its index is past {@link HEAVY_INDEX_BYTES}, or can't be found
 * plainly to say.
 */
export function whyTooHeavy(
	tree: string,
	bytes: (tree: string) => number | undefined = indexBytes,
): string | undefined {
	const size = bytes(tree);
	if (size === undefined || size <= HEAVY_INDEX_BYTES) return undefined;
	if (size === UNPLAIN) {
		return "where its index lies can't be read plainly, so it is kept unjudged";
	}
	return `its index is ${Math.round(size / (1024 * 1024))} MB, more than a sweep reads to judge one tree, so it is kept unjudged`;
}

/**
 * The tree whose index `command` would read, or nothing for any other
 * command: git, run in a folder by `-C`, at one of the subcommands a
 * sweep uses that read the whole index.
 */
function indexReadIn(
	command: string,
	args: readonly string[],
): { tree: string; status: boolean } | undefined {
	if (command !== "git") return undefined;
	let tree: string | undefined;
	for (let at = 0; at < args.length; at++) {
		const arg = args[at] ?? "";
		if (arg === "-C") {
			tree = args[++at];
		} else if (arg === "-c") {
			at += 1;
		} else if (!arg.startsWith("-")) {
			return tree !== undefined && READS_INDEX.has(arg)
				? { tree, status: arg === "status" }
				: undefined;
		}
	}
	return undefined;
}

/**
 * `exec`, refusing unrun any git command that reads the index of a
 * tree whose index is heavy, and saying each tree's status as it is
 * asked. A refusal answers as a command that failed, which every
 * reader takes as a tree to keep.
 */
export function lightReads(
	exec: Exec,
	{ bytes, walked, clock = () => performance.now() }: LightReads = {},
): Exec {
	// Said once a tree, however many commands of it are refused.
	const passed = new Set<string>();
	return async (command, args) => {
		const reads = indexReadIn(command, args);
		if (reads === undefined) return await exec(command, args);
		const heavy = whyTooHeavy(reads.tree, bytes);
		if (heavy !== undefined) {
			if (!passed.has(reads.tree)) {
				passed.add(reads.tree);
				walked?.({ path: reads.tree, passed: heavy });
			}
			return { code: 1, stdout: "", stderr: heavy };
		}
		if (!reads.status) return await exec(command, args);
		const began = clock();
		const answer = await exec(command, args);
		walked?.({
			path: reads.tree,
			said:
				answer.code !== 0
					? "unread"
					: answer.stdout.trim() === ""
						? "clean"
						: "changed",
			ms: Math.round(clock() - began),
		});
		return answer;
	};
}

/**
 * What a sweep says of one tree it walked, as one line for a journal:
 * a tree's name is whatever was written to disk, and why one was
 * passed over may be a provider's own words, so anything in either
 * that could end the line or move the cursor is said as `?`.
 */
export function walkedLine(tree: Walked): string {
	const path = tree.path.replace(UNPRINTABLE, "?");
	return tree.passed !== undefined
		? `passed over ${path}: ${tree.passed.replace(UNPRINTABLE, "?")}`
		: `asked ${path}: ${tree.said ?? "unread"}, in ${tree.ms ?? 0} ms`;
}

/** Control characters, a line's end among them. */
const UNPRINTABLE = /[\p{Cc}\u2028\u2029]/gu;
