import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import { withFence } from "../../../../extensions/quest-workflow/verbs/session.ts";
import { rosterDir, rosterPath } from "../../../../lib/core/session/roster.ts";
import { stateDir } from "../../../../lib/internal/paths.ts";
import { tickedOwnerNow } from "../../../../lib/internal/process-ticks.ts";
import {
	parkFolder,
	writeParked,
} from "../../../../lib/internal/session/park.ts";
import {
	clearTerminalDrivers,
	registerTerminalDriver,
	type TerminalDriver,
} from "../../../../lib/terminal/index.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { createEnvGuard } from "../_helpers.ts";

let tmpRoot: string;
let savedHome: string | undefined;
// `cwd` mirrors the request, where it is optional: a driver may be
// asked to spawn without one and inherit the caller's directory.
let spawned:
	| { command: string | undefined; cwd: string | undefined }
	| undefined;

function fakeCtx(cwd: string, sessionId: string) {
	return {
		cwd,
		sessionManager: { getSessionId: () => sessionId, isPersisted: () => true },
	} as unknown as Parameters<typeof handle>[2];
}
function buildState() {
	return createQuestState({ questsRoot: join(tmpRoot, "quests") });
}

// Write a session log so deriveLiveness finds an activity timestamp.
function writeLog(id: string, ageMs: number) {
	const dir = join(tmpRoot, ".pi", "agent", "sessions", "store-sub");
	mkdirSync(dir, { recursive: true });
	const ts = new Date(Date.now() - ageMs).toISOString();
	writeFileSync(
		join(dir, `2026-06-04T10-00-00-000Z_${id}.jsonl`),
		JSON.stringify({ timestamp: ts }),
	);
}

const envGuard = createEnvGuard();
beforeEach(() => {
	envGuard.enter();
	tmpRoot = mkdtempSync(join(tmpdir(), "spawn-resume-"));
	savedHome = process.env.HOME;
	process.env.HOME = tmpRoot;
	spawned = undefined;
	clearTerminalDrivers();
	const fake: TerminalDriver = {
		id: "fake",
		available: () => true,
		async spawn(req) {
			spawned = { command: req.command, cwd: req.cwd };
		},
	};
	registerTerminalDriver(fake);
});
afterEach(() => {
	clearTerminalDrivers();
	if (savedHome !== undefined) process.env.HOME = savedHome;
	else delete process.env.HOME;
	rmSync(tmpRoot, { recursive: true, force: true });
	rmSync(rosterDir(), { recursive: true, force: true });
	envGuard.leave();
});

/** Keep a session on a host's roster, as that host does. */
function keepOnRoster(key: string, sessionId: string): void {
	mkdirSync(rosterDir(), { recursive: true });
	writeFileSync(
		rosterPath(key),
		JSON.stringify({
			v: 1,
			key,
			sessions: [
				{
					sessionId,
					file: join(tmpRoot, `${sessionId}.jsonl`),
					cwd: tmpRoot,
					attended: false,
					since: new Date().toISOString(),
				},
			],
		}),
	);
}

async function questWithIdleSession() {
	const state = buildState();
	const created = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
		action: "create",
		title: "Alpha",
	});
	if (!created.ok) throw new Error(created.guidance);
	const id = state.questId as string;
	// Attach an idle session (active status, log written an hour ago).
	await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
		action: "session-attach",
		sessionId: "idle-1",
	});
	writeLog("idle-1", 60 * 60 * 1000);
	return { state, id };
}

/**
 * A session of the quest whose process crashed, rested parked on the
 * roster of a host that still runs: this very process stands for it.
 */
