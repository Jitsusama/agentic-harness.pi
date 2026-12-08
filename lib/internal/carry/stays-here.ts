/**
 * Which trees a carry leaves on this machine, naming them to no other:
 * one gone from here, whose record outlived it, and one on no branch
 * (carry-away.ts says why each is left). The carry reads them here, and
 * so does whoever asks, before it, what the machine it goes to would
 * take (room-takes.ts), so a tree that never leaves keeps no session
 * from going.
 */

import { realpathSync, statSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import type { Exec } from "../../core/exec/index.ts";
import { readPlain } from "../../core/work/plain-file.ts";
import { messageOf } from "./message.ts";

/**
 * Whether `path` is there, gone (nothing at it, or a file where a folder
 * on its way should be), or can't be told, saying why.
 */
export function standing(
	path: string,
):
	| { readonly kind: "there" | "gone" }
	| { readonly kind: "unread"; readonly why: string } {
	try {
		return {
			kind:
				statSync(path, { throwIfNoEntry: false }) === undefined
					? "gone"
					: "there",
		};
	} catch (error) {
		return {
			kind: "unread",
			why: messageOf(error),
		};
	}
}

/**
 * How the HEAD of the tree at `path` stands: on a branch, on none, or
 * unread, saying why. symbolic-ref says 1 for a HEAD on no branch, but
 * a spawn error or a signal reads as 1 too, so a detached HEAD is
 * confirmed by its commit.
 */
export async function headOf(
	exec: Exec,
	path: string,
): Promise<
	| { readonly kind: "branch" | "none" }
	| { readonly kind: "unread"; readonly why: string }
> {
	const branch = await exec("git", ["-C", path, "symbolic-ref", "-q", "HEAD"]);
	if (branch.code === 0) return { kind: "branch" };
	if (branch.code === 1) {
		const commit = await exec("git", [
			"-C",
			path,
			"rev-parse",
			"--verify",
			"-q",
			"HEAD",
		]);
		if (commit.code === 0) return { kind: "none" };
	}
	return {
		kind: "unread",
		why: branch.stderr.trim() || `it exited ${branch.code}`,
	};
}

/** What a worktree's `.git` file begins with, before the folder it names. */
const POINTS = "gitdir: ";

/** The most of a worktree's `.git` file read: one line naming a folder. */
const POINTER_LIMIT = 64 * 1024;

/**
 * The checkout the worktree at `path` was cut from, where that
 * checkout is gone; nothing where it stands, can't be told, or `path`
 * is no worktree. A worktree's `.git` is a plain file naming its entry,
 * `worktrees/<name>`, in the git folder of its checkout: that folder's
 * parent where it is named `.git`, else the folder itself, as a bare
 * store is. Only that checkout's own folder being gone counts. An
 * entry gone from a checkout that stands was pruned, and the checkout
 * may still hold a branch the worktree was put on; a pointer of any
 * other shape (a submodule's, or one written by hand) names no
 * checkout at all. The pointer is read as git reads one: only where
 * the file begins with it and holds nothing after it, and a relative
 * one from the tree's folder as the disk names it, never as its path
 * is written, so a checkout that stands beside a tree reached through
 * a link isn't taken for gone. It is read from the disk, not from how git ended,
 * since git ends the same way for a config it can't parse or a folder
 * it doesn't trust. A checkout whose volume is not mounted, or that
 * was renamed, reads as gone, which the disk can't tell apart: so the
 * answer is the path, for whoever is told to see which folder is
 * meant.
 */
export function goneCheckoutOf(path: string): string | undefined {
	const pointer = readPlain(resolve(path, ".git"), POINTER_LIMIT);
	if (pointer?.startsWith(POINTS) !== true) return undefined;
	// As git takes it: the line ends are dropped from its end and nothing
	// else, so a space before the path is part of the path. Trimmed here,
	// a pointer git follows to a gitdir inside the tree read as one to a
	// checkout elsewhere, and that one as gone.
	const named = pointer.slice(POINTS.length).replace(/[\r\n]+$/, "");
	if (named === "" || /[\r\n]/.test(named)) return undefined;
	let from: string;
	try {
		from = realpathSync(path);
	} catch {
		// Its folder can't be followed, so where its pointer leads can't be told.
		return undefined;
	}
	const entry = resolve(from, named);
	if (basename(dirname(entry)) !== "worktrees") return undefined;
	const store = dirname(dirname(entry));
	const checkout = basename(store) === ".git" ? dirname(store) : store;
	return standing(checkout).kind === "gone" ? checkout : undefined;
}

/** Whether nothing is at `path`, so a carry has nothing of it to take. */
export function isGone(path: string): boolean {
	return standing(path).kind === "gone";
}

/**
 * Whether a carry leaves the tree at `path` here: it is gone, or on no
 * branch. One that can't be read is not left: its carry is refused.
 */
export async function staysHere(exec: Exec, path: string): Promise<boolean> {
	if (isGone(path)) return true;
	return (await headOf(exec, path)).kind === "none";
}
