/**
 * The quest a session is on, said on pi's bus as a call changes it, so
 * the mesh reads that quest's marks at once.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { SESSION_QUEST_CHANGED } from "../../../../lib/internal/quest/sessions/session-quest.ts";
import { type FakePi, fakePi } from "../../../support/fake-pi.ts";
import { createEnvGuard, succeeded } from "../_helpers.ts";

let tmpRoot: string;
const envGuard = createEnvGuard();
let pi: FakePi;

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

/** Each change of quest said on the bus so far. */
function changes(): unknown[] {
	return pi.recorded.emitted
		.filter(([channel]) => channel === SESSION_QUEST_CHANGED)
		.map(([, event]) => event);
}

beforeEach(() => {
	envGuard.enter();
	tmpRoot = mkdtempSync(join(tmpdir(), "session-quest-"));
	pi = fakePi();
});
afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(tmpRoot, { recursive: true, force: true });
	envGuard.leave();
});

describe("the quest a session is on", () => {
	it("is said on the bus as a call puts the session on it, and as one puts it down", async () => {
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const run = (params: Parameters<typeof handle>[3]) =>
			handle(state, pi, fakeCtx(), params);

		succeeded(await run({ action: "create", title: "Sending Robin" }));
		const quest = state.questId;
		succeeded(await run({ action: "unload" }));

		expect(changes()).toEqual([{ quest }, { quest: null }]);
	});

	it("is not said by a call that leaves the session on the quest it was on", async () => {
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		const run = (params: Parameters<typeof handle>[3]) =>
			handle(state, pi, fakeCtx(), params);
		succeeded(await run({ action: "create", title: "Sending Robin" }));
		const before = changes().length;

		succeeded(await run({ action: "show" }));
		succeeded(await run({ action: "journal", note: "Robin went." }));

		expect(changes()).toHaveLength(before);
	});
});
