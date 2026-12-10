/**
 * A sprout driven through session_start as pi runs it: the order of its
 * halves keeps the node's prose unsaid, the sprout's own words said once,
 * and the session on the quest it made.
 */

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { BudgetKeeper } from "../../../../extensions/quest-workflow/budget.ts";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { followSessionLife } from "../../../../extensions/quest-workflow/wiring/session.ts";
import { withSession } from "../../../../lib/core/session/index.ts";
import { startWordsOf } from "../../../../lib/internal/automated.ts";
import {
	clearDiscoveryCache,
	discoverQuests,
} from "../../../../lib/internal/quest/discovery/discovery.ts";
import { KEPT_SEED } from "../../../../lib/internal/quest/sessions/kept-seed.ts";
import { seedAskHash } from "../../../../lib/internal/quest/sessions/sprout-seed.ts";
import { runStarted } from "../../../../lib/internal/session/first-prompt.ts";
import { takeStartedAsk } from "../../../../lib/internal/session/started-ask.ts";
import {
	clearRefTypes,
	registerBuiltinRefTypes,
} from "../../../../lib/refs/index.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { createEnvGuard } from "../_helpers.ts";

const SEED = "QUEST_WORKFLOW_SPROUT";
const PROSE = "QUEST_WORKFLOW_FIRST_TEXT";
const SESSION = "sess-sprouted";

const envGuard = createEnvGuard();
let tmpRoot: string;
let savedHome: string | undefined;
/**
 * The session's own ties, which would reach its live mesh, host and node,
 * and the state folder, which would reach the live launcher's quest lists;
 * without it they fall under HOME, here the test's own folder. A switch
 * the suite set off (PI_NOTIFY, PI_LAUNCHER, PI_SESSIONS_KITTY,
 * PI_SETTLE) stays, since deleting it turns its reach to the desktop on.
 */
const TIES = /^(PI_|MYCELIUM_|XDG_STATE_HOME$)/u;
let savedTies: [string, string][] = [];
/** A stand-in for the machine's node, closed after each test. */
let node: Server | undefined;

beforeEach(() => {
	registerBuiltinRefTypes();
	envGuard.enter();
	savedTies = Object.entries(process.env).flatMap(([name, value]) =>
		TIES.test(name) && value !== undefined && value !== "off"
			? [[name, value] as [string, string]]
			: [],
	);
	for (const [name] of savedTies) delete process.env[name];
	tmpRoot = mkdtempSync(join(tmpdir(), "sprout-session-start-"));
	savedHome = process.env.HOME;
	process.env.HOME = tmpRoot;
	clearDiscoveryCache();
	// No first prompt waits, so the start's words go out when asked.
	runStarted();
});

afterEach(async () => {
	const serving = node;
	node = undefined;
	if (serving) await new Promise((closed) => serving.close(closed));
	if (savedHome !== undefined) process.env.HOME = savedHome;
	else delete process.env.HOME;
	delete process.env[SEED];
	delete process.env[PROSE];
	clearDiscoveryCache();
	for (const [name, value] of savedTies) process.env[name] = value;
	rmSync(tmpRoot, { recursive: true, force: true });
	envGuard.leave();
	clearRefTypes();
});

/**
 * A session's context at its start, with nothing to restore: a fresh
 * one, or one whose log holds `entries`.
 */
function startIn(cwd: string, entries: readonly unknown[] = []): unknown {
	return {
		cwd,
		hasUI: false,
		isIdle: () => true,
		ui: new Proxy({}, { get: () => () => undefined }),
		sessionManager: {
			getSessionId: () => SESSION,
			isPersisted: () => true,
			getEntries: () => entries,
			getBranch: () => entries,
		},
	};
}

it("says the sprout's words once, never the node's prose, and leaves the session on its quest", async () => {
	process.env[SEED] = JSON.stringify({ v: 1, words: "the work", id: "S90" });
	process.env[PROSE] = "the node's prose";
	const pi = fakePi();
	const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
	const budgets = { keep: async () => undefined, forget: () => undefined };
	followSessionLife(pi, state, budgets as unknown as BudgetKeeper, undefined);
	const [start] = pi.recorded.handlers.get("session_start") ?? [];
	const [discover] = pi.recorded.handlers.get("resources_discover") ?? [];
	const ctx = startIn(tmpRoot);
	await withSession(SESSION, async () => {
		await start?.({ type: "session_start", reason: "startup" }, ctx);
		await discover?.({ type: "resources_discover" }, ctx);
	});

	await vi.waitFor(() => expect(pi.recorded.sentAsUser).toHaveLength(1));
	// A second send, the node's prose after the sprout's words, would come
	// on a later tick; give it one before counting.
	await new Promise((settle) => setTimeout(settle, 50));
	expect(pi.recorded.sentAsUser, "said once").toHaveLength(1);
	const said = String(pi.recorded.sentAsUser[0]);
	expect(startWordsOf(said), "sent as its start's words").toMatch(
		/is made and loaded for it/u,
	);
	expect(said).not.toContain("the node's prose");
	const made = state.questId;
	if (!made) throw new Error("the sprout loaded no quest");
	expect(said).toContain(made);
	clearDiscoveryCache();
	const dir = discoverQuests(join(tmpRoot, "quests")).index.quests.get(
		made,
	)?.dir;
	if (!dir) throw new Error(`no folder for ${made}`);
	const readme = readFileSync(join(dir, "README.md"), "utf8");
	expect(readme, "the session is on the quest it made").toContain(SESSION);
});

