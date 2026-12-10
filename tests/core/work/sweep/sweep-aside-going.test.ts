/**
 * A tree a sweep was putting aside when the run ended: moved aside,
 * its record forgotten, git's index of it part way to holding every
 * file. The next run finds the note the last one left beside its
 * lock and puts all three back before it judges anything, so the
 * tree's work stands where its session left it.
 * Against a real repository and remote, as the other ended cases are.
 */

import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	ASIDE_GOING,
	CAME_HOME,
	noteGoing,
} from "../../../../lib/core/work/sweep-aside-going.ts";
import { INDEX_BEFORE } from "../../../../lib/core/work/sweep-put-aside.ts";
import { moveAside } from "../../../../lib/core/work/sweep-take.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	disposeAll,
	landed,
	settleWork,
	setUp,
} from "../support/sweep-live.ts";

afterEach(disposeAll);

describe("a tree a run ended on while its work was being put aside", () => {
	it("is back at its path with its index and its record, and kept", async () => {
		const { main, memory, lockPath, cut, sweep } = await setUp();
		const tree = await landed(cut, "left-part-aside");
		writeFileSync(join(tree, "README.md"), "changed and never committed\n");
		writeFileSync(join(tree, "notes.txt"), "only here\n");
		await settleWork(tree, "README.md", "notes.txt");
		const status = await git(tree, "status", "--porcelain");
		await settleWork(tree, "README.md", "notes.txt");
		const record = memory.recall().find((held) => held.path === tree);
		if (record === undefined) throw new Error("the tree has no record");
		// What a run leaves that ends between the index's copy and its
		// return: the tree aside, the record gone, everything staged.
		const moved = moveAside(tree, `${tree}.going-0badc0de`, main);
		if (typeof moved === "string") throw new Error(moved);
		memory.forget(tree);
		const index = join(moved.gitDir, "index");
		const before = readFileSync(index);
		copyFileSync(index, join(moved.gitDir, INDEX_BEFORE));
		await git(moved.aside, "add", "-A");
		noteGoing(dirname(lockPath), { tree: record, moved });

		const outcome = await sweep([]);

		expect(existsSync(tree), `${tree} is back`).toBe(true);
		expect(existsSync(moved.aside), "nothing is left aside").toBe(false);
		expect(readFileSync(index).equals(before), "its index is as it was").toBe(
			true,
		);
		expect(await git(tree, "status", "--porcelain")).toBe(status);
		expect(memory.recall().map((held) => held.path)).toContain(tree);
		expect(outcome.kept).toContainEqual({ path: tree, why: CAME_HOME });
		expect(
			existsSync(join(dirname(lockPath), ASIDE_GOING)),
			"the note is spent",
		).toBe(false);
	});
});
