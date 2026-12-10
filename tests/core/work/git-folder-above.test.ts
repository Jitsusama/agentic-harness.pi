/**
 * The git folder a path's checkout shares with its siblings, read
 * from the files alone: a checkout's own, a worktree's through its
 * `.git` file, and a bare repository's.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { gitFolderAbove } from "../../../lib/core/work/git-folder-above.ts";

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "git-folder-above-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** A bare repository's folder at `at`, as git lays one. */
function bare(at: string): string {
	mkdirSync(join(at, "objects"), { recursive: true });
	mkdirSync(join(at, "refs"));
	writeFileSync(join(at, "HEAD"), "ref: refs/heads/main\n");
	return at;
}

describe("the git folder above a path", () => {
	it("is a checkout's own .git, from the checkout and from within it", () => {
		const git = bare(join(root, "repo", ".git"));
		mkdirSync(join(root, "repo", "src", "deep"), { recursive: true });

		expect(gitFolderAbove(join(root, "repo"))).toBe(git);
		expect(gitFolderAbove(join(root, "repo", "src", "deep"))).toBe(git);
	});

	it("is the repository's, for a worktree whose .git file names its own", () => {
		const git = bare(join(root, "store", "git"));
		const own = join(git, "worktrees", "a");
		mkdirSync(own, { recursive: true });
		writeFileSync(join(own, "commondir"), "../..\n");
		mkdirSync(join(root, "trees", "a", "src"), { recursive: true });
		writeFileSync(join(root, "trees", "a", ".git"), `gitdir: ${own}\n`);

		expect(gitFolderAbove(join(root, "trees", "a", "src"))).toBe(git);
	});

	it("is a bare repository's own folder, from inside it", () => {
		const git = bare(join(root, "store", "git"));

		expect(gitFolderAbove(git)).toBe(git);
		expect(gitFolderAbove(join(git, "refs"))).toBe(git);
	});

	it("is found from a path not made yet, by the folders above it", () => {
		const git = bare(join(root, "repo", ".git"));

		expect(gitFolderAbove(join(root, "repo", "not", "made"))).toBe(git);
	});

	it("is nothing where no folder above holds one, or a .git file says nothing", () => {
		mkdirSync(join(root, "plain", "deep"), { recursive: true });
		mkdirSync(join(root, "odd"));
		writeFileSync(join(root, "odd", ".git"), "not a pointer\n");

		expect(gitFolderAbove(join(root, "plain", "deep"))).toBe(undefined);
		expect(gitFolderAbove(join(root, "odd"))).toBe(undefined);
	});
});
