/**
 * Each quest's status for a reader that must not call a quest's folder
 * nobody's: said only where every quest was read.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { questStatusesAt } from "../../../../extensions/quest-workflow/claims.ts";

const DONE = "QEST-20261201-AAAAAA";
const LIVE = "QEST-20261201-BBBBBB";
const TORN = "QEST-20261201-CCCCCC";

let root = "";
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "quest-statuses-"));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** A quest's record of this status under `store`. */
function quest(store: string, id: string, status: string): void {
	const dir = join(store, id);
	mkdirSync(dir, { recursive: true });
	writeFileSync(
		join(dir, "README.md"),
		[
			"---",
			`id: ${id}`,
			"kind: quest",
			"parent: null",
			`status: ${status}`,
			"priority: active",
			"rank: 1",
			"started: 2026-12-01",
			"updated: 2026-12-01",
			"aliases: []",
			"sessions: []",
			"---",
			"",
			"# A Quest",
			"",
		].join("\n"),
	);
}

describe("questStatusesAt", () => {
	it("says each quest's status at a quests root that is not the data folder's", () => {
		const store = join(root, "kept-elsewhere");
		quest(store, DONE, "concluded");
		quest(store, LIVE, "active");

		expect([...(questStatusesAt(store) ?? [])].sort()).toEqual([
			[DONE, "concluded"],
			[LIVE, "active"],
		]);
	});

	it("says none at a root that holds no quest", () => {
		const store = join(root, "empty");
		mkdirSync(store);

		expect(questStatusesAt(store)?.size).toBe(0);
	});

	it("says nothing where the root is not there, or is no folder", () => {
		writeFileSync(join(root, "a-file"), "x");

		expect(questStatusesAt(join(root, "never-made"))).toBeUndefined();
		expect(questStatusesAt(join(root, "a-file"))).toBeUndefined();
	});

	it("says nothing where one quest's record can't be read, since it would read as no quest", () => {
		const store = join(root, "torn");
		quest(store, DONE, "concluded");
		mkdirSync(join(store, TORN));
		writeFileSync(join(store, TORN, "README.md"), "no front matter here\n");

		expect(questStatusesAt(store)).toBeUndefined();
	});
});
