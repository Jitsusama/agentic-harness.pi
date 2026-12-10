/**
 * The quest a start puts a session on, said on pi's bus once the start
 * has recorded the session on it, so the mesh, whose peer was made
 * before that record, reads the quest before the first turn's note.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BudgetKeeper } from "../../../../extensions/quest-workflow/budget.ts";
import { SESSION_KEY } from "../../../../extensions/quest-workflow/lifecycle.ts";
import { stopHeartbeat } from "../../../../extensions/quest-workflow/session-registry.ts";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { followSessionLife } from "../../../../extensions/quest-workflow/wiring/session.ts";
import {
	type Host,
	installHost,
	type LaunchHints,
	releaseSession,
	withSession,
} from "../../../../lib/core/session/index.ts";
import { tickedOwnerNow } from "../../../../lib/internal/process-ticks.ts";
import { sessionRegistryDir } from "../../../../lib/internal/quest/sessions/loaded.ts";
import { SESSION_QUEST_CHANGED } from "../../../../lib/internal/quest/sessions/session-quest.ts";
import { loadedQuest } from "../../../../lib/mesh/address.ts";
import { type FakePi, fakePi } from "../../../support/fake-pi.ts";
import { succeeded } from "../_helpers.ts";

const SESSION = "a";
/** Another conversation of the host's, which makes the quest. */
const MAKER = "b";

let root: string;
let uninstall: (() => void) | undefined;
/** What the host hands the session as it starts, as a spawn's does. */
let hints: LaunchHints;

beforeEach(async () => {
	root = mkdtempSync(join(tmpdir(), "session-quest-at-start-"));
	vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
	hints = {};
	const owner = await tickedOwnerNow();
	if (!owner) throw new Error("test process has no identity");
	// A host's conversation is recorded with no screen to drive.
	const host: Host = {
		kind: "pi-durable",
		key: "quest-at-start-host",
		owner,
		holds: (id) => (id === SESSION ? "idle" : undefined),
		env: () => {
			throw new Error("no environment needed");
		},
		hints: () => hints,
		close: () => undefined,
		stamp: vi.fn(),
	};
	uninstall = installHost(host);
});

afterEach(() => {
	withSession(SESSION, stopHeartbeat);
	releaseSession(SESSION);
	releaseSession(MAKER);
	uninstall?.();
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

/** A quest in the test's store that no session is recorded on. */
async function questMade(): Promise<string> {
	const state = createQuestState({ questsRoot: join(root, "quests") });
	const unrecorded = {
		cwd: root,
		sessionManager: {
			getSessionId: () => undefined,
			isPersisted: () => false,
			getEntries: () => [],
		},
	} as unknown as Parameters<typeof handle>[2];
	succeeded(
		await withSession(MAKER, () =>
			handle(state, fakePi(), unrecorded, {
				action: "create",
				title: "Sending Robin",
			}),
		),
	);
	if (!state.questId) throw new Error("no quest was made");
	return state.questId;
}

/** The session's context, its log holding `entries`. */
function contextOf(entries: unknown[]) {
	return {
		cwd: root,
		hasUI: false,
		isIdle: () => true,
		ui: new Proxy({}, { get: () => () => undefined }),
		sessionManager: {
			getSessionId: () => SESSION,
			getSessionFile: () => undefined,
			isPersisted: () => true,
			getEntries: () => entries,
			getBranch: () => entries,
		},
	} as unknown as Parameters<typeof handle>[2];
}

/**
 * Start the session on a log holding `entries`, answering each quest
 * said on the bus beside the quest this machine's record of the
 * session named as it was said, which is what the mesh reads then.
 */
async function started(
	entries: unknown[],
): Promise<{ said: unknown; recorded: string | undefined }[]> {
	const pi: FakePi = fakePi();
	const heard: { said: unknown; recorded: string | undefined }[] = [];
	pi.events.on(SESSION_QUEST_CHANGED, (said: unknown) => {
		heard.push({
			said,
			recorded: loadedQuest(SESSION, sessionRegistryDir()),
		});
	});
	const state = createQuestState({
		questsRoot: join(root, "quests"),
		autoloadFromCwd: false,
	});
	const budgets = { keep: async () => undefined, forget: () => undefined };
	followSessionLife(pi, state, budgets as unknown as BudgetKeeper, undefined);
	const [start] = pi.recorded.handlers.get("session_start") ?? [];
	if (!start) throw new Error("quest-workflow follows no session start");
	await withSession(SESSION, async () => {
		await start(
			{ type: "session_start", reason: "startup" },
			contextOf(entries),
		);
	});
	return heard;
}

describe("the quest a start puts a session on", () => {
	// A session carried here: its log names its quest, and this machine
	// holds no record of it yet.
	it("is said on the bus once the start has recorded the session on it, for a session whose log names it", async () => {
		const quest = await questMade();

		const heard = await started([
			{ type: "custom", customType: SESSION_KEY, data: { questId: quest } },
		]);

		expect(heard).toEqual([{ said: { quest }, recorded: quest }]);
	});

	it("is said so for a session a spawn started on it", async () => {
		const quest = await questMade();
		hints = { questId: quest };

		const heard = await started([]);

		expect(heard).toEqual([{ said: { quest }, recorded: quest }]);
	});

	it("is not said where the start puts the session on none", async () => {
		await questMade();

		const heard = await started([]);

		expect(heard).toEqual([]);
	});
});
