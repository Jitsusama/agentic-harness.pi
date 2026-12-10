/**
 * A quest a session's log names that a start couldn't find loads later,
 * at a tool's result. The session is then recorded on it and the quest
 * said on pi's bus, as a start does, so the mesh, which read no quest
 * for the session until then, reads this one.
 */

import { mkdtempSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BudgetKeeper } from "../../../../extensions/quest-workflow/budget.ts";
import {
	restore,
	SESSION_KEY,
} from "../../../../extensions/quest-workflow/lifecycle.ts";
import { stopHeartbeat } from "../../../../extensions/quest-workflow/session-registry.ts";
import {
	createQuestState,
	type QuestState,
} from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { watchToolCalls } from "../../../../extensions/quest-workflow/wiring/calls.ts";
import { followSessionLife } from "../../../../extensions/quest-workflow/wiring/session.ts";
import {
	type Host,
	installHost,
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

/** What was said on the bus, beside what the record named then. */
type Heard = { said: unknown; recorded: string | undefined };

let root: string;
let uninstall: (() => void) | undefined;

beforeEach(async () => {
	root = mkdtempSync(join(tmpdir(), "session-quest-late-"));
	vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
	const owner = await tickedOwnerNow();
	if (!owner) throw new Error("test process has no identity");
	// A host's conversation is recorded with no screen to drive.
	const host: Host = {
		kind: "pi-durable",
		key: "quest-late-host",
		owner,
		holds: (id) => (id === SESSION ? "idle" : undefined),
		env: () => {
			throw new Error("no environment needed");
		},
		hints: () => ({}),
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
async function questMade(): Promise<{ id: string; dir: string }> {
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
	if (!state.questId || !state.questDir) throw new Error("no quest was made");
	return { id: state.questId, dir: state.questDir };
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
 * A session started on no quest whose log's quest then waits to load,
 * as after a start that read a walk behind the disk: `result` hands it
 * a tool's result once the wait between tries is over.
 */
async function waitingOn(quest: { id: string; dir: string }): Promise<{
	state: QuestState;
	heard: Heard[];
	result: () => Promise<void>;
}> {
	const pi: FakePi = fakePi();
	const heard: Heard[] = [];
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
	const budgets: BudgetKeeper = {
		keep: async () => undefined,
		forget: () => undefined,
	};
	followSessionLife(pi, state, budgets, undefined);
	watchToolCalls(pi, state, state.questsRoot, budgets);
	const [start] = pi.recorded.handlers.get("session_start") ?? [];
	const [toolResult] = pi.recorded.handlers.get("tool_result") ?? [];
	if (!start || !toolResult) throw new Error("quest-workflow follows no start");
	const named = contextOf([
		{ type: "custom", customType: SESSION_KEY, data: { questId: quest.id } },
	]);
	// The walk the start reads lacks the quest its log names.
	renameSync(quest.dir, `${quest.dir}.aside`);
	await withSession(SESSION, async () => {
		await start({ type: "session_start", reason: "startup" }, contextOf([]));
		restore(state, pi, named);
	});
	let calls = 0;
	const result = () =>
		withSession(SESSION, async () => {
			state.pendingRetryAt = 0;
			calls++;
			await toolResult(
				{
					toolName: "read",
					input: { path: "x" },
					toolCallId: `c${calls}`,
					content: [],
				},
				named,
			);
		});
	return { state, heard, result };
}

describe("a quest that loads after its session's start", () => {
	it("is recorded for the session and said on the bus once it loads", async () => {
		const quest = await questMade();
		const { state, heard, result } = await waitingOn(quest);
		expect(state.pendingQuest?.questId, "waits to load").toBe(quest.id);
		renameSync(`${quest.dir}.aside`, quest.dir);

		await result();

		expect(state.questId, "loaded at the tool's result").toBe(quest.id);
		expect(heard).toEqual([{ said: { quest: quest.id }, recorded: quest.id }]);
	});

	it("is said once, however many results follow", async () => {
		const quest = await questMade();
		const { heard, result } = await waitingOn(quest);
		renameSync(`${quest.dir}.aside`, quest.dir);

		await result();
		await result();

		expect(heard).toHaveLength(1);
	});

	it("is neither recorded nor said while it still waits", async () => {
		const quest = await questMade();
		const { state, heard, result } = await waitingOn(quest);

		await result();

		expect(state.pendingQuest?.questId, "still waits").toBe(quest.id);
		expect(heard).toEqual([]);
		expect(loadedQuest(SESSION, sessionRegistryDir())).toBeUndefined();
	});
});
