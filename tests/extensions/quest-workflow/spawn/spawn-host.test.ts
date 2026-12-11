import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveRecord } from "../../../../extensions/quest-workflow/sessions/records.ts";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import {
	type ControlCall,
	hostBySetting,
	spawnInHost,
} from "../../../../extensions/quest-workflow/verbs/spawn-host.ts";
import { hostSocketPath } from "../../../../host/service/address.ts";
import { hostRefusal } from "../../../../host/service/dispatch.ts";
import type { ControlRequest } from "../../../../host/service/protocol.ts";
import { listenControl } from "../../../../host/service/server.ts";
import {
	OPEN_UNSETTLED,
	unsettledMessage,
} from "../../../../host/service/unsettled-open.ts";
import { withSession } from "../../../../lib/core/session/index.ts";
import { recordUnlisted } from "../../../../lib/internal/fence/fence-log.ts";
import {
	joinSpawns,
	leaveSpawns,
	listedForStage,
	STAGE_VARIABLE,
} from "../../../../lib/internal/fence/fence-stage.ts";
import { packageConfigPath } from "../../../../lib/internal/paths.ts";
import { openRecord } from "../../../../lib/internal/quest/sessions/session-registry.ts";
import {
	isSigningAsk,
	SIGNING_ASK,
} from "../../../../lib/internal/session/signing.ts";
import { questAddress } from "../../../../lib/mesh/address.ts";
import { HostClientUnloaded } from "../../../../lib/mesh/host-control.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { installTestHost } from "../../../support/session-host.ts";
import { createEnvGuard } from "../_helpers.ts";

// A miss is counted from the system's log, which a test must never write.
vi.mock("../../../../lib/internal/fence/fence-log.ts", async (original) => ({
	...(await original<
		typeof import("../../../../lib/internal/fence/fence-log.ts")
	>()),
	recordUnlisted: vi.fn(async () => undefined),
}));

// A declared fence's claim holds only where this package keeps its mark.
const KEPT_HERE = process.platform === "linux";

const SAVED = [
	"HOME",
	"MYCELIUM_REALM",
	"PI_HOME_REALM",
	"XDG_CONFIG_HOME",
	"XDG_RUNTIME_DIR",
	"XDG_STATE_HOME",
];

let tmpRoot: string;
let runtime: string;
let saved: Record<string, string | undefined>;
let received: ControlRequest[];
let answer: (request: ControlRequest) => Promise<unknown>;
let listener: Awaited<ReturnType<typeof listenControl>> | undefined;

function fakeCtx(sessionId: string, extra: Record<string, unknown> = {}) {
	return {
		cwd: tmpRoot,
		sessionManager: { getSessionId: () => sessionId, isPersisted: () => true },
		...extra,
	} as unknown as Parameters<typeof handle>[2];
}

function identityFor(request: ControlRequest) {
	const cwd = request.op === "open" ? request.cwd : tmpRoot;
	const sessionId = randomUUID();
	return {
		sessionId,
		file: join(tmpRoot, "logs", `${sessionId}.jsonl`),
		cwd,
		state: "busy",
		since: new Date().toISOString(),
	};
}

/** A real private control socket for the realm's host, over a fake engine. */
async function serveHost(realm: string, kind: "attended" | "background") {
	listener = await listenControl({
		path: hostSocketPath(realm, kind, runtime),
		backend: {
			identity: {
				key: `${realm}-${kind}`,
				owner: { pid: process.pid, startedAt: 1 },
			},
			async execute(request) {
				received.push(request);
				return answer(request);
			},
		},
		report: () => {},
	});
}

/**
 * The realm's node, placing all work on `machine`, keeping each ask;
 * gone once it has placed when `gone`, so a start finds no node to ask.
 */
async function serveNode(machine: string, gone = false) {
	const asked: unknown[] = [];
	mkdirSync(join(runtime, "mycelium"), { recursive: true });
	const server = createServer((client) => {
		client.setEncoding("utf8");
		client.on("data", (line: string) => {
			const ask: unknown = JSON.parse(line.trim());
			asked.push(ask);
			const placing =
				typeof ask === "object" &&
				ask !== null &&
				("Place" in ask || "PlaceToStart" in ask);
			if (gone && placing) server.close();
			client.write(
				`${JSON.stringify({ Ok: { Placement: { placed: { machine, passed: [] } } } })}\n`,
			);
		});
	});
	await new Promise<void>((done) =>
		server.listen(join(runtime, "mycelium", "home.sock"), done),
	);
	return {
		asked,
		close: () => new Promise((closed) => server.close(closed)),
	};
}

/** Set quest-workflow's spawnHost in the package config the spawn reads. */
function setSpawnHost(value: unknown) {
	const path = packageConfigPath();
	mkdirSync(join(path, ".."), { recursive: true });
	writeFileSync(
		path,
		JSON.stringify({ sections: { "quest-workflow": { spawnHost: value } } }),
	);
}

/** What a result says, whichever way it went. */
function said(result: Awaited<ReturnType<typeof handle>>): string {
	return result.ok ? result.message : result.guidance;
}

async function questNamed(title: string, spawner = "spawner") {
	const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
	const created = await handle(state, fakePi(), fakeCtx(spawner), {
		action: "create",
		title,
	});
	if (!created.ok) throw new Error(created.guidance);
	return { state, id: state.questId as string };
}

function writeLog(id: string, ageMs: number): string {
	const dir = join(tmpRoot, ".pi", "agent", "sessions", "store-sub");
	mkdirSync(dir, { recursive: true });
	const path = join(dir, `2026-11-09T10-00-00-000Z_${id}.jsonl`);
	writeFileSync(
		path,
		JSON.stringify({ timestamp: new Date(Date.now() - ageMs).toISOString() }),
	);
	return path;
}

async function questWithSession(id: string, ageMs: number) {
	const quest = await questNamed("Alpha");
	await handle(quest.state, fakePi(), fakeCtx("spawner"), {
		action: "session-attach",
		sessionId: id,
	});
	return { ...quest, log: writeLog(id, ageMs) };
}

const envGuard = createEnvGuard();
beforeEach(() => {
	// A project doesn't take the root's clearMocks, so each test starts uncounted.
	vi.mocked(recordUnlisted).mockClear();
	envGuard.enter();
	saved = Object.fromEntries(SAVED.map((name) => [name, process.env[name]]));
	tmpRoot = mkdtempSync(join(tmpdir(), "spawn-host-"));
	runtime = mkdtempSync(join(tmpdir(), "k3-"));
	process.env.HOME = tmpRoot;
	process.env.MYCELIUM_REALM = "home";
	delete process.env.PI_HOME_REALM;
	delete process.env.XDG_CONFIG_HOME;
	// An unanswered spawn is kept under the state folder, here the test's.
	delete process.env.XDG_STATE_HOME;
	process.env.XDG_RUNTIME_DIR = runtime;
	received = [];
	answer = async (request) => identityFor(request);
});
afterEach(async () => {
	leaveSpawns();
	await listener?.close();
	listener = undefined;
	for (const [name, value] of Object.entries(saved)) {
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	}
	rmSync(tmpRoot, { recursive: true, force: true });
	rmSync(runtime, { recursive: true, force: true });
	envGuard.leave();
});

/** A background spawn into this test's folder, asked of the host directly. */
function backgroundSpawn() {
	return {
		kind: "background" as const,
		questId: "QEST-1",
		cwd: tmpRoot,
		chosenBy: "the folder the call named",
		env: { MYCELIUM_REALM: "home", XDG_RUNTIME_DIR: runtime },
		pending: join(tmpRoot, "pending"),
	};
}

/** `spawn` as a conversation on a room asks it: its environment names a worker's socket. */
function onARoom<T extends { env: Record<string, string | undefined> }>(
	spawn: T,
): T {
	return {
		...spawn,
		env: { ...spawn.env, MYCELIUM_WORKER_SOCKET: "/run/node/worker.sock" },
	};
}

