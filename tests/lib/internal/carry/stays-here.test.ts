/**
 * Which trees a carry leaves on this machine: one gone from here and
 * one on no branch, each told without guessing from a git that failed.
 */

import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import {
	checkoutGone,
	headOf,
	staysHere,
} from "../../../../lib/internal/carry/stays-here.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** A git that answers each command by its first word after the path. */
function gitSaying(codes: Record<string, number>): {
	exec: Exec;
	asked: string[];
} {
	const asked: string[] = [];
	return {
		asked,
		exec: async (_command, args) => {
			const verb = args[2] ?? "";
			asked.push(verb);
			return { code: codes[verb] ?? 0, stdout: "", stderr: "" };
		},
	};
}

describe("how a tree's HEAD stands", () => {
	// A spawn error or a signal reads as 1 too, which is what
	// symbolic-ref says of a HEAD on no branch.
	it("is unread where git says it is on no branch but can't say its commit", async () => {
		const { exec } = gitSaying({ "symbolic-ref": 1, "rev-parse": 128 });

		expect(await headOf(exec, "/somewhere")).toEqual({
			kind: "unread",
			why: "it exited 1",
		});
	});

	it("is on no branch where git says so and names its commit", async () => {
		const { exec } = gitSaying({ "symbolic-ref": 1 });

		expect(await headOf(exec, "/somewhere")).toEqual({ kind: "none" });
	});
});

describe("whether a carry leaves a tree here", () => {
	it("leaves one gone from this machine, asking git nothing of a folder that isn't there", async () => {
		const { exec, asked } = gitSaying({ "symbolic-ref": 128 });
		const gone = join(folder(made, "home"), "gone");

		expect(await staysHere(exec, gone), "a gone tree stays").toBe(true);
		expect(asked).toEqual([]);
	});

	it("leaves no tree whose branch git couldn't read, since its carry is refused", async () => {
		const { exec } = gitSaying({ "symbolic-ref": 128 });

		expect(
			await staysHere(exec, folder(made, "home")),
			"an unread tree is not left",
		).toBe(false);
	});
});

// A worktree's `.git` is a file naming the git folder it was cut
// under. Read from the disk, since git ends the same way whatever made
// it give up.
describe("whether a worktree's checkout is gone", () => {
	/** A folder whose `.git` is a file saying `pointer`. */
	function worktree(pointer: string): string {
		const tree = join(folder(made, "home"), "tree");
		mkdirSync(tree);
		writeFileSync(join(tree, ".git"), pointer);
		return tree;
	}

	it("is, where its .git names a git folder that isn't there", () => {
		const elsewhere = folder(made, "elsewhere");
		const tree = worktree(
			`gitdir: ${join(elsewhere, "app", ".git", "worktrees", "tree")}\n`,
		);

		expect(checkoutGone(tree), "its git folder is gone").toBe(true);
	});

	it("is, where the git folder it names lies under a file", () => {
		const elsewhere = folder(made, "elsewhere");
		writeFileSync(join(elsewhere, "app"), "");
		const tree = worktree(`gitdir: ${join(elsewhere, "app", ".git")}\n`);

		expect(checkoutGone(tree), "nothing can be there").toBe(true);
	});

	it("reads a git folder named from the tree itself", () => {
		const gone = worktree("gitdir: ../checkout/.git/worktrees/tree\n");
		const stands = worktree("gitdir: ../checkout/.git/worktrees/tree\n");
		mkdirSync(join(stands, "..", "checkout", ".git", "worktrees", "tree"), {
			recursive: true,
		});

		expect(checkoutGone(gone), "none beside it").toBe(true);
		expect(checkoutGone(stands), "one beside it").toBe(false);
	});

	it("isn't, where the git folder it names stands", () => {
		const elsewhere = folder(made, "elsewhere");
		const tree = worktree(`gitdir: ${elsewhere}\n`);

		expect(checkoutGone(tree), "its git folder stands").toBe(false);
	});

	it("isn't, where its .git names nothing, is a folder, is a link or isn't there", () => {
		const elsewhere = folder(made, "elsewhere");
		const pointer = `gitdir: ${join(elsewhere, "gone")}\n`;
		const unnamed = worktree("not a pointer\n");
		const empty = worktree("gitdir: \n");
		const clone = join(folder(made, "home"), "clone");
		mkdirSync(join(clone, ".git"), { recursive: true });
		const linked = join(folder(made, "home"), "linked");
		mkdirSync(linked);
		writeFileSync(join(elsewhere, "pointer"), pointer);
		symlinkSync(join(elsewhere, "pointer"), join(linked, ".git"));
		const bare = folder(made, "bare");

		expect(checkoutGone(unnamed), "no pointer").toBe(false);
		expect(checkoutGone(empty), "a pointer at nothing").toBe(false);
		expect(checkoutGone(clone), "a clone of its own").toBe(false);
		expect(checkoutGone(linked), "a link to a pointer").toBe(false);
		expect(checkoutGone(bare), "no .git at all").toBe(false);
		expect(checkoutGone(join(bare, "none")), "no folder").toBe(false);
	});
});
