// When a tree last moved, as the sweep's memory of a keep reads it.
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { treeMovedAt } from "../../../lib/core/work/in-use.ts";

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "in-use-moved-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** Put `path`'s last change at `at`, in seconds since the epoch. */
function changedAt(path: string, at: number): void {
	utimesSync(path, at, at);
}

/** A tree whose checkout holds a git folder with a HEAD and its log. */
function withGit(name: string, checkout = ""): { tree: string; git: string } {
	const tree = join(root, name);
	const git = join(tree, checkout, ".git");
	mkdirSync(join(git, "logs"), { recursive: true });
	for (const one of ["HEAD", "index", join("logs", "HEAD")]) {
		writeFileSync(join(git, one), "");
		changedAt(join(git, one), 1_000);
	}
	return { tree, git };
}

describe("when a tree last moved", () => {
	it("is its HEAD's last change, where the tree has git", () => {
		const { tree, git } = withGit("headed");
		changedAt(join(git, "HEAD"), 5_000);

		expect(treeMovedAt(tree)).toBe(5_000_000);
	});

	it("is its HEAD's log's last change, where that is later", () => {
		const { tree, git } = withGit("logged");
		changedAt(join(git, "logs", "HEAD"), 7_000);

		expect(treeMovedAt(tree)).toBe(7_000_000);
	});

	it("leaves its index out, which any status rewrites", () => {
		const { tree, git } = withGit("indexed");
		changedAt(join(git, "index"), 9_000);

		expect(treeMovedAt(tree)).toBe(1_000_000);
	});

	it("reads a checkout that is a src folder inside the tree", () => {
		const { tree, git } = withGit("inside", "src");
		changedAt(join(git, "HEAD"), 6_000);

		expect(treeMovedAt(tree)).toBe(6_000_000);
	});

	it("is the later of its folder and its src folder, with no git to say", () => {
		const tree = join(root, "plain");
		mkdirSync(join(tree, "src"), { recursive: true });
		changedAt(tree, 2_000);
		changedAt(join(tree, "src"), 3_000);

		expect(treeMovedAt(tree)).toBe(3_000_000);
	});

	it("is no time at all for a folder that isn't there", () => {
		expect(treeMovedAt(join(root, "gone"))).toBe(0);
	});
});