it("keeps the person's ask its node says, taken by the very words it sends", async () => {
	// Every part between is tested against a stand-in for its neighbour;
	// this drives them joined, as pi does: the start asks the node the
	// machine names, and the words it then sends are the ones that take
	// the ask.
	const raw = JSON.stringify({
		v: 1,
		words: "heavily review",
		link: "https://chat.example/p1",
		id: "S91",
	});
	process.env[SEED] = raw;
	process.env[PROSE] = "the node's prose";
	const asks: unknown[] = [];
	const socket = join(tmpRoot, "worker.sock");
	const serving = createServer((client) => {
		client.setEncoding("utf8");
		client.on("data", (line: string) => {
			asks.push(JSON.parse(line));
			const asked = {
				by: "person",
				at: Date.now() - 1000,
				words: seedAskHash(raw),
				from: "home",
			};
			client.write(`${JSON.stringify({ Ok: { StartedOwn: { asked } } })}\n`);
		});
	});
	node = serving;
	await new Promise<void>((listening) => serving.listen(socket, listening));
	process.env.MYCELIUM_WORKER_SOCKET = socket;
	const pi = fakePi();
	const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
	const budgets = { keep: async () => undefined, forget: () => undefined };
	followSessionLife(pi, state, budgets as unknown as BudgetKeeper, undefined);
	const [start] = pi.recorded.handlers.get("session_start") ?? [];
	const [discover] = pi.recorded.handlers.get("resources_discover") ?? [];
	const ctx = startIn(tmpRoot);
	await withSession(SESSION, async () => {
		await start?.({ type: "session_start", reason: "startup" }, ctx);
		await discover?.({ type: "resources_discover" }, ctx);
	});
	await vi.waitFor(() => expect(pi.recorded.sentAsUser).toHaveLength(1));
	delete process.env.MYCELIUM_WORKER_SOCKET;

	expect(asks, "what its node was asked").toEqual([{ StartedOwn: {} }]);
	const ref = { sessionManager: { getSessionId: () => SESSION } };
	const taken = withSession(SESSION, () =>
		takeStartedAsk(
			ref,
			String(pi.recorded.sentAsUser[0]),
			join(tmpRoot, "started-asks"),
		),
	);
	expect(taken).toMatchObject({
		text: "heavily review https://chat.example/p1",
		from: "home",
	});
});

it("keeps its seed in its log, and a start made again with none asks its node of that one", async () => {
	const raw = JSON.stringify({ v: 1, words: "the work", id: "S92" });
	const keeps = {
		customType: KEPT_SEED,
		data: { session: SESSION, seed: raw },
	};
	const asks: unknown[] = [];
	const socket = join(tmpRoot, "worker.sock");
	const serving = createServer((client) => {
		client.setEncoding("utf8");
		client.on("data", (line: string) => {
			asks.push(JSON.parse(line));
			client.write(`${JSON.stringify({ Ok: { StartedOwn: {} } })}\n`);
		});
	});
	node = serving;
	await new Promise<void>((listening) => serving.listen(socket, listening));
	const budgets = { keep: async () => undefined, forget: () => undefined };
	/** One pi's start on the session, its log holding `entries`. */
	const starts = async (entries: readonly unknown[]) => {
		const pi = fakePi();
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		followSessionLife(pi, state, budgets as unknown as BudgetKeeper, undefined);
		const [start] = pi.recorded.handlers.get("session_start") ?? [];
		await withSession(SESSION, async () => {
			await start?.(
				{ type: "session_start", reason: "startup" },
				startIn(tmpRoot, entries),
			);
		});
		return pi.recorded.entries.filter((one) => one.customType === KEPT_SEED);
	};

	process.env[SEED] = raw;
	process.env[PROSE] = "the node's prose";
	const first = await starts([]);
	const begun = [
		{ type: "custom", ...keeps },
		{ type: "message", message: { role: "user" } },
	];
	process.env[SEED] = raw;
	const handed = await starts(begun.slice(1));
	process.env.MYCELIUM_WORKER_SOCKET = socket;
	const again = await starts(begun);
	await vi.waitFor(() => expect(asks).toHaveLength(1));
	delete process.env.MYCELIUM_WORKER_SOCKET;

	expect(first, "the start handed the seed keeps it").toEqual([keeps]);
	expect(handed, "a start made again keeps one its log lacks").toEqual([keeps]);
	expect(again, "a start handed none writes none").toEqual([]);
	expect(asks, "what the node was asked, of the log's seed").toEqual([
		{ StartedOwn: {} },
	]);
});
