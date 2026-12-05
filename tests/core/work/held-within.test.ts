/**
 * Which worktrees a held path holds beside itself: those inside a held
 * folder git doesn't list, down to the first.
 */

import { describe, expect, it } from "vitest";
import { heldWithin } from "../../../lib/core/work/held-within.ts";

const LISTED = [
	"/repo",
	"/repo/.worktrees/spare",
	"/trees/quest/src",
	"/trees/quest/src/.worktrees/under",
	"/trees/quest-2/src",
	"/trees/deep/a/b/src",
];

describe("what a held path holds beside itself", () => {
	it("holds the tree inside a held folder git doesn't list, however deep", () => {
		const within = heldWithin(["/trees/quest", "/trees/deep"], LISTED);

		expect(LISTED.filter(within)).toEqual([
			"/trees/quest/src",
			"/trees/deep/a/b/src",
		]);
	});

	it("holds nothing beside a held path git lists, the main checkout or a worktree", () => {
		const within = heldWithin(["/repo", "/trees/quest/src"], LISTED);

		expect(LISTED.filter(within)).toEqual([]);
	});

	it("holds nothing in a folder whose name only starts alike", () => {
		const within = heldWithin(["/trees/quest"], LISTED);

		expect(within("/trees/quest-2/src"), "another folder").toBe(false);
	});

	it("holds every first tree under a folder that holds several", () => {
		const within = heldWithin(["/trees"], LISTED);

		expect(LISTED.filter(within)).toEqual([
			"/trees/quest/src",
			"/trees/quest-2/src",
			"/trees/deep/a/b/src",
		]);
	});

	it("holds the tree inside a held folder that itself stands under a tree", () => {
		// The tree above the folder isn't between the folder and the tree.
		const listed = ["/repo", "/repo/notes/kept/src"];

		expect(listed.filter(heldWithin(["/repo/notes/kept"], listed))).toEqual([
			"/repo/notes/kept/src",
		]);
	});

	it("holds nothing where nothing is held", () => {
		expect(LISTED.filter(heldWithin([], LISTED))).toEqual([]);
	});
});
