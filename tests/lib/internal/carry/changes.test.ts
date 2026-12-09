/**
 * The look a carry has git take at the files its index says to assume
 * unchanged, before the add that takes a tree's changes
 * (lib/internal/carry/changes.ts): what it must not stop on, and what
 * it is told to stay out of. Through real git. That an edit to such a
 * file goes with the carry is settle.test.ts's.
 */

import { readFileSync } from "node:fs";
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
	await commit(tree, "work.txt", "as committed\n");
	return { tree, into: folder(made, "into") };
}

describe("the look at assumed files before a carry's add", () => {
	// Git's look ends badly at an entry left unmerged unless told to
	// pass it (run on git 2.56.1), and a tree mid-merge carried before.
	it("passes a conflict left in the index, which the add then takes as it stands", async () => {
		const { tree, into } = await treeAndFolder();
		await git(tree, "checkout", "-q", "-b", "side");
		await commit(tree, "work.txt", "one side\n");
		await git(tree, "checkout", "-q", "-");
		await commit(tree, "work.txt", "the other side\n");
		// Ends badly, the conflict left in the index and the file.
		await exec("git", ["-C", tree, "merge", "-q", "side"]);

		const patched = await patchChanges(exec, tree, into, "app");

		expect(patched).toEqual({ kind: "patched", patch: "app.patch" });
		expect(
			readFileSync(join(into, "app.patch"), "utf8"),
			"the file went with its conflict marked",
		).toMatch(/^\+<<<<<<< /mu);
	});

	// A submodule's folder is one a carry's git is kept out of on a
	// cloud room; this look is told to stay out of each wherever it runs.
	it("is told to look into no submodule", async () => {
		const { tree, into } = await treeAndFolder();
		const asked: string[][] = [];
		const through: Exec = (command, args) => {
			asked.push(args);
			return exec(command, args);
		};

		await patchChanges(through, tree, into, "app");

		const look = asked.find((args) => args.includes("--really-refresh")) ?? [];
		expect(
			look.indexOf("--ignore-submodules"),
			"said before the look, where git heeds it",
		).toBeGreaterThanOrEqual(0);
		expect(look.indexOf("--ignore-submodules")).toBeLessThan(
			look.indexOf("--really-refresh"),
		);
	});
});
