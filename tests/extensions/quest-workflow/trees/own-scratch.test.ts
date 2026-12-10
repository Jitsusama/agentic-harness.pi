/**
 * The quest whose scratch a session's commands write: the loaded one,
 * and for a fenced session the one it started on.
 */

import { describe, expect, it } from "vitest";
import {
	ownScratchQuest,
	ownScratchSaid,
} from "../../../../extensions/quest-workflow/own-scratch.ts";

const FIRST = "QEST-20261022-FIRST1";
const OTHER = "QEST-20261022-OTHER1";

describe("the quest whose scratch a session's commands write", () => {
	it("is the loaded quest's for a session that isn't fenced", () => {
		const held = {};

		expect(ownScratchQuest(FIRST, false, held)).toBe(FIRST);
		expect(ownScratchQuest(OTHER, false, held)).toBe(OTHER);
		expect(ownScratchQuest(null, false, held)).toBe(null);
	});

	it("stays the first quest a fenced session held, whichever it loads after", () => {
		const held = {};

		expect(ownScratchQuest(FIRST, true, held)).toBe(FIRST);
		// The fence takes as its own the scratch a command's TMPDIR names,
		// so a load would hand a fenced command another quest's scratch,
		// where that quest's own sessions run what they find.
		expect(ownScratchQuest(OTHER, true, held)).toBe(FIRST);
	});

	it("stays the first across a quest put down", () => {
		const held = {};
		ownScratchQuest(FIRST, true, held);

		expect(ownScratchQuest(null, true, held), "none loaded").toBe(null);
		expect(ownScratchQuest(OTHER, true, held)).toBe(FIRST);
	});

	it("is the first quest a fenced session loads, where it started on none", () => {
		const held = {};

		expect(ownScratchQuest(null, true, held)).toBe(null);
		expect(ownScratchQuest(OTHER, true, held)).toBe(OTHER);
	});

	it("holds nothing for a session that isn't fenced", () => {
		const held = {};
		ownScratchQuest(FIRST, false, held);

		expect(ownScratchQuest(OTHER, true, held)).toBe(OTHER);
	});
});

describe("what a load says of the scratch", () => {
	it("says nothing where the commands write the loaded quest's", () => {
		expect(ownScratchSaid(FIRST, FIRST)).toBe("");
		expect(ownScratchSaid(null, null)).toBe("");
	});

	it("names both quests where a fenced session keeps its first one's", () => {
		const said = ownScratchSaid(OTHER, FIRST);

		expect(said).toContain(FIRST);
		expect(said).toContain(OTHER);
		expect(said).toContain("fenced");
		expect(said).toContain("quest spawn");
	});
});