/** Spawn a new quest's session into the background host, fenced, as asked. */
async function spawnFenced(): Promise<Awaited<ReturnType<typeof handle>>> {
	const { state, id } = await questNamed("Alpha");
	const result = await handle(state, fakePi(), fakeCtx("spawner"), {
		action: "spawn",
		id,
		host: "background",
		fence: "fence",
	});
	expect(result, said(result)).toMatchObject({ ok: true });
	return result;
}

/**
 * A background host and a quest whose idle session's open record kept
 * `env`, so a spawn adopts it.
 */
async function recordedWith(env: Record<string, string>) {
	await serveHost("home", "background");
	const resumed = randomUUID();
	const { state, id } = await questWithSession(resumed, 60 * 60 * 1000);
	saveRecord(
		openRecord({
			sessionId: resumed,
			instanceId: "inst",
			cwd: tmpRoot,
			questId: id,
			env,
			now: new Date(),
		}),
	);
	return { resumed, state, id };
}

describe("spawn into a host", () => {
	it("opens each quest's fresh session with its own quest and first words", async () => {
		await serveHost("home", "background");
		const alpha = await questNamed("Alpha", "one");
		const beta = await questNamed("Beta", "two");

		const first = await handle(alpha.state, fakePi(), fakeCtx("one"), {
			action: "spawn",
			id: alpha.id,
			host: "background",
			note: "Write the alpha tests.",
		});
		const second = await handle(beta.state, fakePi(), fakeCtx("two"), {
			action: "spawn",
			id: beta.id,
			host: "background",
		});

		expect(first).toMatchObject({ ok: true, details: { how: "host" } });
		expect(second).toMatchObject({ ok: true, details: { how: "host" } });
		if (!first.ok || !second.ok) throw new Error("expected both to open");
		expect(first.details?.sessionId).not.toBe(second.details?.sessionId);
		expect(received.map((r) => r.op)).toEqual(["open", "open"]);
		const [a, b] = received;
		if (a?.op !== "open" || b?.op !== "open") throw new Error("expected opens");
		expect(a).toMatchObject({ quest: alpha.id, attended: false, cwd: tmpRoot });
		expect(a.first).toContain(alpha.id);
		expect(a.first).toContain("Write the alpha tests.");
		expect(b).toMatchObject({ quest: beta.id });
		expect(b.first).toContain(beta.id);
		expect(b.first).not.toContain("Write the alpha tests.");
		expect(first.message).toContain("home-background host opened session");
	});

	// A spawn note is the spawner's order to the new session, read as a
	// pivot is (lib/orchestration/unasked-limits.ts): it starts, and
	// the spawner is told which sentence to mend.
	it("opens a session on a note narrowing a verdict the person didn't limit, and says which sentence to mend", async () => {
		await serveHost("home", "background");
		const { state, id } = await questNamed("Alpha");

		const opened = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			host: "background",
			note: "Review Jon's PR in Joel's name. Post no approval or block: a comment review.",
		});

		expect(opened).toMatchObject({ ok: true });
		expect(said(opened)).toContain(
			'Its note limits a verdict the person didn\'t ask to limit ("Post no approval or block: a comment review.")',
		);
		expect(said(opened)).toContain("a message to the session it started");
		expect(received.map((r) => r.op)).toEqual(["open"]);
		const [open] = received;
		if (open?.op !== "open") throw new Error("expected an open");
		expect(open.first, "the note went as written").toContain(
			"Post no approval or block: a comment review.",
		);
	});

	// Our own council, 8 December: a dry run was told its note "went as
	// written", and a start that failed, which may still land with the
	// note, was told nothing.
	it("says of a dry run's limiting note that nothing went", async () => {
		const { state, id } = await questNamed("Alpha");

		const planned = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			host: "background",
			dryRun: true,
			note: "Review Jon's PR in Joel's name. Post no approval or block: a comment review.",
		});

		expect(planned).toMatchObject({ ok: true });
		expect(said(planned)).toContain(
			'Its note limits a verdict the person didn\'t ask to limit ("Post no approval or block: a comment review.")',
		);
		expect(said(planned)).toContain("Nothing went");
		expect(said(planned)).not.toContain("It went as written");
		expect(received).toEqual([]);
	});

	it("says a failed start's limiting note, which may still land with it", async () => {
		await serveHost("home", "background");
		answer = async () => {
			throw new Error("engine failed");
		};
		const { state, id } = await questNamed("Alpha");

		const failed = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			host: "background",
			note: "Review Jon's PR in Joel's name. Post no approval or block: a comment review.",
		});

		expect(failed).toMatchObject({ ok: false });
		expect(said(failed)).toContain(
			'Its note limits a verdict the person didn\'t ask to limit ("Post no approval or block: a comment review.")',
		);
		expect(said(failed)).toContain("if this start still lands");
	});

	it("says nothing of a limit where the note puts none", async () => {
		await serveHost("home", "background");
		const { state, id } = await questNamed("Alpha");

		const opened = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			host: "background",
			note: "Review Jon's PR in Joel's name, approving or blocking as it deserves.",
		});

		expect(opened).toMatchObject({ ok: true });
		expect(said(opened)).not.toContain("limits a verdict");
	});

	it("hands a fresh session the first stage's token, listed, so it starts fenced", async () => {
		// The host's conversation has no id until it starts, so the token in
		// its environment is all its listing can go by.
		joinSpawns("stage 1");
		await serveHost("home", "background");
		const { state, id } = await questNamed("Alpha");
		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			host: "background",
		});
		expect(result).toMatchObject({ ok: true });
		const [open] = received;
		if (open?.op !== "open") throw new Error("expected an open");
		const token = open.env?.PI_FENCE_STAGE;
		expect(token, "the open carried no stage token").toMatch(/^[0-9a-f-]{36}$/);
		expect(listedForStage(token), "its token wasn't listed").toBe(true);
		expect(
			result.ok && result.details?.fence,
			"it claims the fence its token runs",
		).toEqual({ kind: "fence", from: "default" });
	});

	it("hands a fresh session no token until spawns join the stage", async () => {
		await serveHost("home", "background");
		const { state, id } = await questNamed("Alpha");
		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			host: "background",
		});
		expect(result, said(result)).toMatchObject({ ok: true });
		const [open] = received;
		if (open?.op !== "open") throw new Error("expected an open");
		expect(
			open.env?.PI_FENCE_STAGE,
			"a spawn was staged before spawns joined",
		).toBeUndefined();
		expect(
			recordUnlisted,
			"an unstaged spawn read as a miss",
		).not.toHaveBeenCalled();
	});

	it("hands a fresh session its spawner's sandbox, though spawns have not joined the stage", async () => {
		vi.stubEnv("PI_SANDBOX", "fence");
		try {
			await serveHost("home", "background");
			const { state, id } = await questNamed("Alpha");
			const result = await handle(state, fakePi(), fakeCtx("spawner"), {
				action: "spawn",
				id,
				host: "background",
			});
			expect(result, said(result)).toMatchObject({ ok: true });
			const [open] = received;
			if (open?.op !== "open") throw new Error("expected an open");
			expect(open.env, "the open lacks the spawner's sandbox").toEqual({
				PI_SANDBOX: "fence",
				PI_FENCE_DECLARED: "1",
			});
			expect(
				result.ok && result.details?.fence,
				"it claims none, which is less than it runs",
			).toEqual({ kind: "none", from: "default" });
		} finally {
			vi.unstubAllEnvs();
		}
	});

	it("starts nothing from inside a sandbox for a command that is not pi alone", async () => {
		vi.stubEnv("PI_SANDBOX", "fence");
		try {
			await serveHost("home", "background");
			const { state, id } = await questNamed("Alpha");
			const result = await handle(state, fakePi(), fakeCtx("spawner"), {
				action: "spawn",
				id,
				command: "gh pr review 12 --approve",
			});
			expect(result.ok, said(result)).toBe(false);
			expect(said(result)).toContain(
				"Nothing was started: this session's commands run in the fence sandbox",
			);
			expect(received, "something was asked of the host").toEqual([]);
		} finally {
			vi.unstubAllEnvs();
		}
	});

	it("opens a max session's spawn at the default level in a host too old for max", async () => {
		await serveHost("home", "background");
		answer = async (request) => {
			if (request.op === "open" && request.thinkingLevel === "max")
				throw hostRefusal("invalid_request", "Invalid host control request");
			return identityFor(request);
		};
		const { state, id } = await questNamed("Alpha");
		const result = await handle(
			state,
			fakePi(),
			fakeCtx("spawner", {
				model: { provider: "anthropic", id: "claude-opus-5-5" },
				thinkingLevel: "max",
			}),
			{ action: "spawn", id, host: "background" },
		);
		expect(result, said(result)).toMatchObject({ ok: true });
		expect(
			received.map((r) => r.op),
			"asked once more",
		).toEqual(["open", "open"]);
		expect(received[0]).toMatchObject({ op: "open", thinkingLevel: "max" });
		const again = received.at(1);
		if (again?.op !== "open") throw new Error("expected a second open");
		expect(again.thinkingLevel, "the second open still carried max").toBe(
			undefined,
		);
		expect(again.model).toEqual({
			provider: "anthropic",
			id: "claude-opus-5-5",
		});
		expect(said(result)).toContain("runs at the host's default level");
		expect(
			recordUnlisted,
			"a level read as a stage miss",
		).not.toHaveBeenCalled();
	});

	it("opens it unstaged, saying so, in a host too old for the token", async () => {
		joinSpawns("stage 1");
		await serveHost("home", "background");
		answer = async (request) => {
			if (request.op === "open" && request.env?.PI_FENCE_STAGE)
				throw hostRefusal("invalid_request", "Invalid host control request");
			return identityFor(request);
		};
		const { state, id } = await questNamed("Alpha");
		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			host: "background",
		});
		expect(result, said(result)).toMatchObject({ ok: true });
		expect(
			received.map((r) => r.op),
			"asked once more",
		).toEqual(["open", "open"]);
		const again = received.at(1);
		if (again?.op !== "open") throw new Error("expected an open");
		expect(
			again.env,
			"the second open still carried the token",
		).toBeUndefined();
		expect(said(result)).toContain("starts outside the stage");
		expect(
			result.ok && result.details?.fence,
			"it claims what runs without the token",
		).toEqual({ kind: "none", from: "default" });
		expect(recordUnlisted, "the miss was not counted").toHaveBeenCalledWith(
			expect.objectContaining({ kind: "host", error: "older-host" }),
		);
	});

	it.runIf(KEPT_HERE)(
		"hands a declared fence to the host with the mark that keeps it, and claims it",
		async () => {
			await serveHost("home", "background");
			const result = await spawnFenced();
			const [open] = received;
			if (open?.op !== "open") throw new Error("expected an open");
			expect(open.env, "the open lacks the fence or its mark").toEqual({
				PI_SANDBOX: "fence",
				PI_FENCE_DECLARED: "1",
			});
			expect(
				result.ok && result.details?.fence,
				"it claims the fence it declared",
			).toEqual({ kind: "fence", from: "spawn" });
		},
	);

	it("opens a declared fence without its mark in a host too old for it, claiming none", async () => {
		await serveHost("home", "background");
		answer = async (request) => {
			if (request.op === "open" && request.env?.PI_FENCE_DECLARED)
				throw hostRefusal("invalid_request", "Invalid host control request");
			return identityFor(request);
		};
		const result = await spawnFenced();
		const again = received.at(1);
		if (again?.op !== "open") throw new Error("expected a second open");
		expect(again.env, "the second open still carried the mark").toEqual({
			PI_SANDBOX: "fence",
		});
		expect(
			result.ok && result.details?.fence,
			"it claims the fence its pi lifts",
		).toEqual({ kind: "none", from: "default" });
		expect(said(result), "it says the fence is lifted").toContain(
			"lifts the fence it declared",
		);
		expect(said(result), "a mark alone never loses the stage").not.toContain(
			"starts outside the stage",
		);
		expect(
			recordUnlisted,
			"a dropped mark was counted as the stage's miss",
		).not.toHaveBeenCalled();
	});

	it("keeps the token for a host that knows it but not the mark, counting no miss", async () => {
		joinSpawns("stage 1");
		await serveHost("home", "background");
		answer = async (request) => {
			if (request.op === "open" && request.env?.PI_FENCE_DECLARED)
				throw hostRefusal("invalid_request", "Invalid host control request");
			return identityFor(request);
		};
		const result = await spawnFenced();
		expect(
			received.map((r) => r.op),
			"asked once more, without the mark alone",
		).toEqual(["open", "open"]);
		const again = received.at(1);
		if (again?.op !== "open") throw new Error("expected a second open");
		expect(
			again.env?.PI_FENCE_STAGE,
			"the token is kept past the mark",
		).toEqual(expect.any(String));
		expect(again.env?.PI_FENCE_DECLARED, "the mark is dropped").toBe(undefined);
		expect(result, "it says it went without the mark alone").toMatchObject({
			details: { unstaged: false, unmarked: true },
		});
		expect(
			recordUnlisted,
			"a session that kept its token is no miss",
		).not.toHaveBeenCalled();
	});

	it("drops the token after the mark for a host that knows neither, counting one miss", async () => {
		joinSpawns("stage 1");
		await serveHost("home", "background");
		answer = async (request) => {
			if (
				request.op === "open" &&
				(request.env?.PI_FENCE_DECLARED || request.env?.PI_FENCE_STAGE)
			)
				throw hostRefusal("invalid_request", "Invalid host control request");
			return identityFor(request);
		};
		const result = await spawnFenced();
		expect(
			received.map((r) => r.op),
			"without the mark, then without the token",
		).toEqual(["open", "open", "open"]);
		const last = received.at(2);
		if (last?.op !== "open") throw new Error("expected a third open");
		expect(last.env, "only the sandbox is left").toEqual({
			PI_SANDBOX: "fence",
		});
		expect(
			new Set(received.map((r) => r.id)).size,
			"each try is a request of its own",
		).toBe(3);
		expect(
			said(result).match(/Its host runs code from before/g),
			"the older host is said once",
		).toHaveLength(1);
		expect(
			recordUnlisted,
			"the dropped token is one miss",
		).toHaveBeenCalledTimes(1);
	});

	it("counts no older host when the open without the token is refused too", async () => {
		joinSpawns("stage 1");
		await serveHost("home", "background");
		answer = async (request) => {
			if (request.op === "open")
				throw hostRefusal("invalid_request", "Invalid host control request");
			return identityFor(request);
		};
		const { state, id } = await questNamed("Alpha");
		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			host: "background",
		});
		expect(result, said(result)).toMatchObject({ ok: false });
		expect(said(result)).not.toContain("starts outside the stage");
		expect(
			recordUnlisted,
			"a refusal for another reason was counted as an older host",
		).not.toHaveBeenCalled();
	});

	it("carries the asking session's model to an attended host", async () => {
		await serveHost("home", "attended");
		const { state, id } = await questNamed("Alpha");
		const result = await handle(
			state,
			fakePi(),
			fakeCtx("spawner", {
				model: { provider: "anthropic", id: "claude-opus-5-5" },
				thinkingLevel: "high",
			}),
			{ action: "spawn", id, host: "attended" },
		);
		expect(result).toMatchObject({ ok: true, details: { attended: true } });
		if (!result.ok) throw new Error("expected it to open");
		const attach = [
			"mycelium",
			"--realm",
			"home",
			"attach",
			"--host",
			"home-attended",
			"--session",
			result.details?.sessionId,
		];
		expect(result.details?.attach, "how to view it").toEqual(attach);
		expect(result.message).toContain(attach.join(" "));
		expect(received[0]).toMatchObject({
			op: "open",
			attended: true,
			model: { provider: "anthropic", id: "claude-opus-5-5" },
			thinkingLevel: "high",
		});
	});

	it("opens a host session on the model the spawn names", async () => {
		await serveHost("home", "background");
		const { state, id } = await questNamed("Alpha");
		const fable = { provider: "fable", id: "fable-5.2" };
		const asking = {
			...(fakeCtx("spawner", {
				model: { provider: "anthropic", id: "claude-opus-5-5" },
				thinkingLevel: "high",
			}) as object),
			modelRegistry: { getAll: () => [fable], getAvailable: () => [fable] },
		} as unknown as Parameters<typeof handle>[2];
		const result = await handle(state, fakePi(), asking, {
			action: "spawn",
			id,
			host: "background",
			model: "fable/fable-5.2",
		});
		if (!result.ok) throw new Error(said(result));
		expect(received[0]).toMatchObject({
			op: "open",
			model: fable,
			thinkingLevel: "high",
		});
		expect(result.message).toContain(
			"It runs on fable/fable-5.2 at high thinking, as the spawn named.",
		);
	});

	it("opens a fresh session on a named model rather than adopting one on its own", async () => {
		// An adopted session keeps the model its log names, so the answer
		// would name a model it doesn't run.
		await serveHost("home", "background");
		const idle = randomUUID();
		const { state, id } = await questWithSession(idle, 60 * 60 * 1000);
		const fable = { provider: "fable", id: "fable-5.2" };
		const asking = {
			...(fakeCtx("spawner") as object),
			modelRegistry: { getAll: () => [fable], getAvailable: () => [fable] },
		} as unknown as Parameters<typeof handle>[2];
		const result = await handle(state, fakePi(), asking, {
			action: "spawn",
			id,
			host: "background",
			model: "fable/fable-5.2",
		});
		if (!result.ok) throw new Error(said(result));
		expect(received).toEqual([
			expect.objectContaining({ op: "open", model: fable }),
		]);
		expect(result.message).toContain(
			`It starts afresh rather than reopening ${idle}, which keeps the model it was started on.`,
		);
	});

	it("reads the realm and socket from the asking conversation, not the host process", async () => {
		await serveHost("alpha", "background");
		process.env.MYCELIUM_REALM = "beta";
		const alpha = await questNamed("Alpha", "a");
		const beta = await questNamed("Beta", "b");
		const host = installTestHost();
		try {
			host.host.env("a").set("MYCELIUM_REALM", "alpha");
			host.host.env("a").set("XDG_RUNTIME_DIR", runtime);
			host.host.env("b").set("MYCELIUM_REALM", "beta");
			host.host.env("b").set("XDG_RUNTIME_DIR", runtime);
			// The host runs each conversation's tool calls inside its session.
			const fromA = await withSession("a", () =>
				handle(alpha.state, fakePi(), fakeCtx("a"), {
					action: "spawn",
					id: alpha.id,
					host: "background",
				}),
			);
			const fromB = await withSession("b", () =>
				handle(beta.state, fakePi(), fakeCtx("b"), {
					action: "spawn",
					id: beta.id,
					host: "background",
				}),
			);
			expect(fromA).toMatchObject({
				ok: true,
				details: { host: "alpha-background" },
			});
			expect(fromB).toMatchObject({ ok: false });
			if (fromB.ok) throw new Error("expected b to find no host");
			expect(fromB.guidance).toContain("No beta-background host is listening");
			expect(received).toHaveLength(1);
		} finally {
			host.dispose();
		}
	});

	it("adopts an idle session from its log without first words", async () => {
		await serveHost("home", "background");
		const resumed = randomUUID();
		const { state, id, log } = await questWithSession(resumed, 60 * 60 * 1000);
		answer = async () => ({
			...identityFor(received[0] as ControlRequest),
			sessionId: resumed,
		});
		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			host: "background",
		});
		expect(result).toMatchObject({
			ok: true,
			details: { how: "host", resumedSessionId: resumed },
		});
		expect(received).toEqual([
			expect.objectContaining({ op: "adopt", sessionFile: log, quest: id }),
		]);
		expect(received[0], "adopt carries no first words").not.toHaveProperty(
			"first",
		);
		expect(
			received[0],
			"a session with no record of a fence moves in as the host runs",
		).not.toHaveProperty("env");
	});

	it("adopts a session that ran fenced as fenced", async () => {
		const { resumed, state, id } = await recordedWith({ PI_SANDBOX: "fence" });
		answer = async () => ({
			...identityFor(received[0] as ControlRequest),
			sessionId: resumed,
		});
		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			host: "background",
		});
		expect(received, "the adopt says the fence its record kept").toEqual([
			expect.objectContaining({ op: "adopt", env: { PI_SANDBOX: "fence" } }),
		]);
		expect(said(result), "this spawn handed it nothing").not.toContain(
			"It is handed",
		);
	});

	it("adopts a session with no record of a fence into its spawner's sandbox, from inside one", async () => {
		vi.stubEnv("PI_SANDBOX", "fence");
		try {
			await serveHost("home", "background");
			const resumed = randomUUID();
			const { state, id } = await questWithSession(resumed, 60 * 60 * 1000);
			answer = async () => ({
				...identityFor(received[0] as ControlRequest),
				sessionId: resumed,
			});

			const result = await handle(state, fakePi(), fakeCtx("spawner"), {
				action: "spawn",
				id,
				host: "background",
			});

			expect(result, said(result)).toMatchObject({ ok: true });
			expect(received, "the adopt lacks the spawner's sandbox").toEqual([
				expect.objectContaining({
					op: "adopt",
					env: { PI_SANDBOX: "fence", PI_FENCE_DECLARED: "1" },
				}),
			]);
			expect(said(result)).toContain("It is handed the fence sandbox");
		} finally {
			vi.unstubAllEnvs();
		}
	});

	it.each([
		["strict", "fence", "strict"],
		["fence", "strict", "strict"],
		["off", "fence", "fence"],
		["fence", "fence", "fence"],
	])(
		"adopts a session whose record kept %s, from inside %s, as %s",
		async (kept, inside, adopted) => {
			vi.stubEnv("PI_SANDBOX", inside);
			try {
				const { resumed, state, id } = await recordedWith({
					PI_SANDBOX: kept,
					PI_SPAWNER: "kept",
				});
				answer = async () => ({
					...identityFor(received[0] as ControlRequest),
					sessionId: resumed,
				});

				const result = await handle(state, fakePi(), fakeCtx("spawner"), {
					action: "spawn",
					id,
					host: "background",
				});

				expect(received).toHaveLength(1);
				expect(received[0], "the stricter of the two").toMatchObject({
					op: "adopt",
					env: { PI_SANDBOX: adopted, PI_SPAWNER: "kept" },
				});
				expect(
					(received[0] as { env?: Record<string, string> }).env
						?.PI_FENCE_DECLARED,
					"the mark goes only beside the fence",
				).toBe(adopted === "fence" ? "1" : undefined);
				expect(said(result), "it names what the adopt carried").toContain(
					`It is handed the ${adopted} sandbox`,
				);
			} finally {
				vi.unstubAllEnvs();
			}
		},
	);

	it("opens nothing from inside a sandbox in a host too old for the mark, asking it once", async () => {
		vi.stubEnv("PI_SANDBOX", "fence");
		try {
			await serveHost("home", "background");
			const { state, id } = await questNamed("Alpha");
			answer = async (request) => {
				if (request.op === "open" && request.env?.PI_FENCE_DECLARED)
					throw hostRefusal("invalid_request", "Invalid host control request");
				return identityFor(request);
			};

			const result = await handle(state, fakePi(), fakeCtx("spawner"), {
				action: "spawn",
				id,
				host: "background",
			});

			expect(result, said(result)).toMatchObject({ ok: false });
			expect(received, "asked again without the mark").toHaveLength(1);
			expect(said(result)).toContain(
				"It may run code from before the fence's own variables reached hosts, and from inside a sandbox a session is opened in that sandbox or not at all, so it was not asked again without them.",
			);
		} finally {
			vi.unstubAllEnvs();
		}
	});

	it("adopts nothing from inside a sandbox in a host too old for the mark, asking it once", async () => {
		vi.stubEnv("PI_SANDBOX", "fence");
		try {
			const { resumed, state, id } = await recordedWith({ PI_SANDBOX: "off" });
			answer = async (request) => {
				if (request.op === "adopt" && request.env?.PI_FENCE_DECLARED)
					throw hostRefusal("invalid_request", "Invalid host control request");
				return { ...identityFor(request), sessionId: resumed };
			};

			const result = await handle(state, fakePi(), fakeCtx("spawner"), {
				action: "spawn",
				id,
				host: "background",
			});

			expect(result, said(result)).toMatchObject({ ok: false });
			expect(received, "asked again without the mark").toHaveLength(1);
			expect(said(result)).toContain("so it was not asked again without them.");
		} finally {
			vi.unstubAllEnvs();
		}
	});

	it("adopts without its mark in a host too old for it, as an open is opened", async () => {
		const { resumed, state, id } = await recordedWith({
			PI_SANDBOX: "fence",
			PI_FENCE_DECLARED: "1",
		});
		answer = async (request) => {
			if (request.op === "adopt" && request.env?.PI_FENCE_DECLARED)
				throw hostRefusal("invalid_request", "Invalid host control request");
			return { ...identityFor(request), sessionId: resumed };
		};
		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			host: "background",
		});
		expect(result, said(result)).toMatchObject({ ok: true });
		expect(received, "adopted again without the mark").toEqual([
			expect.objectContaining({ op: "adopt" }),
			expect.objectContaining({ op: "adopt", env: { PI_SANDBOX: "fence" } }),
		]);
		expect(result, "it says it went without the mark alone").toMatchObject({
			details: { unstaged: false, unmarked: true },
		});
		expect(recordUnlisted, "a dropped mark is no miss").not.toHaveBeenCalled();
	});

	it("adopts without its recorded token in a host that knows neither, counting no miss, since its session was listed by id", async () => {
		const { resumed, state, id } = await recordedWith({
			PI_SANDBOX: "fence",
			PI_FENCE_DECLARED: "1",
			PI_FENCE_STAGE: "0197a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
		});
		answer = async (request) => {
			if (
				request.op === "adopt" &&
				(request.env?.PI_FENCE_DECLARED || request.env?.PI_FENCE_STAGE)
			)
				throw hostRefusal("invalid_request", "Invalid host control request");
			return { ...identityFor(request), sessionId: resumed };
		};
		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			host: "background",
		});
		expect(result, said(result)).toMatchObject({
			ok: true,
			details: { unstaged: false, unmarked: true },
		});
		expect(received.at(-1), "adopted at last with neither").toMatchObject({
			op: "adopt",
			env: { PI_SANDBOX: "fence" },
		});
		expect(said(result), "it never says it left the stage").not.toContain(
			"starts outside the stage",
		);
		expect(recordUnlisted, "nothing was lost to count").not.toHaveBeenCalled();
	});

	it("refuses to adopt with a note, or a session still live, sending nothing", async () => {
		await serveHost("home", "background");
		const idle = await questWithSession(randomUUID(), 60 * 60 * 1000);
		const noted = await handle(idle.state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id: idle.id,
			host: "background",
			note: "Carry on.",
		});
		expect(noted).toMatchObject({ ok: false });
		if (noted.ok) throw new Error("expected a refusal");
		expect(noted.guidance).toContain("without first words");

		const live = await questWithSession(randomUUID(), 0);
		const busy = await handle(live.state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id: live.id,
			host: "background",
		});
		expect(busy).toMatchObject({ ok: false });
		if (busy.ok) throw new Error("expected a refusal");
		expect(busy.guidance).toContain("second writer");
		expect(received).toEqual([]);
	});

	it("describes a dry run without calling the host", async () => {
		const { state, id } = await questNamed("Alpha");
		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			host: "background",
			dryRun: true,
		});
		expect(result).toMatchObject({
			ok: true,
			details: {
				how: "host",
				socket: hostSocketPath("home", "background", runtime),
				request: { op: "open", quest: id },
			},
		});
		if (!result.ok) throw new Error("expected a plan");
		expect(result.message).toContain("Would ask the home-background host");
	});

	it("refuses host beside a terminal, a layout, a suffixed verb or another command", async () => {
		const { state, id } = await questNamed("Alpha");
		for (const clash of [
			{ action: "spawn", terminal: "kitty" },
			{ action: "spawn", layout: "tab" },
			{ action: "spawn-tab" },
			{ action: "spawn", machine: "elsewhere" },
			{ action: "spawn", command: "pi --model x" },
		]) {
			const result = await handle(state, fakePi(), fakeCtx("spawner"), {
				id,
				host: "background",
				...clash,
			});
			expect(result, JSON.stringify(clash)).toMatchObject({ ok: false });
		}
		const odd = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			host: "kitty",
		});
		expect(odd).toMatchObject({ ok: false });
		const reopen = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "reopen-sessions",
			host: "background",
		});
		expect(reopen).toMatchObject({ ok: false });
	});

	it("names the host's refusal and opens nothing else", async () => {
		await serveHost("home", "background");
		answer = async () => {
			throw new Error("engine failed");
		};
		const { state, id } = await questNamed("Alpha");
		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			host: "background",
		});
		expect(result).toMatchObject({ ok: false });
		if (result.ok) throw new Error("expected a refusal");
		expect(result.guidance).toContain("refused");
		expect(result.guidance).toContain("operation_failed");
	});

	it("says the outcome is unknown when an accepted answer is unreadable", async () => {
		await serveHost("home", "background");
		answer = async () => ({ sessionId: "not-a-uuid" });
		const { state, id } = await questNamed("Alpha");
		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			host: "background",
		});
		expect(result).toMatchObject({ ok: false });
		if (result.ok) throw new Error("expected a refusal");
		expect(result.guidance).toContain("is unknown");
	});

	it("says the outcome is unknown when the reply never comes, without retrying", async () => {
		let calls = 0;
		const result = await spawnInHost(
			{
				kind: "background",
				questId: "QEST-1",
				cwd: tmpRoot,
				chosenBy: "the folder the call named",
				env: { MYCELIUM_REALM: "home", XDG_RUNTIME_DIR: runtime },
			},
			async () => {
				calls += 1;
				throw new Error("Host control request timed out; outcome unknown");
			},
		);
		expect(calls).toBe(1);
		expect(result).toMatchObject({ ok: false });
		if (result.ok) throw new Error("expected a refusal");
		expect(result.guidance).toContain("is unknown");
		expect(result.guidance).toContain("timed out");
	});

	it("says nothing was opened, not that the outcome is unknown, when the host's client didn't load", async () => {
		const result = await spawnInHost(
			{
				kind: "background",
				questId: "QEST-1",
				cwd: tmpRoot,
				chosenBy: "the folder the call named",
				env: { MYCELIUM_REALM: "home", XDG_RUNTIME_DIR: runtime },
			},
			async () => {
				throw new HostClientUnloaded(new Error("Cannot find module 'zod'"));
			},
		);
		expect(result).toMatchObject({ ok: false });
		if (result.ok) throw new Error("expected a refusal");
		expect(result.guidance).toContain(
			"This pi couldn't ask the home-background host anything: the host's client didn't load (Cannot find module 'zod'). Nothing was sent, so nothing was opened.",
		);
		expect(result.guidance).not.toContain("is unknown");
	});

	it("opens in a terminal, saying why, when the host's client didn't load to ask", async () => {
		const chosen = await hostBySetting(
			{
				setting: "background",
				params: { action: "spawn" },
				placedHere: true,
				agent: async () => "pi",
				env: { MYCELIUM_REALM: "home", XDG_RUNTIME_DIR: runtime },
			},
			async () => {
				throw new HostClientUnloaded(new Error("Cannot find module 'zod'"));
			},
		);
		expect(chosen.kind).toBeUndefined();
		expect(chosen.note).toContain(
			"but this pi couldn't ask the home-background host anything (the host's client didn't load (Cannot find module 'zod')), so it opens in a terminal.",
		);
	});

	// IKQ63G, 20 November: a spawn asked again after its open timed out
	// opened a second conversation beside the first.
	it("sends a spawn asked again after a lost answer under the first's id, then a new one once answered", async () => {
		const spawn = backgroundSpawn();
		const sent: ControlRequest[] = [];
		let lost = true;
		const call: ControlCall = async (_socket, request) => {
			sent.push(request);
			if (lost) throw new Error("Host control request timed out");
			return { v: 1, id: request.id, ok: true, result: identityFor(request) };
		};
		const first = await spawnInHost(spawn, call);
		if (first.ok) throw new Error("expected the first to go unanswered");
		expect(first.guidance, "names the id kept").toContain(sent[0]?.id);
		lost = false;
		const again = await spawnInHost(spawn, call);
		expect(again, "answered").toMatchObject({ ok: true });
		const after = await spawnInHost(spawn, call);
		expect(after, "answered").toMatchObject({ ok: true });
		const [one, two, three] = sent.map((request) => request.id);
		expect(two, "the retry repeats the lost one's id").toBe(one);
		expect(three, "a spawn after an answer is new").not.toBe(one);
	});

	// Each spawn lists the fence's first stage under a token of its own,
	// so a retry carries a new one and must still repeat the first's id.
	it("repeats the lost one's id for a staged spawn asked again with a fresh token", async () => {
		const spawn = backgroundSpawn();
		const sent: ControlRequest[] = [];
		const call: ControlCall = async (_socket, request) => {
			sent.push(request);
			throw new Error("Host control request timed out");
		};
		await spawnInHost({ ...spawn, carried: { [STAGE_VARIABLE]: "t-1" } }, call);
		await spawnInHost({ ...spawn, carried: { [STAGE_VARIABLE]: "t-2" } }, call);
		const [one, two] = sent.map((request) => request.id);
		expect(two, "the restaged retry repeats the lost one's id").toBe(one);
	});

	it("sends a new id when the spawn asked again asks for something else", async () => {
		const spawn = backgroundSpawn();
		const sent: ControlRequest[] = [];
		const call: ControlCall = async (_socket, request) => {
			sent.push(request);
			throw new Error("Host control request timed out");
		};
		await spawnInHost(spawn, call);
		await spawnInHost({ ...spawn, note: "Something else entirely." }, call);
		const [one, two] = sent.map((request) => request.id);
		expect(two, "another ask, another id").not.toBe(one);
	});

	it("sends a new id after a refusal, which a repeat would only get again", async () => {
		const spawn = backgroundSpawn();
		const sent: ControlRequest[] = [];
		const replies: Awaited<ReturnType<ControlCall>>[] = [];
		const call: ControlCall = async (_socket, request) => {
			sent.push(request);
			if (sent.length === 1) throw new Error("Host control request timed out");
			const reply =
				sent.length === 2
					? {
							v: 1 as const,
							id: request.id,
							ok: false as const,
							error: { code: "busy", message: "Not now" },
						}
					: {
							v: 1 as const,
							id: request.id,
							ok: true as const,
							result: identityFor(request),
						};
			replies.push(reply);
			return reply;
		};
		await spawnInHost(spawn, call);
		const refused = await spawnInHost(spawn, call);
		expect(refused, "refused").toMatchObject({ ok: false });
		await spawnInHost(spawn, call);
		const [one, two, three] = sent.map((request) => request.id);
		expect(two, "the retry repeats the lost one's id").toBe(one);
		expect(three, "a spawn after a refusal is new").not.toBe(one);
	});

	// 23 November (ff6ecdd4): a host whose child loaded slowly said so as
	// a refusal, and the spawn reported nothing opened while it ran; its
	// opens are in spawn-still-opening.test.ts, and its adopt through the
	// quest's own session is here.
	it("says it still adopts a session whose child answered late", async () => {
		await serveHost("home", "background");
		const resumed = randomUUID();
		const { state, id } = await questWithSession(resumed, 60 * 60 * 1000);
		answer = () => {
			throw hostRefusal(OPEN_UNSETTLED, unsettledMessage(resumed));
		};

		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			host: "background",
		});

		expect(received).toEqual([expect.objectContaining({ op: "adopt" })]);
		expect(result).toMatchObject({
			ok: true,
			details: { how: "host", loading: true, resumedSessionId: resumed },
		});
		expect(said(result)).toContain(`still adopting session ${resumed}`);
	});

	it("keeps the id of a yes it couldn't read, and says to check the list first", async () => {
		const spawn = backgroundSpawn();
		const sent: ControlRequest[] = [];
		const call: ControlCall = async (_socket, request) => {
			sent.push(request);
			return {
				v: 1,
				id: request.id,
				ok: true,
				result: { sessionId: "not-a-uuid" },
			};
		};
		const unread = await spawnInHost(spawn, call);
		if (unread.ok) throw new Error("expected an unreadable yes to refuse");
		expect(unread.guidance, "names the id kept").toContain(sent[0]?.id);
		expect(unread.guidance).toContain("check the host's list");
		await spawnInHost(spawn, call);
		const [one, two] = sent.map((request) => request.id);
		expect(two, "the retry repeats the unread one's id").toBe(one);
	});

	// A host gone since restarts holding what the lost ask opened, but not
	// the ask, so the spawn names it rather than only the missing host.
	it("names an earlier unanswered spawn when it finds no host listening", async () => {
		const spawn = backgroundSpawn();
		const sent: ControlRequest[] = [];
		const call: ControlCall = async (_socket, request) => {
			sent.push(request);
			if (sent.length === 1) throw new Error("Host control request timed out");
			throw Object.assign(new Error("connect ECONNREFUSED"), {
				code: "ECONNREFUSED",
			});
		};
		await spawnInHost(spawn, call);
		const down = await spawnInHost(spawn, call);
		if (down.ok) throw new Error("expected no host to refuse");
		expect(down.guidance).toContain("nothing was opened");
		expect(down.guidance).toContain(`(id ${sent[0]?.id}) went unanswered`);
	});

	// A room runs no pi host, so the refusal there ends with the call
	// that does start a cell from it (Joel, 11 December).
	it("names the call that starts a cell where a room finds no host listening", async () => {
		const call: ControlCall = async () => {
			throw Object.assign(new Error("connect ENOENT"), { code: "ENOENT" });
		};
		const down = await spawnInHost(onARoom(backgroundSpawn()), call);
		if (down.ok) throw new Error("expected no host to refuse");
		expect(down.guidance).toContain("nothing was opened");
		expect(down.guidance).toContain("mesh_sprout");
	});

	// The asking conversation's environment says whether it is on a
	// room, never the process's: a host holds conversations of both.
	it("says nothing of a room the process is on where the asking conversation is on none", async () => {
		const call: ControlCall = async () => {
			throw Object.assign(new Error("connect ENOENT"), { code: "ENOENT" });
		};
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", "/run/node/worker.sock");
		try {
			const down = await spawnInHost(backgroundSpawn(), call);
			if (down.ok) throw new Error("expected no host to refuse");
			expect(down.guidance).not.toContain("mesh_sprout");
		} finally {
			vi.unstubAllEnvs();
		}
	});

	// An earlier ask may have opened one, so a new cell beside it would
	// be a second: the refusal says to check the host's list, alone.
	it("names no call that starts a cell where a room's earlier spawn went unanswered", async () => {
		const spawn = onARoom(backgroundSpawn());
		const sent: ControlRequest[] = [];
		const call: ControlCall = async (_socket, request) => {
			sent.push(request);
			if (sent.length === 1) throw new Error("Host control request timed out");
			throw Object.assign(new Error("connect ENOENT"), { code: "ENOENT" });
		};
		await spawnInHost(spawn, call);
		const down = await spawnInHost(spawn, call);
		if (down.ok) throw new Error("expected no host to refuse");
		expect(down.guidance).toContain("went unanswered");
		expect(down.guidance).not.toContain("mesh_sprout");
	});

	it("says nothing of a room where a machine that is none finds no host", async () => {
		const call: ControlCall = async () => {
			throw Object.assign(new Error("connect ENOENT"), { code: "ENOENT" });
		};
		const down = await spawnInHost(backgroundSpawn(), call);
		if (down.ok) throw new Error("expected no host to refuse");
		expect(down.guidance).not.toContain("mesh_sprout");
	});

	// What this send opened is nothing, but the ask it repeats may have.
	it("names an earlier unanswered spawn when the host's client didn't load to repeat it", async () => {
		const spawn = backgroundSpawn();
		const sent: ControlRequest[] = [];
		const call: ControlCall = async (_socket, request) => {
			sent.push(request);
			if (sent.length === 1) throw new Error("Host control request timed out");
			throw new HostClientUnloaded(new Error("Cannot find module 'zod'"));
		};
		await spawnInHost(spawn, call);
		const unloaded = await spawnInHost(spawn, call);
		if (unloaded.ok) throw new Error("expected an unloaded client to refuse");
		expect(unloaded.guidance).toContain("Nothing was sent");
		expect(unloaded.guidance).toContain(`(id ${sent[0]?.id}) went unanswered`);
	});

	it("sends a plain spawn to the host quest-workflow.spawnHost names, with no window", async () => {
		setSpawnHost("background");
		await serveHost("home", "background");
		const { state, id } = await questNamed("Alpha");
		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			note: "Write the tests.",
		});
		expect(result).toMatchObject({
			ok: true,
			details: { how: "host", host: "home-background" },
		});
		expect(received.map((r) => r.op)).toEqual(["list", "open"]);
		expect(received[1]).toMatchObject({ op: "open", quest: id });
		expect(said(result)).toContain("quest-workflow.spawnHost is background");
	});

	// Joel, 1 December: agents "need to be running in mycelium, not
	// stranded pi hosts on this local machine". Through the whole spawn, so
	// each step that carries the node's placing here is held to it.
	it("starts a plain spawn the node places here held, over spawnHost", async () => {
		setSpawnHost("background");
		await serveHost("home", "background");
		const node = await serveNode(hostname().split(".")[0] ?? "");
		const { state, id } = await questNamed("Alpha");
		try {
			const result = await handle(state, fakePi(), fakeCtx("spawner"), {
				action: "spawn",
				id,
				dryRun: true,
			});
			expect(said(result)).toContain("mycelium node to start a held session");
			expect(said(result)).toContain("starts held as its cell");
			expect(
				node.asked.filter(
					(ask) =>
						typeof ask === "object" &&
						ask !== null &&
						("Place" in ask || "PlaceToStart" in ask),
				),
				"the node was asked where, once",
			).toEqual([{ Place: { needs: ["cloud"], fence: expect.anything() } }]);
			expect(received, "no host is asked anything").toEqual([]);
		} finally {
			await node.close();
		}
	});

	// Council 000053, B: a held start no node was there to take falls
	// back as a spawn with no node goes, to the host spawnHost names.
	it("sends a spawn whose held start found no node to the host spawnHost names", async () => {
		setSpawnHost("background");
		await serveHost("home", "background");
		const node = await serveNode(hostname().split(".")[0] ?? "", true);
		const { state, id } = await questNamed("Alpha");
		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
		});
		expect(result).toMatchObject({
			ok: true,
			details: { how: "host", host: "home-background" },
		});
		expect(received.map((r) => r.op)).toEqual(["list", "open"]);
		expect(said(result)).not.toContain("starts held as its cell");
		// Council 000144, B: never read as the start it stood in for.
		expect(said(result), "it says the held start failed").toContain(
			"held start failed",
		);
		expect(
			node.asked.map((ask) => Object.keys(Object(ask))[0]),
			"the node placed it, and was gone for its start",
		).toContain("Place");
		await node.close();
	});

	// Council 000017, C: a host that refuses the fallback too still says
	// the held start failed first.
	it("says the held start failed though the host spawnHost names refuses it too", async () => {
		setSpawnHost("background");
		await serveHost("home", "background");
		answer = async (request) => {
			if (request.op === "open")
				throw hostRefusal("invalid_request", "Invalid host control request");
			return identityFor(request);
		};
		const node = await serveNode(hostname().split(".")[0] ?? "", true);
		const { state, id } = await questNamed("Alpha");
		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
		});
		expect(result.ok, "the host refused it").toBe(false);
		expect(said(result), "it says the held start failed").toContain(
			"held start failed",
		);
		expect(said(result)).toContain("its pi host couldn't take it either");
		await node.close();
	});

	// A resume landing here is settled as before, never started held
	// beside its own log, so spawnHost still adopts it.
	it("sends a resume the node lands here to the host spawnHost names, not held", async () => {
		setSpawnHost("background");
		await serveHost("home", "background");
		const node = await serveNode(hostname().split(".")[0] ?? "");
		const resumed = randomUUID();
		const { state, id, log } = await questWithSession(resumed, 60 * 60 * 1000);
		answer = async () => ({
			...identityFor(received[0] as ControlRequest),
			sessionId: resumed,
		});
		try {
			const result = await handle(state, fakePi(), fakeCtx("spawner"), {
				action: "spawn",
				id,
			});
			expect(result).toMatchObject({
				ok: true,
				details: { how: "host", resumedSessionId: resumed },
			});
			expect(received.map((r) => r.op)).toEqual(["list", "adopt"]);
			expect(received[1]).toMatchObject({
				op: "adopt",
				sessionFile: log,
				quest: id,
			});
			expect(said(result)).not.toContain("starts held as its cell");
		} finally {
			await node.close();
		}
	});

	// Council 000083, A: a quest's own needs choose its machine without the
	// node placing it, and a resume landing here is still no held start.
	it("sends a resume its quest's needs land here to the host spawnHost names, not held", async () => {
		setSpawnHost("background");
		await serveHost("home", "background");
		const node = await serveNode(hostname().split(".")[0] ?? "");
		const resumed = randomUUID();
		const { state, id, log } = await questWithSession(resumed, 60 * 60 * 1000);
		const needed = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "need-add",
			id,
			ref: "reach=home",
		});
		expect(needed).toMatchObject({ ok: true });
		answer = async () => ({
			...identityFor(received[0] as ControlRequest),
			sessionId: resumed,
		});
		try {
			const result = await handle(state, fakePi(), fakeCtx("spawner"), {
				action: "spawn",
				id,
			});
			expect(result).toMatchObject({
				ok: true,
				details: { how: "host", resumedSessionId: resumed },
			});
			expect(received[1]).toMatchObject({ op: "adopt", sessionFile: log });
			expect(said(result)).not.toContain("starts held as its cell");
			// The machine it landed on was the one the quest's needs asked for,
			// not the plain spawn's of the case before (council 000096, B).
			expect(
				JSON.stringify(node.asked),
				"the quest's needs went to the node",
			).toMatch(/reach.{0,6}home/);
		} finally {
			await node.close();
		}
	});

	/** The `Start` frames a stand-in node was asked. */
	const starts = (node: { asked: unknown[] }) =>
		node.asked.filter(
			(ask) => typeof ask === "object" && ask !== null && "Start" in ask,
		);

	// mycelium #1157: a start says who asked for its cell. With no mesh
	// to say what the spawner signs with, that is its loaded quest's
	// address, never the address of the quest it spawns.
	it("tells the node the spawner's loaded quest asked, not the quest spawned", async () => {
		const node = await serveNode(hostname().split(".")[0] ?? "");
		const { state, id: loaded } = await questNamed("Alpha");
		const { id: spawned } = await questNamed("Beta");
		try {
			await handle(state, fakePi(), fakeCtx("spawner"), {
				action: "spawn",
				id: spawned,
			});
			expect(questAddress(spawned)).not.toBe(questAddress(loaded));
			expect(starts(node)).toMatchObject([
				{ Start: { made_by: { cell: questAddress(loaded) } } },
			]);
		} finally {
			await node.close();
		}
	});

	it("tells the node the spawning session asked where it has no quest loaded", async () => {
		const node = await serveNode(hostname().split(".")[0] ?? "");
		const { id } = await questNamed("Alpha");
		const fresh = createQuestState({ questsRoot: join(tmpRoot, "quests") });
		try {
			await handle(fresh, fakePi(), fakeCtx("spawner"), {
				action: "spawn",
				id,
			});
			expect(starts(node)).toMatchObject([
				{ Start: { made_by: { cell: "SPAWNER" } } },
			]);
		} finally {
			await node.close();
		}
	});

	// EBA482F1, 5109f216: the map draws a cell under the address its
	// session signs with, so a second lane says its own, as the mesh
	// keeps it, and not its quest's, which another session holds.
	it("tells the node the address the mesh says the spawner signs with", async () => {
		const node = await serveNode(hostname().split(".")[0] ?? "");
		const { state, id } = await questNamed("Alpha");
		const pi = fakePi();
		const asked: unknown[] = [];
		pi.events.on(SIGNING_ASK, (data) => {
			asked.push(data);
			if (isSigningAsk(data)) data.signs = "2NDLANE1";
		});
		try {
			await handle(state, pi, fakeCtx("spawner"), { action: "spawn", id });
			expect(asked).toMatchObject([{ session: "spawner" }]);
			expect(starts(node)).toMatchObject([
				{ Start: { made_by: { cell: "2NDLANE1" } } },
			]);
		} finally {
			await node.close();
		}
	});

	it("leaves a spawn to its terminal when spawnHost is off or unset", async () => {
		await serveHost("home", "background");
		const { state, id } = await questNamed("Alpha");
		for (const setting of [undefined, "off"]) {
			if (setting) setSpawnHost(setting);
			const result = await handle(state, fakePi(), fakeCtx("spawner"), {
				action: "spawn",
				id,
				dryRun: true,
			});
			expect(result, String(setting)).not.toMatchObject({
				details: { how: "host" },
			});
			expect(said(result)).not.toContain("spawnHost");
		}
		expect(received, "no host is asked anything").toEqual([]);
	});

	it("keeps a spawn that names a terminal, a layout or a command off the host", async () => {
		setSpawnHost("background");
		await serveHost("home", "background");
		const { state, id } = await questNamed("Alpha");
		for (const chosen of [
			{ action: "spawn", terminal: "kitty" },
			{ action: "spawn", layout: "tab" },
			{ action: "spawn-tab" },
			{ action: "spawn", command: "pi --model x" },
		]) {
			const result = await handle(state, fakePi(), fakeCtx("spawner"), {
				id,
				dryRun: true,
				...chosen,
			});
			expect(result, JSON.stringify(chosen)).not.toMatchObject({
				details: { how: "host" },
			});
		}
		expect(received).toEqual([]);
	});

	it("opens in a terminal, saying why, when no host of the kind is listening", async () => {
		setSpawnHost("attended");
		await serveHost("home", "background");
		const { state, id } = await questNamed("Alpha");
		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			dryRun: true,
		});
		expect(result).not.toMatchObject({ details: { how: "host" } });
		expect(said(result)).toContain(
			"quest-workflow.spawnHost is attended, but no home-attended host is listening",
		);
		expect(received).toEqual([]);
	});

	it("opens nothing else when the host the setting chose refuses", async () => {
		setSpawnHost("background");
		await serveHost("home", "background");
		answer = async (request) => {
			if (request.op === "list") return { sessions: [] };
			throw new Error("engine failed");
		};
		const { state, id } = await questNamed("Alpha");
		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
		});
		expect(result).toMatchObject({ ok: false });
		expect(said(result)).toContain("refused");
		expect(said(result)).toContain("Nothing else was opened");
		expect(received.map((r) => r.op)).toEqual(["list", "open"]);
	});

	it("says a spawnHost it can't read, and opens as if it were off", async () => {
		setSpawnHost("kitty");
		await serveHost("home", "background");
		const { state, id } = await questNamed("Alpha");
		const result = await handle(state, fakePi(), fakeCtx("spawner"), {
			action: "spawn",
			id,
			dryRun: true,
		});
		expect(result).not.toMatchObject({ details: { how: "host" } });
		expect(said(result)).toContain(
			"spawnHost must be off, attended or background",
		);
		expect(received).toEqual([]);
	});

	it("keeps a realm whose agent isn't pi on its terminals, asking no host", async () => {
		await serveHost("home", "background");
		const chosen = await hostBySetting({
			setting: "background",
			params: { action: "spawn" },
			placedHere: true,
			agent: async () => "pi-claude",
			env: { MYCELIUM_REALM: "home", XDG_RUNTIME_DIR: runtime },
		});
		expect(chosen.kind).toBeUndefined();
		expect(chosen.note).toContain("starts pi-claude");
		expect(received).toEqual([]);
	});

	it("keeps a quest its needs place on another machine on its terminals", async () => {
		await serveHost("home", "background");
		const chosen = await hostBySetting({
			setting: "background",
			params: { action: "spawn" },
			placedHere: false,
			agent: async () => "pi",
			env: { MYCELIUM_REALM: "home", XDG_RUNTIME_DIR: runtime },
		});
		expect(chosen.kind).toBeUndefined();
		expect(received).toEqual([]);
	});

	// Joel, 1 December: agents "need to be running in mycelium, not
	// stranded pi hosts on this local machine".
	it("leaves a spawn the node placed here to start held, asking no host", async () => {
		await serveHost("home", "background");
		const chosen = await hostBySetting({
			setting: "background",
			params: { action: "spawn" },
			placedHere: true,
			heldHere: true,
			agent: async () => "pi",
			env: { MYCELIUM_REALM: "home", XDG_RUNTIME_DIR: runtime },
		});
		expect(chosen.kind).toBeUndefined();
		expect(chosen.note).toContain("starts held as its cell");
		expect(received).toEqual([]);
	});

	it("refuses when the conversation names no realm", async () => {
		const result = await spawnInHost(
			{
				kind: "background",
				questId: "QEST-1",
				cwd: tmpRoot,
				chosenBy: "the folder the call named",
				env: { XDG_RUNTIME_DIR: runtime },
			},
			async () => {
				throw new Error("must not be called");
			},
		);
		expect(result).toMatchObject({ ok: false });
		if (result.ok) throw new Error("expected a refusal");
		expect(result.guidance).toContain("MYCELIUM_REALM or PI_HOME_REALM");
	});
});
