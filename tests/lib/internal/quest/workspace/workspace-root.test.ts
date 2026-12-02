import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cacheDir } from "../../../../../lib/internal/paths.ts";
import { questWorkspacesRoot } from "../../../../../lib/internal/quest/workspace/workspace-root.ts";

describe("questWorkspacesRoot", () => {
	let original: string | undefined;

	beforeEach(() => {
		original = process.env.PI_QUEST_WORKSPACES;
	});

	afterEach(() => {
		if (original === undefined) delete process.env.PI_QUEST_WORKSPACES;
		else process.env.PI_QUEST_WORKSPACES = original;
	});

	it("keeps workspaces in the cache folder when none is named", () => {
		delete process.env.PI_QUEST_WORKSPACES;
		expect(questWorkspacesRoot()).toBe(cacheDir("quest-workspace"));
	});

	it("keeps workspaces where PI_QUEST_WORKSPACES names, as a room's shared store", () => {
		// A quest given to a cloud room lands its scratch where the room's
		// node writes, which the room names to its sessions here.
		process.env.PI_QUEST_WORKSPACES = "/world/node/cache/quest-workspace";
		expect(questWorkspacesRoot()).toBe("/world/node/cache/quest-workspace");
	});
});
