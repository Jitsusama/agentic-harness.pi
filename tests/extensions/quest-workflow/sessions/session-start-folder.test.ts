/**
 * A session resumed in a pi says which file keeps its log, so that its
 * record names the folder that log names and not the one pi runs in:
 * at its start, when a quest is made in it before any start recorded
 * it, and when another session's pi swaps onto it.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { BudgetKeeper } from "../../../../extensions/quest-workflow/budget.ts";
import {
	handOverSession,
	recordSession,
	stopHeartbeat,
} from "../../../../extensions/quest-workflow/session-registry.ts";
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
/** A folder on this machine that the session's log names. */
let arrived: string;
let uninstall: (() => void) | undefined;

beforeEach(async () => {
	root = mkdtempSync(join(tmpdir(), "session-start-folder-"));
	arrived = join(root, "arrived");
	mkdirSync(arrived);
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

/** The session's log, whose header names the folder `arrived`, or `named`. */
function logNamingArrived(named = arrived): string {
	const path = join(root, "logs", `${SESSION}.jsonl`);
	mkdirSync(join(root, "logs"), { recursive: true });
	writeFileSync(
		path,
		`${JSON.stringify({ type: "session", id: SESSION, cwd: named })}\n`,
	);
	return path;
}

/** The session's context in a pi that runs in the test's folder, keeping its log at `log`, or as `said`. */
function contextKeeping(
	log: string,
	said: () => string | undefined = () => log,
) {
	return {
		cwd: root,
		hasUI: false,
		isIdle: () => true,
		ui: new Proxy({}, { get: () => () => undefined }),
		sessionManager: {
			getSessionId: () => SESSION,
			getSessionFile: said,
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

	expect(readRecord(SESSION)).toMatchObject({ cwd: arrived });
	expect(readRecord(SESSION)?.closedAt, "it runs again").toBeUndefined();
});

// A session whose log names a folder that was removed since, or
// another machine's, keeps the folder its record named, which Restore
// starts it in, and gains the folder its pi runs in beside it.
it.each([
	["is gone", () => join(root, "removed")],
	[
		"is a file",
		() => {
			writeFileSync(join(root, "a-file"), "");
			return join(root, "a-file");
		},
	],
])(
	"leaves a session resumed where the folder its log names %s recorded in the folder it named, with the one its pi runs in beside it",
	async (_, named) => {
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
				contextKeeping(logNamingArrived(named())),
			);
		});

		expect(readRecord(SESSION)?.cwd).toBe("/before");
		expect(readRecord(SESSION)?.ranIn).toBe(root);
	},
);

// A quest made in a session whose start recorded nothing, as one
// started before this extension loaded, is the first to record it.
it("records a session a quest is made in, resumed and not yet recorded, in the folder its log names", async () => {
	const pi = fakePi();
	const state = createQuestState({ questsRoot: join(root, "quests") });

	const created = await withSession(SESSION, () =>
		handle(state, pi, contextKeeping(logNamingArrived()), {
			action: "create",
			title: "Came back",
		}),
	);

	succeeded(created);
	expect(readRecord(SESSION)).toMatchObject({ cwd: arrived });
});

// Its log can't be asked after, so nothing says where it was placed:
// the session is recorded all the same, where it was.
it("records a session whose pi can't say which file keeps its log, in the folder it had", async () => {
	const pi = fakePi();
	const state = createQuestState({ questsRoot: join(root, "quests") });

	const created = await withSession(SESSION, () =>
		handle(
			state,
			pi,
			contextKeeping("", () => {
				throw new Error("the session manager is gone");
			}),
			{ action: "create", title: "Came back" },
		),
	);

	succeeded(created);
	expect(readRecord(SESSION)).toMatchObject({ cwd: "/before" });
	expect(readRecord(SESSION)?.closedAt, "it runs again").toBeUndefined();
});

// `/resume` in another session's pi: the record is opened under that
// process before the session it swaps onto starts, and the start then
// finds a record already its own, which it moves nowhere.
it("records a session another session's pi swaps onto in the folder its log names", async () => {
	const log = logNamingArrived();
	const swapping = {
		sessionId: "b",
		cwd: root,
		instanceId: "inst-swapping",
	};

	const onto = withSession("b", () => handOverSession(swapping, log));
	withSession(SESSION, () =>
		recordSession({
			sessionId: SESSION,
			cwd: root,
			instanceId: "inst-swapping",
			sessionFile: log,
		}),
	);
	withSession("b", stopHeartbeat);

	expect(onto).toBe(SESSION);
	// The swapping pi works on in its own folder, which a sweep holds by
	// the record alone.
	expect(readRecord(SESSION)).toMatchObject({ cwd: arrived, ranIn: root });
	expect(readRecord(SESSION)?.closedAt, "it runs again").toBeUndefined();
});

it("records one swapped onto that no record names yet beside the folder that pi runs in", () => {
	const log = join(root, "logs", "never-recorded.jsonl");
	mkdirSync(join(root, "logs"), { recursive: true });
	writeFileSync(
		log,
		`${JSON.stringify({ type: "session", id: "c", cwd: arrived })}\n`,
	);
	const swapping = { sessionId: "b", cwd: root, instanceId: "inst-swapping" };

	const onto = withSession("b", () => handOverSession(swapping, log));
	withSession("b", stopHeartbeat);

	expect(onto).toBe("c");
	expect(readRecord("c")).toMatchObject({ cwd: arrived, ranIn: root });
});

// Restore starts a session in the folder its record names, so a log
// whose header names one by no whole path names none.
it("records one swapped onto in the folder that pi runs in where its log names a folder by no whole path", () => {
	const log = join(root, "logs", "names-no-whole-path.jsonl");
	mkdirSync(join(root, "logs"), { recursive: true });
	writeFileSync(
		log,
		// A folder wherever this runs, so only its being no whole path
		// keeps it out.
		`${JSON.stringify({ type: "session", id: "c", cwd: "." })}\n`,
	);
	const swapping = { sessionId: "b", cwd: root, instanceId: "inst-swapping" };

	withSession("b", () => handOverSession(swapping, log));
	withSession("b", stopHeartbeat);

	expect(readRecord("c")?.cwd).toBe(root);
	expect(readRecord("c")).not.toHaveProperty("ranIn");
});

it("names one folder alone where the pi that swaps runs in the folder the log names", () => {
	const log = logNamingArrived();
	const swapping = {
		sessionId: "b",
		cwd: arrived,
		instanceId: "inst-swapping",
	};

	withSession("b", () => handOverSession(swapping, log));
	withSession("b", stopHeartbeat);

	expect(readRecord(SESSION)).toMatchObject({ cwd: arrived });
	expect(readRecord(SESSION)).not.toHaveProperty("ranIn");
});