async function parkedUnderRunningHost(
	state: ReturnType<typeof buildState>,
	ctx: ReturnType<typeof fakeCtx>,
): Promise<{ crashed: string; hosts: string; wake: string }> {
	const crashed = "01a1be5c-fff0-70a1-9301-f505d5634bf6";
	await handle(state, fakePi(), ctx, {
		action: "session-attach",
		sessionId: crashed,
	});
	writeLog(crashed, 60 * 60 * 1000);
	keepOnRoster("work-background", crashed);
	const owner = await tickedOwnerNow();
	if (!owner) throw new Error("this process's start can't be told");
	const hosts = stateDir("hosts");
	mkdirSync(hosts, { recursive: true });
	writeFileSync(
		join(hosts, `${owner.pid}-${owner.startTicks}.json`),
		JSON.stringify({ key: "work-background", owner, sessions: [] }),
	);
	const wake = join(tmpRoot, "wake");
	writeParked({
		session: crashed,
		sessionFile: join(tmpRoot, `${crashed}.jsonl`),
		cwd: tmpRoot,
		addresses: ["1DZYLJ"],
		parkedAt: new Date().toISOString(),
		pid: owner.pid,
		wake,
	});
	return { crashed, hosts, wake };
}

describe("spawn resume", () => {
	it("resumes the idle session and announces its staleness", async () => {
		const { state, id } = await questWithIdleSession();
		// A different current session id, so the idle one is resumable.
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn-tab",
			id,
		});
		expect(result).toMatchObject({ ok: true });
		expect(spawned?.command).toBe("pi --session idle-1");
		if (!result.ok) throw new Error("expected ok");
		expect(result.message).toContain("Resuming idle session idle-1");
		expect(result.message).toContain("ago");
	});

	it("says its sandbox was handed to nothing for a session its holder starts again", () => {
		const woken = {
			ok: true,
			message: "Woken.",
			details: { how: "woken" },
		} as const;

		const said = withFence(woken, { kind: "none", from: "default" }, "fence");

		expect(said.ok && said.message).toBe(
			"Woken. Its holder starts it again as it was started, so this session's fence sandbox was handed to nothing.",
		);
	});

	it.each(["hosted", "running"])(
		"says its sandbox was handed to nothing for a session only reached (%s)",
		(how) => {
			const reached = {
				ok: true,
				message: "Reached.",
				details: { how },
			} as const;

			const said = withFence(
				reached,
				{ kind: "none", from: "default" },
				"fence",
			);

			expect(said.ok && said.message).toBe(
				"Reached. Nothing was started, so this session's fence sandbox was handed to nothing: the session runs as it was started.",
			);
		},
	);

	it("says nothing of a sandbox handed for a spawner in none", () => {
		const reached = {
			ok: true,
			message: "Reached.",
			details: { how: "running" },
		} as const;

		const said = withFence(
			reached,
			{ kind: "none", from: "default" },
			undefined,
		);

		expect(said.ok && said.message).toBe(
			"Reached. It runs unfenced, declared by nobody.",
		);
	});

	it("says the sandbox it handed a session a host started or adopted", () => {
		const started = {
			ok: true,
			message: "Adopted.",
			details: { how: "host" },
		} as const;

		const said = withFence(started, { kind: "none", from: "default" }, "fence");

		expect(said.ok && said.message).toContain(
			"Adopted. It is handed the fence sandbox",
		);
	});

	it("says nothing of a sandbox for a session a host keeps, found before anything is handed", async () => {
		const state = buildState();
		const ctx = fakeCtx(tmpRoot, "spawner");
		await handle(state, fakePi(), ctx, { action: "create", title: "Alpha" });
		const kept = "01a1be5c-fff0-70a1-9301-f505d5634bf7";
		await handle(state, fakePi(), ctx, {
			action: "session-attach",
			sessionId: kept,
		});
		writeLog(kept, 60 * 60 * 1000);
		keepOnRoster("work-background", kept);
		process.env.PI_SANDBOX = "fence";

		const result = await handle(state, fakePi(), ctx, {
			action: "spawn-tab",
			id: state.questId as string,
		});

		expect(result).toMatchObject({ ok: true, details: { how: "hosted" } });
		if (!result.ok) throw new Error("expected ok");
		expect(result.message, "nothing was started to hand it to").not.toContain(
			"handed",
		);
	});

	it("opens nothing for a session a host keeps and says how to reach it", async () => {
		const state = buildState();
		const ctx = fakeCtx(tmpRoot, "spawner");
		await handle(state, fakePi(), ctx, { action: "create", title: "Alpha" });
		const kept = "01a1be5c-fff0-70a1-9301-f505d5634bf6";
		await handle(state, fakePi(), ctx, {
			action: "session-attach",
			sessionId: kept,
		});
		// Its log stands still for an hour, and its record names a plain pi
		// long gone: only the roster says it is the host's.
		writeLog(kept, 60 * 60 * 1000);
		keepOnRoster("work-background", kept);

		const result = await handle(state, fakePi(), ctx, {
			action: "spawn-tab",
			id: state.questId as string,
		});

		expect(spawned, "a second pi on the host's log").toBeUndefined();
		expect(result).toMatchObject({
			ok: true,
			details: { how: "hosted", host: "work-background", sessionId: kept },
		});
		if (!result.ok) throw new Error("expected ok");
		expect(result.message).toContain(
			`mycelium --realm work attach --host work-background --session ${kept}`,
		);
	});

	it("wakes a session its running host rested parked after its process ended, answering as for one open there", async () => {
		// 1DZYLJ on 28 November: its child crashed, its host rested it
		// parked, and a spawn refused it for four hours.
		const state = buildState();
		const ctx = fakeCtx(tmpRoot, "spawner");
		await handle(state, fakePi(), ctx, { action: "create", title: "Alpha" });
		const { crashed, hosts, wake } = await parkedUnderRunningHost(state, ctx);

		try {
			const result = await handle(state, fakePi(), ctx, {
				action: "spawn-tab",
				id: state.questId as string,
			});

			expect(spawned, "a second pi on the host's log").toBeUndefined();
			expect(result).toMatchObject({
				ok: true,
				details: {
					how: "hosted",
					host: "work-background",
					sessionId: crashed,
					open: true,
					woken: true,
				},
			});
			expect(existsSync(wake), "its wake file written").toBe(true);
			expect(JSON.parse(readFileSync(wake, "utf8"))).toMatchObject({
				session: crashed,
				messageId: "quest-spawn",
			});
		} finally {
			rmSync(hosts, { recursive: true, force: true });
			rmSync(parkFolder(), { recursive: true, force: true });
		}
	});

	it("only says it would wake a session its host rested parked when the spawn is a dry run", async () => {
		const state = buildState();
		const ctx = fakeCtx(tmpRoot, "spawner");
		await handle(state, fakePi(), ctx, { action: "create", title: "Alpha" });
		const { crashed, hosts, wake } = await parkedUnderRunningHost(state, ctx);

		try {
			const result = await handle(state, fakePi(), ctx, {
				action: "spawn-tab",
				id: state.questId as string,
				dryRun: true,
			});

			expect(spawned, "a second pi on the host's log").toBeUndefined();
			expect(existsSync(wake), "its wake file written").toBe(false);
			expect(result).toMatchObject({
				ok: true,
				details: {
					how: "hosted",
					host: "work-background",
					sessionId: crashed,
					open: false,
					wouldWake: true,
				},
			});
			if (!result.ok) throw new Error("expected ok");
			expect(result.details).not.toHaveProperty("woken");
			expect(result.message).toContain(`Would wake session ${crashed}`);
		} finally {
			rmSync(hosts, { recursive: true, force: true });
			rmSync(parkFolder(), { recursive: true, force: true });
		}
	});

	it("suppresses the resume note when an explicit command is given", async () => {
		const { state, id } = await questWithIdleSession();
		const result = await handle(state, fakePi(), fakeCtx(tmpRoot, "spawner"), {
			action: "spawn-tab",
			id,
			command: "pi --model x",
		});
		expect(result).toMatchObject({ ok: true });
		expect(spawned?.command).toBe("pi --model x");
		if (!result.ok) throw new Error("expected ok");
		expect(result.message).not.toContain("Resuming");
	});
});
