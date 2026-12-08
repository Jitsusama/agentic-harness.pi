/**
 * A session resumed in a pi says which file keeps its log, so that its
 * record names the folder that log names and not the one pi runs in:
 * at its start, and when it loads a quest.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { BudgetKeeper } from "../../../../extensions/quest-workflow/budget.ts";
import { stopHeartbeat } from "../../../../extensions/quest-workflow/session-registry.ts";
import {
	readRecord,
	saveRecord,
} from "../../../../extensions/quest-workflow/sessions/records.ts";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { followSessionLife } from "../../../../extensions/quest-workflow/wiring/session.ts";
import {
	type Host,
	installHost,
	releaseSession,
	withSession,
} from "../../../../lib/core/session/index.ts";
import { tickedOwnerNow } from "../../../../lib/internal/process-ticks.ts";
import {
	closeRecord,
	openRecord,
} from "../../../../lib/internal/quest/sessions/session-registry.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { succeeded } from "../_helpers.ts";

const SESSION = "a";
const ENDED = new Date("2026-07-28T18:00:00.000Z");

let root: string;
let uninstall: (() => void) | undefined;

beforeEach(async () => {
	root = mkdtempSync(join(tmpdir(), "session-start-folder-"));
	vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
	const owner = await tickedOwnerNow();
	if (!owner) throw new Error("test process has no identity");
	// A host's conversation is recorded with no screen to drive.
	const host: Host = {
		kind: "pi-durable",
		key: "folder-test-host",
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
	saveRecord(
		closeRecord(
			openRecord({
				sessionId: SESSION,
				instanceId: "inst-before",
				cwd: "/before",
				now: ENDED,
			}),
			"quit",
			ENDED,
		),
	);
});

afterEach(() => {
	withSession(SESSION, stopHeartbeat);
	releaseSession(SESSION);
	uninstall?.();
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

/** The session's log, whose header names the folder `/arrived`. */
function logNamingArrived(): string {
	const path = join(root, "logs", `${SESSION}.jsonl`);
	mkdirSync(join(root, "logs"), { recursive: true });
	writeFileSync(
		path,
		`${JSON.stringify({ type: "session", id: SESSION, cwd: "/arrived" })}\n`,
	);
	return path;
}

/** The session's context in a pi that runs in the test's folder. */
function contextKeeping(log: string) {
	return {
		cwd: root,
		hasUI: false,
		isIdle: () => true,
		ui: new Proxy({}, { get: () => () => undefined }),
		sessionManager: {
			getSessionId: () => SESSION,
			getSessionFile: () => log,
			isPersisted: () => true,
			getEntries: () => [],
			getBranch: () => [],
		},
	} as unknown as Parameters<typeof handle>[2];
}

it("records a session resumed at its start in the folder its log names", async () => {
	const pi = fakePi();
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
			{ type: "session_start", reason: "resume" },
			contextKeeping(logNamingArrived()),
		);
	});

	expect(readRecord(SESSION)).toMatchObject({ cwd: "/arrived" });
	expect(readRecord(SESSION)?.closedAt, "it runs again").toBeUndefined();
});

it("records a session resumed by loading a quest in the folder its log names", async () => {
	const pi = fakePi();
	const state = createQuestState({ questsRoot: join(root, "quests") });

	const created = await withSession(SESSION, () =>
		handle(state, pi, contextKeeping(logNamingArrived()), {
			action: "create",
			title: "Came back",
		}),
	);

	succeeded(created);
	expect(readRecord(SESSION)).toMatchObject({ cwd: "/arrived" });
});
