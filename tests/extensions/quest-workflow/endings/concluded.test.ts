/**
 * An ending said on pi's bus, for the mesh to tell the orchestrator.
 */

import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { QUEST_CONCLUDED } from "../../../../lib/internal/quest/fields/concluded.ts";
import {
	addWaiting,
	waitingFile,
	waitingFolder,
} from "../../../../lib/mesh/waiting.ts";
import { type FakePi, fakePi } from "../../../support/fake-pi.ts";
import { createEnvGuard, refused, succeeded } from "../_helpers.ts";

let tmpRoot: string;
const envGuard = createEnvGuard();
let pi: FakePi;
let said: [string, unknown][];

function fakeCtx() {
	return {
		cwd: tmpRoot,
		sessionManager: {
			getSessionId: () => undefined,
			isPersisted: () => false,
			getEntries: () => [],
		},
	} as unknown as Parameters<typeof handle>[2];
}

beforeEach(() => {
	envGuard.enter();
	tmpRoot = mkdtempSync(join(tmpdir(), "concluded-"));
	pi = fakePi();
	said = pi.recorded.emitted;
});
afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(tmpRoot, { recursive: true, force: true });
	envGuard.leave();
});

/** A look waiting on the person for `quest`, and the file it is kept in. */
function lookWaitingOn(quest: string): string {
	const folder = waitingFolder();
	addWaiting(folder, {
		id: "look",
		title: "Look",
		why: "His taste",
		minutes: 1,
		window: null,
		quest,
		ready: true,
		doneWhen: { by: "person" },
	});
	return waitingFile(folder, quest);
}

describe("an ending", () => {
	it("is said on the bus with what ended and what the tool answered", async () => {
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const run = (params: Parameters<typeof handle>[3]) =>
			handle(state, pi, fakeCtx(), params);
		succeeded(await run({ action: "create", title: "Ending Quest" }));
		succeeded(await run({ action: "think", kind: "plan", note: "x" }));
		succeeded(await run({ action: "draft", title: "A Plan" }));
		const planId = state.documentId ?? "";

		succeeded(await run({ action: "conclude" }));

		const endings = said.filter(([channel]) => channel === QUEST_CONCLUDED);
		expect(endings).toHaveLength(1);
		expect(endings[0]?.[1]).toMatchObject({
			how: "concluded",
			ids: [planId],
			said: expect.stringContaining(planId),
		});
	});

	it("says only ids for a quest that keeps its documents home, whose answer names its title", async () => {
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const run = (params: Parameters<typeof handle>[3]) =>
			handle(state, pi, fakeCtx(), params);
		succeeded(await run({ action: "create", title: "Sending Robin" }));
		const id = state.questId ?? "";
		const readme = join(state.questDir ?? "", "README.md");
		writeFileSync(
			readme,
			readFileSync(readme, "utf8").replace(
				"\nkind:",
				"\ndocuments: home\nkind:",
			),
		);

		const answer = succeeded(await run({ action: "conclude", id }));

		expect(answer.message, "its own window still reads the title").toContain(
			"Robin",
		);
		const endings = said.filter(([channel]) => channel === QUEST_CONCLUDED);
		expect(endings.map(([, event]) => event)).toEqual([
			{ how: "concluded", ids: [id], said: `Concluded ${id}.` },
		]);
	});

	it("says only ids for one kept home that this session is not on", async () => {
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const run = (params: Parameters<typeof handle>[3]) =>
			handle(state, pi, fakeCtx(), params);
		succeeded(await run({ action: "create", title: "Sending Robin" }));
		const id = state.questId ?? "";
		const readme = join(state.questDir ?? "", "README.md");
		writeFileSync(
			readme,
			readFileSync(readme, "utf8").replace(
				"\nkind:",
				"\ndocuments: home\nkind:",
			),
		);
		succeeded(await run({ action: "unload" }));
		succeeded(await run({ action: "create", title: "Another Errand" }));
		expect(state.questId, "it is on the other quest").not.toBe(id);

		succeeded(await run({ action: "conclude", id }));

		const endings = said.filter(([channel]) => channel === QUEST_CONCLUDED);
		expect(endings.map(([, event]) => event)).toEqual([
			{ how: "concluded", ids: [id], said: `Concluded ${id}.` },
		]);
	});

	it("takes what the quest had waiting on the person with it", async () => {
		vi.stubEnv("XDG_STATE_HOME", join(tmpRoot, "state"));
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const run = (params: Parameters<typeof handle>[3]) =>
			handle(state, pi, fakeCtx(), params);
		succeeded(await run({ action: "create", title: "Waiting Quest" }));
		const quest = state.questId ?? "";
		const waits = lookWaitingOn(quest);
		expect(existsSync(waits), `${waits} exists`).toBe(true);

		succeeded(await run({ action: "conclude", id: quest }));

		expect(existsSync(waits), `${waits} is removed`).toBe(false);
	});

	// On 3 December Needs You still held an item of a quest another
	// session had concluded by id the day before.
	it("takes what a quest not loaded here had waiting with it, concluded by id", async () => {
		vi.stubEnv("XDG_STATE_HOME", join(tmpRoot, "state"));
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const run = (params: Parameters<typeof handle>[3]) =>
			handle(state, pi, fakeCtx(), params);
		succeeded(await run({ action: "create", title: "Loaded Quest" }));
		const loaded = state.questId ?? "";
		const made = succeeded(
			await run({ action: "create", title: "Other Quest" }),
		);
		const other = /QEST-\d{8}-[0-9A-Z]{6}/.exec(
			made.message.replaceAll(loaded, ""),
		)?.[0];
		expect(other, "the second quest's id is said").toBeDefined();
		const waits = lookWaitingOn(other ?? "");

		succeeded(await run({ action: "conclude", id: other }));

		expect(state.questId, "the loaded quest stays loaded").toBe(loaded);
		expect(existsSync(waits), `${waits} is removed`).toBe(false);
	});

	it("is not said for a refusal", async () => {
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const run = (params: Parameters<typeof handle>[3]) =>
			handle(state, pi, fakeCtx(), params);

		refused(await run({ action: "retire", id: "PLAN-20991231-NOSUCH" }));

		expect(said.filter(([channel]) => channel === QUEST_CONCLUDED)).toEqual([]);
	});

	it("of a loop that never drafted says it had no document, never null", async () => {
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const run = (params: Parameters<typeof handle>[3]) =>
			handle(state, pi, fakeCtx(), params);
		succeeded(await run({ action: "create", title: "Loop Quest" }));
		succeeded(await run({ action: "think", kind: "plan", note: "x" }));

		const answer = succeeded(
			await run({ action: "retire", scope: "document", reason: "not needed" }),
		).message;

		expect(answer, "the answer names no null").not.toContain("null");
		expect(answer, "the answer says the loop had no document").toContain(
			"plan loop with no document yet",
		);
	});
});
