/**
 * Which trees a carry leaves on this machine, naming them to no other:
 * one gone from here, whose record outlived it, and one on no branch
 * (carry-away.ts says why each is left). The carry reads them here, and
 * so does whoever asks, before it, what the machine it goes to would
 * take (room-takes.ts), so a tree that never leaves keeps no session
 * from going.
 */

import { statSync } from "node:fs";
import type { Exec } from "../../core/exec/index.ts";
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
