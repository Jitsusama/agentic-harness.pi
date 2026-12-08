/**
 * Which trees a carry leaves on this machine: one gone from here and
 * one on no branch, each told without guessing from a git that failed.
 */

import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import {
	goneCheckoutOf,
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

// A worktree's `.git` is a file naming its entry in the git folder of
// the checkout it was cut from. Read from the disk, since git ends the
// same way whatever made it give up; and of the checkout itself, since
// an entry that was pruned says nothing of the checkout.
describe("the checkout a worktree was cut from, where it is gone", () => {
	/** A folder whose `.git` is a file saying `pointer`. */
	function worktree(pointer: string): string {
		const tree = join(folder(made, "home"), "tree");
		mkdirSync(tree);
		writeFileSync(join(tree, ".git"), pointer);
		return tree;
	}

	it("is the folder above the git folder its .git names an entry in, where that isn't there", () => {
		const elsewhere = folder(made, "elsewhere");
		const tree = worktree(
			`gitdir: ${join(elsewhere, "app", ".git", "worktrees", "tree")}\n`,
		);

		expect(goneCheckoutOf(tree)).toBe(join(elsewhere, "app"));
	});

	// A bare store has no `.git` of its own: its entries lie in it.
	it("is the store itself, for a worktree cut from a bare one that isn't there", () => {
		const elsewhere = folder(made, "elsewhere");
		const tree = worktree(
			`gitdir: ${join(elsewhere, "store.git", "worktrees", "tree")}\n`,
		);

		expect(goneCheckoutOf(tree)).toBe(join(elsewhere, "store.git"));
	});

	it("reads an entry named from the tree itself", () => {
		const gone = worktree("gitdir: ../checkout/.git/worktrees/tree\n");
		const stands = worktree("gitdir: ../checkout/.git/worktrees/tree\n");
		mkdirSync(join(stands, "..", "checkout", ".git", "worktrees", "tree"), {
			recursive: true,
		});

		expect(goneCheckoutOf(gone), "none beside it").toBe(
			join(realpathSync(gone), "..", "checkout"),
		);
		expect(goneCheckoutOf(stands), "one beside it").toBeUndefined();
	});

	// Git reads a pointer from the folder as the disk names it, so a
	// checkout that stands beside the tree isn't gone for a link's sake.
	it("reads such an entry from the tree as its links lead, not as its path is written", () => {
		const real = folder(made, "real");
		mkdirSync(join(real, "a", "tree"), { recursive: true });
		writeFileSync(
			join(real, "a", "tree", ".git"),
			"gitdir: ../checkout/.git/worktrees/tree\n",
		);
		mkdirSync(join(real, "a", "checkout", ".git"), { recursive: true });
		const linked = join(folder(made, "links"), "tree");
		symlinkSync(join(real, "a", "tree"), linked);

		expect(goneCheckoutOf(linked)).toBeUndefined();
	});

	// Git drops the line ends from a pointer and nothing else, so a
	// space before the path is part of the path: one git follows to a
	// gitdir inside the tree isn't read here as a checkout elsewhere.
	it("reads a space before the path as part of it, as git does", () => {
		const elsewhere = folder(made, "elsewhere");
		const entry = join(elsewhere, "gone", ".git", "worktrees", "tree");
		const inside = worktree(`gitdir:  ${entry}\n`);
		mkdirSync(join(inside, ` ${entry}`), { recursive: true });
		const nowhere = worktree(`gitdir:  ${entry}\r\n`);

		expect(
			goneCheckoutOf(inside),
			"a gitdir that stands in it",
		).toBeUndefined();
		expect(goneCheckoutOf(nowhere), "none there, its line ends dropped").toBe(
			join(realpathSync(nowhere), ` ${elsewhere}`, "gone"),
		);
	});

	// Git takes a pointer only where the file begins with it.
	it("is none where the pointer isn't what its .git begins with", () => {
		const elsewhere = folder(made, "elsewhere");
		const entry = join(elsewhere, "gone", ".git", "worktrees", "tree");
		const later = worktree(`not a pointer\ngitdir: ${entry}\n`);
		const twice = worktree(`gitdir: ${entry}\ngitdir: ${entry}\n`);

		expect(goneCheckoutOf(later), "on its second line").toBeUndefined();
		expect(goneCheckoutOf(twice), "two lines of it").toBeUndefined();
	});

	// `git worktree prune` takes the entry and leaves the checkout, and
	// with it any branch the snapshot was put on: nothing there is gone.
	it("is none where only its entry is gone and the checkout stands", () => {
		const elsewhere = folder(made, "elsewhere");
		mkdirSync(join(elsewhere, "app", ".git"), { recursive: true });
		const pruned = worktree(
			`gitdir: ${join(elsewhere, "app", ".git", "worktrees", "tree")}\n`,
		);
		const emptied = folder(made, "emptied");
		mkdirSync(join(emptied, "app"));
		const bare = worktree(
			`gitdir: ${join(emptied, "app", ".git", "worktrees", "tree")}\n`,
		);

		expect(goneCheckoutOf(pruned), "its git folder stands").toBeUndefined();
		expect(goneCheckoutOf(bare), "its folder stands").toBeUndefined();
	});

	it("is none where a file stands in the checkout's place", () => {
		const elsewhere = folder(made, "elsewhere");
		writeFileSync(join(elsewhere, "app"), "");
		const tree = worktree(
			`gitdir: ${join(elsewhere, "app", ".git", "worktrees", "tree")}\n`,
		);

		expect(goneCheckoutOf(tree)).toBeUndefined();
	});

	// Only a worktree's pointer names a checkout: a submodule's names its
	// modules folder, and anything else names what whoever wrote it chose.
	it("is none where its .git names no worktree's entry, there or not", () => {
		const elsewhere = folder(made, "elsewhere");
		const stands = worktree(`gitdir: ${elsewhere}\n`);
		const module = worktree(
			`gitdir: ${join(elsewhere, "gone", ".git", "modules", "tree")}\n`,
		);
		const plain = worktree(`gitdir: ${join(elsewhere, "gone", ".git")}\n`);

		expect(goneCheckoutOf(stands), "a folder that stands").toBeUndefined();
		expect(goneCheckoutOf(module), "a submodule's").toBeUndefined();
		expect(goneCheckoutOf(plain), "a git folder itself").toBeUndefined();
	});

	it("isn't, where its .git names nothing, is a folder, is a link or isn't there", () => {
		const elsewhere = folder(made, "elsewhere");
		// One that would answer were the link followed.
		const pointer = `gitdir: ${join(elsewhere, "gone", ".git", "worktrees", "tree")}\n`;
		const unnamed = worktree("not a pointer\n");
		const empty = worktree("gitdir: \n");
		const clone = join(folder(made, "home"), "clone");
		mkdirSync(join(clone, ".git"), { recursive: true });
		const linked = join(folder(made, "home"), "linked");
		mkdirSync(linked);
		writeFileSync(join(elsewhere, "pointer"), pointer);
		symlinkSync(join(elsewhere, "pointer"), join(linked, ".git"));
		const bare = folder(made, "bare");

		expect(goneCheckoutOf(unnamed), "no pointer").toBeUndefined();
		expect(goneCheckoutOf(empty), "a pointer at nothing").toBeUndefined();
		expect(goneCheckoutOf(clone), "a clone of its own").toBeUndefined();
		expect(goneCheckoutOf(linked), "a link to a pointer").toBeUndefined();
		expect(goneCheckoutOf(bare), "no .git at all").toBeUndefined();
		expect(goneCheckoutOf(join(bare, "none")), "no folder").toBeUndefined();
	});
});
