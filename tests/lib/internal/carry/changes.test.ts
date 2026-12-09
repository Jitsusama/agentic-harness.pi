/**
 * The look a carry has git take at the files its index says to assume
 * unchanged, before the add that takes a tree's changes
 * (lib/internal/carry/changes.ts): what it must not stop on, what it
 * is told to stay out of, and that it looks in a tree large enough
 * for git to read in threads, whether or not a monitor tells that git
 * which files changed. Through real git. That an edit to such a file
 * in a small tree goes with the carry, and its tree is let go, is
 * settle.test.ts's.
 */

import {
	chmodSync,
	existsSync,
	mkdirSync,
	readFileSync,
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
	await commit(tree, "work.txt", "as committed\n");
	return { tree, into: folder(made, "into") };
}

/** Commits 1,200 more files in `tree`: past where git reads in threads. */
async function manyFiles(tree: string): Promise<void> {
	mkdirSync(join(tree, "many"));
	for (let at = 0; at < 1_200; at++) {
		writeFileSync(join(tree, "many", `${at}.txt`), `${at}\n`);
	}
	await git(tree, "add", "-A");
	await git(tree, "commit", "-q", "-m", "many files");
}

/**
 * What `work.txt` is edited to: longer than what was committed, since
 * git reads an edit of the same length, made in the second the file
 * was last added, as no change on an index copied a second later.
 */
const EDITED = "edited since the commit\n";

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

	// From about a thousand entries git reads its index's files in
	// threads before it looks, which mark each assumed file as read, and
	// the look then passed every one over: the edit went with no carry
	// and its tree was let go (run on git 2.56.1, 9 December: 900 files
	// carried it, 1,100 did not). Every other case here holds a few files.
	it("takes an edit to a file git is told to assume unchanged in a tree of over a thousand files, the tree's own mark left as it was", async () => {
		const { tree, into } = await treeAndFolder();
		await manyFiles(tree);
		await git(tree, "update-index", "--assume-unchanged", "work.txt");
		writeFileSync(join(tree, "work.txt"), EDITED);

		const patched = await patchChanges(exec, tree, into, "app");

		expect(patched).toEqual({ kind: "patched", patch: "app.patch" });
		expect(readFileSync(join(into, "app.patch"), "utf8")).toMatch(
			/^\+edited since the commit$/mu,
		);
		expect(
			await git(tree, "ls-files", "-v", "work.txt"),
			"the look was at a copy of the index",
		).toBe("h work.txt");
	});

	// A monitor (`core.fsmonitor`) tells git which files changed since
	// it last asked, and git looks at no other. In a tree it reads in
	// threads, the person's own git marks an assumed file as one the
	// monitor vouches for, its edit and all, and the look then passed it
	// over with its threads off: the edit went with no carry (run on git
	// 2.56.1, 9 December: with the same monitor a tree of 20 files
	// carried it; council 000088 on #3120).
	it("takes that edit in such a tree whose git keeps a monitor, which named the file to a status before the carry", async () => {
		const { tree, into } = await treeAndFolder();
		await manyFiles(tree);
		const kept = folder(made, "monitor");
		const edited = join(kept, "edited");
		const monitor = join(kept, "monitor.sh");
		// As git asks a monitor (version 2): a token, then each path that
		// changed since the last. It names the file once, after its edit.
		writeFileSync(
			monitor,
			[
				"#!/bin/sh",
				"printf 'token-%s\\0' \"$$\"",
				`if [ -f '${edited}' ]; then`,
				`\trm -f '${edited}'`,
				"\tprintf 'work.txt\\0'",
				"fi",
				"",
			].join("\n"),
		);
		chmodSync(monitor, 0o755);
		await git(tree, "config", "core.fsmonitor", monitor);
		await git(tree, "status", "--porcelain");
		await git(tree, "update-index", "--assume-unchanged", "work.txt");
		writeFileSync(join(tree, "work.txt"), EDITED);
		writeFileSync(edited, "");
		// The person's own git, which hears of the edit and writes its index.
		await git(tree, "status", "--porcelain");
		// Before the carry, whose own add asks the same monitor.
		expect(existsSync(edited), "the monitor named the file to that git").toBe(
			false,
		);

		const patched = await patchChanges(exec, tree, into, "app");

		expect(patched).toEqual({ kind: "patched", patch: "app.patch" });
		expect(readFileSync(join(into, "app.patch"), "utf8")).toMatch(
			/^\+edited since the commit$/mu,
		);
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
