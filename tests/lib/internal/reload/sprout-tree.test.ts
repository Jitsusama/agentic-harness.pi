/**
 * Whether the tree a sprout's seat runs in is the one a start made
 * again would take, over real folders.
 */

import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	CUT_TAKES_MOVED_ENV,
	treeMoved,
} from "../../../../lib/internal/reload/sprout-tree.ts";

const NAME = "sprout-1796760210339-73680d05";
const made: string[] = [];

afterEach(async () => {
	for (const dir of made.splice(0)) {
		await rm(dir, { recursive: true, force: true });
	}
});

/**
 * A folder `zone` deep in a tree under `top`, whose HEAD reads `head`;
 * no tree at all where `head` is left out.
 */
function treeAt(top: string, head?: string, zone = "system/zone"): string {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "sprout-tree-")));
	made.push(root);
	const src = join(root, top, "src");
	mkdirSync(join(src, zone), { recursive: true });
	if (head !== undefined) {
		mkdirSync(join(src, ".git"));
		writeFileSync(join(src, ".git", "HEAD"), head);
	}
	return join(src, zone);
}

describe("the tree a sprout's seat runs in", () => {
	it("is taken where it stands on its sprout's branch", () => {
		const folder = treeAt(`w-${NAME}`, `ref: refs/heads/${NAME}\n`);

		expect(treeMoved(folder, {})).toBeUndefined();
	});

	it("is not where it stands on another branch, which is named", () => {
		const folder = treeAt(`w-${NAME}`, "ref: refs/heads/joel/a-work-branch\n");

		expect(treeMoved(folder, {})).toBe(
			`its tree was cut as ${NAME} and stands on joel/a-work-branch, which a start made again would not take, and would begin outside it`,
		);
	});

	it("is not where it stands on no branch, as a change checked out does", () => {
		const folder = treeAt(`w-${NAME}`, `${"e4".repeat(20)}\n`);

		expect(treeMoved(folder, {})).toBe(
			`its tree was cut as ${NAME} and stands on no branch, which a start made again would not take, and would begin outside it`,
		);
	});

	it("is told by a folder named for the sprout alone, too", () => {
		const folder = treeAt(NAME, "ref: refs/heads/main\n");

		expect(treeMoved(folder, {})).toContain("stands on main");
	});

	it("is read through a tree whose own folder is kept elsewhere", () => {
		const folder = treeAt(`w-${NAME}`);
		const src = join(folder, "..", "..");
		const kept = join(src, "..", "kept");
		mkdirSync(kept);
		writeFileSync(join(kept, "HEAD"), "ref: refs/heads/other\n");
		writeFileSync(join(src, ".git"), `gitdir: ${kept}\n`);

		expect(treeMoved(folder, {})).toContain("stands on other");
	});

	it("is judged by the tree nearest its sprout's folder, not one within it", () => {
		const folder = treeAt(`w-${NAME}`, `ref: refs/heads/${NAME}\n`);
		// A clone of something else, made inside the tree.
		mkdirSync(join(folder, ".git"));
		writeFileSync(join(folder, ".git", "HEAD"), "ref: refs/heads/main\n");

		expect(treeMoved(folder, {})).toBeUndefined();
	});

	it("is not where what it stands on can't be read", () => {
		const folder = treeAt(`w-${NAME}`);
		mkdirSync(join(folder, "..", "..", ".git"));

		expect(treeMoved(folder, {})).toBe(
			`its tree was cut as ${NAME}, and what it stands on can't be read, so whether a start made again would take it can't be told`,
		);
	});

	it("is nothing to look at where no tree stands beneath its sprout's folder", () => {
		expect(treeMoved(treeAt(`w-${NAME}`), {})).toBeUndefined();
	});

	it("is nothing to look at where no sprout's name leads to the folder", () => {
		const folder = treeAt("w-a-quests-own-tree", "ref: refs/heads/a-branch\n");

		expect(treeMoved(folder, {})).toBeUndefined();
	});

	it("is nothing to look at on a room whose cut takes a tree that moved", () => {
		const folder = treeAt(`w-${NAME}`, "ref: refs/heads/a-work-branch\n");

		expect(treeMoved(folder, { [CUT_TAKES_MOVED_ENV]: "1" })).toBeUndefined();
	});

	it.each([undefined, "a/part/of/a/path"])(
		"is nothing to look at for %j, which names no whole folder",
		(folder) => {
			expect(treeMoved(folder, {})).toBeUndefined();
		},
	);
});
