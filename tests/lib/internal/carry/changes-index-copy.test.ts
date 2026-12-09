/**
 * The copy of a tree's index a carry adds to
 * (lib/internal/carry/changes.ts): that git reads the copy as it would
 * the tree's own index, and that an index which is there and couldn't
 * be copied refuses the carry, where a tree with none is taken from
 * nothing. Through real git.
 */

import {
	mkdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { patchChanges } from "../../../../lib/internal/carry/changes.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** A tree with a commit, and a folder for its patch. */
async function treeAndFolder() {
	const origin = await bareOrigin(made);
	const tree = await cloneAt(origin, join(folder(made, "home"), "app"));
	await commit(tree, "work.txt", "aaaa\n");
	return { tree, into: folder(made, "into") };
}

/** The whole second a time in milliseconds falls in. */
const secondOf = (ms: number) => Math.floor(ms / 1000);

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * Adds `work.txt` in `tree` and then rewrites it in place to text of
 * the same length, both within one second of the clock: the index
 * entry's size and times then match the edited file's, and only git's
 * look at the index file's own time has it read the file. Answers
 * whether it came about within its tries.
 */
async function editedInTheSecondItWasAdded(tree: string): Promise<boolean> {
	const file = join(tree, "work.txt");
	for (let tries = 0; tries < 20; tries++) {
		// From the start of a second, so the add and the edit share it.
		await pause(1000 - (Date.now() % 1000));
		// Another text first, so the add below has an entry to write.
		writeFileSync(file, "cccc\n");
		await git(tree, "add", "work.txt");
		writeFileSync(file, "aaaa\n");
		await git(tree, "add", "work.txt");
		writeFileSync(file, "bbbb\n");
		const edited = statSync(file);
		const index = statSync(join(tree, ".git", "index"));
		const second = secondOf(index.mtimeMs);
		if (
			secondOf(edited.mtimeMs) === second &&
			secondOf(edited.ctimeMs) === second
		) {
			return true;
		}
	}
	return false;
}

/** An exec answering as `answer` does for git's words, and as real git otherwise. */
function answering(
	answer: (args: readonly string[]) => ReturnType<Exec> | undefined,
): Exec {
	return (command, args) => answer(args) ?? exec(command, args);
}

describe("the copy of its index a carry adds to", () => {
	// Git tells an edit that keeps a file's size and second only by the
	// index file's own time: an entry no older than its index is read
	// again. A copy made a second later made every entry look older, so
	// the edit went with no carry, and letting the tree go, which copies
	// the same way, deleted it (run on git 2.56.1, 9 December; council
	// 000091 on #3120). The tree's own `git diff` shows the edit.
	it("takes an edit of the same length made in the second its file was last added", async () => {
		const { tree, into } = await treeAndFolder();
		expect(
			await editedInTheSecondItWasAdded(tree),
			"the add and the edit fell in one second",
		).toBe(true);
		// Past that second, as a carry comes: a copy made within it would
		// be as young as the entry and read the file whatever its time.
		await pause(1100);

		const patched = await patchChanges(exec, tree, into, "app");

		expect(patched).toEqual({ kind: "patched", patch: "app.patch" });
		expect(readFileSync(join(into, "app.patch"), "utf8")).toMatch(/^\+bbbb$/mu);
	});

	// With no copy, git starts from an empty index and ends well. In a
	// sparse checkout that index holds only the files that stand, so the
	// patch says every file the checkout leaves out was removed, and an
	// arrival applies it (council 000091 on #3120).
	it("refuses where git can't say which file its index is", async () => {
		const { tree, into } = await treeAndFolder();
		writeFileSync(join(tree, "work.txt"), "edited since the commit\n");
		const unsaid = answering((args) =>
			args.includes("--git-path")
				? Promise.resolve({ code: 1, stdout: "", stderr: "it never started" })
				: undefined,
		);

		const patched = await patchChanges(unsaid, tree, into, "app");

		expect(patched).toEqual({
			kind: "refused",
			reason: expect.stringMatching(/copy its index: it never started$/u),
		});
	});

	it("refuses where its index is there and can't be copied", async () => {
		const { tree, into } = await treeAndFolder();
		writeFileSync(join(tree, "work.txt"), "edited since the commit\n");
		// A folder where the index is said to be: there, and no file to copy.
		const blocked = join(folder(made, "blocked"), "index");
		mkdirSync(blocked);
		const elsewhere = answering((args) =>
			args.includes("--git-path")
				? Promise.resolve({ code: 0, stdout: `${blocked}\n`, stderr: "" })
				: undefined,
		);

		const patched = await patchChanges(elsewhere, tree, into, "app");

		expect(patched).toEqual({
			kind: "refused",
			reason: expect.stringMatching(/copy its index: /u),
		});
	});

	it("takes a tree with no index yet from nothing", async () => {
		const { tree, into } = await treeAndFolder();
		rmSync(join(tree, ".git", "index"));
		writeFileSync(join(tree, "work.txt"), "edited since the commit\n");

		const patched = await patchChanges(exec, tree, into, "app");

		expect(patched).toEqual({ kind: "patched", patch: "app.patch" });
		expect(readFileSync(join(into, "app.patch"), "utf8")).toMatch(
			/^\+edited since the commit$/mu,
		);
	});
});
