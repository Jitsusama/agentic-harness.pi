/**
 * The quest whose scratch a session's commands write: the loaded one,
 * and for a fenced session the one it started on.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	ownScratchHeld,
	ownScratchQuest,
	ownScratchSaid,
} from "../../../../extensions/quest-workflow/scratch.ts";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { createEnvGuard, succeeded } from "../_helpers.ts";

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

describe("a load in a session whose commands run fenced", () => {
	let root: string;
	const envGuard = createEnvGuard();
	beforeEach(() => {
		envGuard.enter();
		root = mkdtempSync(join(tmpdir(), "own-scratch-"));
	});
	afterEach(() => {
		vi.unstubAllEnvs();
		// The process holds the first quest; the next case starts on none.
		delete ownScratchHeld().quest;
		rmSync(root, { recursive: true, force: true });
		envGuard.leave();
	});

	const session = () => {
		const state = createQuestState({ questsRoot: join(root, "quests") });
		const ctx = {
			cwd: root,
			sessionManager: {
				getSessionId: () => "sess-here",
				isPersisted: () => true,
				getEntries: () => [],
			},
		} as unknown as Parameters<typeof handle>[2];
		const pi = { setSessionName: () => {} } as unknown as Parameters<
			typeof handle
		>[1];
		const made = async (title: string): Promise<string> => {
			const created = succeeded(
				await handle(state, pi, ctx, { action: "create", title }),
			);
			return (created.details as { id: string }).id;
		};
		const load = async (id: string): Promise<string> =>
			succeeded(await handle(state, pi, ctx, { action: "load", id })).message;
		return { made, load };
	};

	it("goes through, and says whose scratch its commands keep", async () => {
		const { made, load } = session();
		const first = await made("Started On");
		const other = await made("Taken Up After");
		vi.stubEnv("PI_SANDBOX", "fence");

		// No command ran between: the quest left is the one held first.
		const said = await load(other);

		expect(said).toContain(`Loaded ${other}`);
		expect(said).toContain(`its commands keep ${first}'s scratch`);
		expect(await load(first), "back on its own").not.toContain("fenced");
	});

	it("says nothing of the scratch where the session isn't fenced", async () => {
		const { made, load } = session();
		await made("Started On");
		const other = await made("Taken Up After");

		expect(await load(other)).not.toContain("fenced");
	});
});
