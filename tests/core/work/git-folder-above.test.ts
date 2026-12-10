/**
 * The git folder a path's checkout shares with its siblings, read
 * from the files alone: a checkout's own, a worktree's through its
 * `.git` file, and a bare repository's.
 */

import { execFileSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { gitFolderAbove } from "../../../lib/core/work/git-folder-above.ts";

let root: string;
beforeEach(() => {
	root = realpathSync(mkdtempSync(join(tmpdir(), "git-folder-above-")));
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

	// What stands above the run's temp folder is the machine's: where
	// that is a checkout, a plain folder answers as the root does.
	it("is no more than the folders above hold, or nothing where a .git file says nothing", () => {
		mkdirSync(join(root, "plain", "deep"), { recursive: true });
		mkdirSync(join(root, "odd"));
		writeFileSync(join(root, "odd", ".git"), "not a pointer\n");

		expect(gitFolderAbove(join(root, "plain", "deep"))).toBe(
			gitFolderAbove(root),
		);
		expect(gitFolderAbove(join(root, "odd"))).toBe(undefined);
	});

	it("is read from a .git file that names its folder from the tree", () => {
		const git = bare(join(root, "repo", ".git"));
		const own = join(git, "worktrees", "a");
		mkdirSync(own, { recursive: true });
		writeFileSync(join(own, "commondir"), "../..\n");
		mkdirSync(join(root, "trees", "a"), { recursive: true });
		writeFileSync(
			join(root, "trees", "a", ".git"),
			"gitdir: ../../repo/.git/worktrees/a\n",
		);

		expect(gitFolderAbove(join(root, "trees", "a"))).toBe(git);
	});

	it("is the folder a .git file names, where that folder names no other", () => {
		const own = bare(join(root, "repo", ".git", "modules", "part"));
		mkdirSync(join(root, "repo", "part"), { recursive: true });
		writeFileSync(
			join(root, "repo", "part", ".git"),
			"gitdir: ../.git/modules/part\n",
		);

		expect(gitFolderAbove(join(root, "repo", "part"))).toBe(own);
	});

	// Read whole, a pipe held the reader until something wrote to it.
	it("opens no pipe and no file past what git writes there", () => {
		const own = join(root, "own");
		mkdirSync(own);
		execFileSync("mkfifo", [join(own, "commondir")]);
		mkdirSync(join(root, "piped"));
		writeFileSync(join(root, "piped", ".git"), `gitdir: ${own}\n`);
		mkdirSync(join(root, "long"));
		writeFileSync(
			join(root, "long", ".git"),
			`gitdir: ${own}\n${"x".repeat(70_000)}`,
		);

		expect(gitFolderAbove(join(root, "piped"))).toBe(own);
		expect(gitFolderAbove(join(root, "long"))).toBe(undefined);
	});

	// Git runs in the folder a link leads to, not the one its name
	// sits under.
	it("is read by the folders really above a path that goes through a link", () => {
		const road = bare(join(root, "road", ".git"));
		const other = bare(join(root, "other", ".git"));
		mkdirSync(join(root, "other", "pkg"));
		mkdirSync(join(root, "road", "vendor"));
		symlinkSync(join(root, "other", "pkg"), join(root, "road", "vendor", "x"));
		symlinkSync(join(root, "road"), join(root, "linked"));

		expect(gitFolderAbove(join(root, "road", "vendor", "x"))).toBe(other);
		expect(gitFolderAbove(join(root, "linked", "not", "made"))).toBe(road);
	});
});
