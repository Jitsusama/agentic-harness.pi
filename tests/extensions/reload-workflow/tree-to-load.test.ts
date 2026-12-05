/**
 * The tree a reload is asked to load: the one named, the one running
 * when none is named, and none where pi's settings name no install to
 * swap a tree for, as on a room.
 */

import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	INSTALLED,
	runningTree,
	treeToLoad,
} from "../../../extensions/reload-workflow/transitions.ts";

let root: string;

beforeEach(() => {
	root = realpathSync(mkdtempSync(join(tmpdir(), "tree-to-load-")));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** A folder under the test's root holding a package of this name. */
function packaged(folder: string, name = "agentic-harness.pi"): string {
	const at = join(root, folder);
	mkdirSync(at, { recursive: true });
	writeFileSync(join(at, "package.json"), JSON.stringify({ name }));
	return at;
}

describe("the tree a reload loads", () => {
	it("is the tree running now when none is named, so a tree being edited is loaded again", () => {
		const install = packaged("install");
		const tree = packaged("tree");

		expect(treeToLoad(undefined, { root: tree, install }, root, root)).toBe(
			tree,
		);
		expect(treeToLoad("", { root: tree, install }, root, root)).toBe(tree);
		expect(treeToLoad("null", { root: tree, install }, root, root)).toBe(tree);
	});

	it("is none when none is named and the install runs", () => {
		const install = packaged("install");

		expect(
			treeToLoad(undefined, { root: install, install }, root, root),
		).toBeUndefined();
	});

	// A room's pi is started with `-e` on a store path: on 5 December
	// eight seats asked to reload with nothing named were each refused
	// for settings that name no package.
	it("is none when none is named, pi's settings name no install and a store copy nothing here can change runs", () => {
		const started = packaged("store-path");
		const asked: string[] = [];

		expect(
			treeToLoad(undefined, { root: started }, root, root, (path) => {
				asked.push(path);
				return true;
			}),
		).toBeUndefined();
		expect(asked, "asked of what runs").toEqual([started]);
		expect(runningTree({ root: started }, () => true)).toBeUndefined();
	});

	// Settings that can't be read just now name no install either, and a
	// pi started with `-e` on a checkout has none: dropping the tree
	// then would load other code than was asked for, or load an edited
	// tree unchecked.
	it("is the tree running now when none is named and no install is named, where that tree can be changed", () => {
		const tree = packaged("tree");

		expect(treeToLoad(undefined, { root: tree }, root, root)).toBe(tree);
		expect(runningTree({ root: tree }, () => false)).toBe(tree);
	});

	it("is the tree running now though it is a store copy, where an install is named", () => {
		const install = packaged("install");
		const tree = packaged("tree");

		expect(runningTree({ root: tree, install }, () => true)).toBe(tree);
		expect(
			runningTree({ root: install, install }, () => false),
			"the install itself is no tree",
		).toBeUndefined();
	});

	it("is none for the install, by its word or by its path", () => {
		const install = packaged("install");
		const tree = packaged("tree");

		expect(
			treeToLoad(INSTALLED, { root: tree, install }, root, root),
		).toBeUndefined();
		expect(
			treeToLoad(install, { root: tree, install }, root, root),
		).toBeUndefined();
	});

	it("is the tree named, by a path from the folder asked in or from home", () => {
		const install = packaged("install");
		const tree = packaged("work/tree");

		expect(
			treeToLoad("work/tree", { root: install, install }, root, root),
		).toBe(tree);
		expect(
			treeToLoad("~/work/tree", { root: install, install }, "/", root),
		).toBe(tree);
	});

	it("refuses a folder that is no checkout of this package", () => {
		const install = packaged("install");
		const other = packaged("other", "something-else");

		expect(() =>
			treeToLoad(other, { root: install, install }, root, root),
		).toThrow(/is not a checkout of agentic-harness\.pi/);
	});
});
