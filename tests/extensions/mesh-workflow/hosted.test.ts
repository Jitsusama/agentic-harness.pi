/** Two mesh runtimes in one host exchange messages and close independently. */

import {
	appendFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
	type MeshPaths,
	meshWorkflow,
} from "../../../extensions/mesh-workflow/index.ts";
import {
	parkHeavyCalls,
	takeHeavyCalls,
} from "../../../extensions/mesh-workflow/leases.ts";
import {
	type Local,
	registerTools,
} from "../../../extensions/mesh-workflow/tools.ts";
import { hostSocketPath } from "../../../host/service/address.ts";
import { listenControl } from "../../../host/service/server.ts";
import {
	type Host,
	hostRegistryPath,
	installHost,
	releaseSession,
	type SessionEnvironment,
	sessionEnv,
	withSession,
} from "../../../lib/core/session/index.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import { tickedOwnerNow } from "../../../lib/internal/process-ticks.ts";
import {
	isParked,
	PARKING,
	writeParked,
} from "../../../lib/internal/session/park.ts";
import { ROLLOVER_RECORD } from "../../../lib/internal/session/rollover.ts";
import { handIn } from "../../../lib/mesh/hand.ts";
import { KEPT_KEY } from "../../../lib/mesh/kept-holding.ts";
import { createBoard } from "../../../lib/mesh/lease.ts";
import { census } from "../../../lib/mesh/liveness.ts";
import { localPeer } from "../../../lib/mesh/peer.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { folderTransport } from "../../../lib/mesh/transport.ts";

vi.mock("../../../lib/mesh/present.ts", () => ({
	keepPresent() {},
	whenPresent: () => () => {},
}));

let root: string;
let paths: MeshPaths;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "hosted-mesh-"));
	paths = {
		mesh: join(root, "mesh"),
		sessions: join(root, "sessions"),
		quests: join(root, "quests"),
	};
});
const stops: (() => Promise<unknown>)[] = [];
let uninstall: (() => void) | undefined;
afterEach(async () => {
	for (const stop of stops.splice(0)) await stop();
	vi.unstubAllEnvs();
	for (const id of ["alpha-AAAAAAAA", "bravo-BBBBBBBB", "alpha-CCCCCCCC"]) {
		releaseSession(id);
	}
	// What an ended conversation kept is the test process's, as a host's.
	(globalThis as { [KEPT_KEY]?: Map<string, unknown> })[KEPT_KEY]?.clear();
	uninstall?.();
	rmSync(root, { recursive: true, force: true });
});

type Handler = (event: unknown, ctx: unknown) => unknown;
type Tool = {
	name: string;
	execute: (...args: unknown[]) => Promise<{ content: { text: string }[] }>;
};

async function peer(id: string, branch: readonly unknown[] = []) {
	const handlers = new Map<string, Handler>();
	const tools = new Map<string, Tool>();
	const messages: { content: string }[] = [];
	const bus = new Map<string, ((data: unknown) => void)[]>();
	const pi = {
		on: (name: string, handler: Handler) => handlers.set(name, handler),
		registerTool: (tool: Tool) => tools.set(tool.name, tool),
		registerEntryRenderer() {},
		appendEntry() {},
		sendMessage: (message: { content: string }) => messages.push(message),
		events: {
			on: (name: string, handler: (data: unknown) => void) =>
				bus.set(name, [...(bus.get(name) ?? []), handler]),
			emit: (name: string, data: unknown) => {
				for (const handler of bus.get(name) ?? []) handler(data);
			},
		},
	};
	const cwd = join(root, id);
	mkdirSync(cwd, { recursive: true });
	const ctx = {
		cwd,
		hasUI: false,
		isIdle: () => true,
		sessionManager: {
			getSessionId: () => id,
			getSessionFile: () => join(root, `${id}.jsonl`),
			getBranch: () => branch,
			// The branch it is given, its leaf unset as pi's walk reads a fresh one.
			getLeafId: () => null,
			getEntry: () => undefined,
			getSessionName: () => undefined,
			getCwd: () => cwd,
		},
	};
	const fire = (name: string, event: unknown = {}) =>
		withSession(id, () => handlers.get(name)?.(event, ctx));
	withSession(id, () =>
		meshWorkflow(
			paths,
			// No machine's owners file, and no runtime folder of a node, which
			// on a Mac would otherwise be the account's own: the test reads none.
			{
				PI_OWNERS_FILE: join(root, "no-owners.txt"),
				XDG_RUNTIME_DIR: join(root, "no-node"),
			},
			{ settleMs: 1, spreadMs: 0 },
		)(pi as unknown as ExtensionAPI),
	);
	await fire("session_start");
	stops.push(async () => fire("session_shutdown", { reason: "quit" }));
	return {
		messages,
		ctx,
		emit: (name: string, data: unknown) =>
			withSession(id, () => pi.events.emit(name, data)),
		close: (reason = "quit") => fire("session_shutdown", { reason }),
		call: (name: string, params: unknown) =>
			withSession(id, async () => {
				const result = await tools
					.get(name)
					?.execute(
						"call",
						params,
						undefined,
						undefined,
						ctx as unknown as ExtensionContext,
					);
				return result?.content.map((part) => part.text).join("\n") ?? "";
			}),
	};
}

async function inHost() {
	const owner = await tickedOwnerNow();
	if (!owner) throw new Error("test process has no owner");
	const open = new Set(["alpha-AAAAAAAA", "bravo-BBBBBBBB"]);
	const whys: string[] = [];
	const environments = new Map<string, Record<string, string>>();
	const env = (id: string): SessionEnvironment => {
		const values = environments.get(id) ?? {};
		environments.set(id, values);
		return {
			get: (key) => values[key],
			set: (key, value) => {
				values[key] = value;
			},
			delete: (key) => {
				delete values[key];
			},
			snapshot: () => ({ ...values }),
		};
	};
	const host: Host = {
		kind: "pi-durable",
		key: "test-host",
		owner,
		holds: (id) => (open.has(id) ? "idle" : undefined),
		env,
		hints: () => ({}),
		close: async (id, why) => {
			open.delete(id);
			whys.push(`${id}: ${why}`);
		},
		stamp() {},
	};
	uninstall = installHost(host);
	return { open, host, whys };
}

it("trades a question and answer, then forgets only the closed conversation", async () => {
	const { open } = await inHost();
	const a = await peer("alpha-AAAAAAAA");
	const b = await peer("bravo-BBBBBBBB");
	const presences = createPresences(join(paths.mesh, "presence"));
	expect((await census(presences.all())).present).toHaveLength(2);
	expect(presences.of("alpha-AAAAAAAA")?.cwd).toBe(a.ctx.cwd);
	expect(presences.of("bravo-BBBBBBBB")?.hosted).toMatchObject({
		host: "test-host",
		conversation: "bravo-BBBBBBBB",
	});
	expect(
		withSession("alpha-AAAAAAAA", () => sessionEnv().get("PI_MESH_SESSION")),
	).toBe("alpha-AAAAAAAA");
	expect(
		withSession("bravo-BBBBBBBB", () => sessionEnv().get("PI_MESH_SESSION")),
	).toBe("bravo-BBBBBBBB");
	expect(await a.call("mesh_groups", {})).toContain("BBBBBBBB");
	expect(await b.call("mesh_groups", {})).toContain("AAAAAAAA");
	expect(
		await a.call("mesh_send", {
			to: "BBBBBBBB",
			intent: "question",
			text: "Are you ready?",
		}),
	).toContain("Sent");
	await vi.waitFor(() =>
		expect(
			b.messages.some((one) => one.content.includes("Are you ready?")),
			"B hears A's question",
		).toBe(true),
	);
	const transport = folderTransport(join(paths.mesh, "messages"));
	const question = transport
		.ids()
		.map((id) => transport.read(id))
		.find((one) => one?.text === "Are you ready?");
	expect(
		question?.hosted,
		"a question sent from a hosted conversation carries the hosted stamp",
	).toBe(true);
	expect(
		await b.call("mesh_send", {
			to: "AAAAAAAA",
			intent: "fyi",
			text: "Ready now.",
			re: question?.id,
		}),
	).toContain("Sent");
	await vi.waitFor(() =>
		expect(
			a.messages.some((one) => one.content.includes("Ready now.")),
			"A hears B's answer",
		).toBe(true),
	);
	const before = presences.all();
	await b.close();
	open.delete("bravo-BBBBBBBB");
	expect(presences.of("bravo-BBBBBBBB")).toBeUndefined();
	expect((await census(before)).gone.map((one) => one.session)).toEqual([
		"bravo-BBBBBBBB",
	]);
	expect(
		(await census(presences.all())).present.map((one) => one.session),
	).toEqual(["alpha-AAAAAAAA"]);
	expect(
		await a.call("mesh_send", {
			to: "BBBBBBBB",
			intent: "question",
			text: "Still there?",
		}),
	).toContain("no session");
});

it("keeps a parked conversation's presence, so cadence counts it alive and a question to it wakes it", async () => {
	vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
	await inHost();
	const a = await peer("alpha-AAAAAAAA");
	const b = await peer("bravo-BBBBBBBB");
	const wake = join(root, "bravo.wake");
	// As the host parks it: the marker, then the bus's word, then its end.
	writeParked({
		session: "bravo-BBBBBBBB",
		sessionFile: join(root, "bravo-BBBBBBBB.jsonl"),
		cwd: b.ctx.cwd,
		addresses: ["BBBBBBBB"],
		parkedAt: new Date().toISOString(),
		pid: process.pid,
		wake,
	});
	b.emit(PARKING, { session: "bravo-BBBBBBBB", addresses: [], wake });
	const file = join(paths.mesh, "presence", "bravo-BBBBBBBB.json");
	expect(
		JSON.parse(readFileSync(file, "utf8")).state,
		"on disk as it parks, where a sender in another process reads it",
	).toBe("parked");
	await b.close();

	const presences = createPresences(join(paths.mesh, "presence"));
	const kept = presences.of("bravo-BBBBBBBB");
	// cadence starts a second pi on a watched session only when none of
	// these says it's there: its state, the host's pid holding it as this
	// conversation, or its marker.
	expect(kept?.state, "its presence stays, saying it parked").toBe("parked");
	expect(kept?.owner?.pid, "the host still owns it").toBe(process.pid);
	// Matched, not equal: the presence also names the words a window
	// views it by (hosted.view), which cadence doesn't read.
	expect(
		kept?.hosted,
		"the host still holds it as this conversation",
	).toMatchObject({
		host: "test-host",
		conversation: "bravo-BBBBBBBB",
	});
	expect(
		isParked("bravo-BBBBBBBB"),
		"its marker stays, which cadence reads too",
	).toBe(true);
	expect(
		await a.call("mesh_send", {
			to: "BBBBBBBB",
			intent: "question",
			text: "Awake?",
		}),
	).toContain("Sent");
	await vi.waitFor(() =>
		expect(existsSync(wake), "the question asks its host to wake it").toBe(
			true,
		),
	);
	expect(JSON.parse(readFileSync(wake, "utf8")).session).toBe("bravo-BBBBBBBB");
});

it("keeps its quest's address through a close and reopen in its host, over a peer that took it since", async () => {
	// A hosted conversation's presence goes as it ends, so a reopen or a
	// rollover found no time to keep (#2218's review, F21, F37). A host
	// turns down a restart in place, so a close and reopen is its restart.
	await inHost();
	mkdirSync(paths.sessions, { recursive: true });
	writeFileSync(
		join(paths.sessions, "alpha-AAAAAAAA.json"),
		JSON.stringify({ quest: "QEST-20261021-7M6JKG" }),
	);
	await peer("bravo-BBBBBBBB");
	const hello = (from: Awaited<ReturnType<typeof peer>>) =>
		from.call("mesh_send", { to: "BBBBBBBB", intent: "fyi", text: "hello" });
	const a = await peer("alpha-AAAAAAAA");
	expect(await hello(a)).toContain("Sent as 7M6JKG");
	const presences = createPresences(join(paths.mesh, "presence"));
	const heldFrom = presences.of("alpha-AAAAAAAA")?.signsSince;
	expect(heldFrom, "it says since when it holds it").toBeDefined();

	await a.close();
	expect(
		presences.of("alpha-AAAAAAAA"),
		"its presence goes as it ends",
	).toBeUndefined();
	// Taken meanwhile by a peer whose lower id would keep it without time.
	const takenAt = new Date(Date.parse(heldFrom ?? "") + 60_000).toISOString();
	presences.publish({
		session: "0000-taker",
		addresses: ["7M6JKG"],
		signsSince: takenAt,
		groups: [],
		worksOn: "",
		owns: [],
		busy: false,
		at: takenAt,
	});

	const again = await peer("alpha-AAAAAAAA");
	expect(await hello(again)).toContain("Sent as 7M6JKG");
	expect(
		presences.of("alpha-AAAAAAAA")?.signsSince,
		"and says the time it held it from, not its reopen's",
	).toBe(heldFrom);
});

it("keeps its quest's address through a rollover in its host, over a peer that took it since", async () => {
	const { open } = await inHost();
	open.add("alpha-CCCCCCCC");
	mkdirSync(paths.sessions, { recursive: true });
	for (const id of ["alpha-AAAAAAAA", "alpha-CCCCCCCC"]) {
		writeFileSync(
			join(paths.sessions, `${id}.json`),
			JSON.stringify({ quest: "QEST-20261021-7M6JKG" }),
		);
	}
	await peer("bravo-BBBBBBBB");
	const hello = (from: Awaited<ReturnType<typeof peer>>) =>
		from.call("mesh_send", { to: "BBBBBBBB", intent: "fyi", text: "hello" });
	const a = await peer("alpha-AAAAAAAA");
	expect(await hello(a)).toContain("Sent as 7M6JKG");
	const presences = createPresences(join(paths.mesh, "presence"));
	const heldFrom = presences.of("alpha-AAAAAAAA")?.signsSince;
	expect(heldFrom, "it says since when it holds it").toBeDefined();

	// pi ends the log it rolls over from before it starts the new one.
	await a.close("new");
	const takenAt = new Date(Date.parse(heldFrom ?? "") + 60_000).toISOString();
	presences.publish({
		session: "0000-taker",
		addresses: ["7M6JKG"],
		signsSince: takenAt,
		groups: [],
		worksOn: "",
		owns: [],
		busy: false,
		at: takenAt,
	});

	const rolled = await peer("alpha-CCCCCCCC", [
		{
			type: "custom",
			customType: ROLLOVER_RECORD,
			data: {
				parentSession: "alpha-AAAAAAAA",
				parentLeaf: "leaf",
				carried: { mesh: { session: "alpha-AAAAAAAA" } },
			},
		},
	]);
	expect(await hello(rolled)).toContain("Sent as 7M6JKG");
	expect(
		presences.of("alpha-CCCCCCCC")?.signsSince,
		"and says the time the session it left held it from",
	).toBe(heldFrom);
});

it("releases a closing conversation's leases on disk before it goes", async () => {
	const { open } = await inHost();
	const a = await peer("alpha-AAAAAAAA");
	const b = await peer("bravo-BBBBBBBB");
	const leases = join(paths.mesh, "leases", "bravo-BBBBBBBB.json");
	await a.call("mesh_send", {
		to: "BBBBBBBB",
		intent: "question",
		text: "Are you ready?",
	});
	await vi.waitFor(() =>
		expect(existsSync(leases), "B answers for the question it heard").toBe(
			true,
		),
	);

	await b.close();
	open.delete("bravo-BBBBBBBB");

	expect(existsSync(leases), "released on the host's thread").toBe(false);
});

it("keeps reload presence and heavy-call carry separate for two conversations", async () => {
	await inHost();
	const a = await peer("alpha-AAAAAAAA");
	const b = await peer("bravo-BBBBBBBB");
	await a.close("reload");
	const presences = createPresences(join(paths.mesh, "presence"));
	expect(presences.of("alpha-AAAAAAAA")).toBeDefined();
	expect(presences.of("bravo-BBBBBBBB")).toBeDefined();
	withSession("alpha-AAAAAAAA", () => parkHeavyCalls([["call-a", "build"]]));
	withSession("bravo-BBBBBBBB", () => parkHeavyCalls([["call-b", "test"]]));
	expect(withSession("alpha-AAAAAAAA", takeHeavyCalls)).toEqual([
		["call-a", "build"],
	]);
	expect(withSession("alpha-AAAAAAAA", takeHeavyCalls)).toEqual([]);
	expect(withSession("bravo-BBBBBBBB", takeHeavyCalls)).toEqual([
		["call-b", "test"],
	]);
	await b.close();
});

it("reads each hosted hand's environment and uses its conversation as fallback identity", async () => {
	await inHost();
	for (const id of ["alpha-AAAAAAAA", "bravo-BBBBBBBB"]) {
		withSession(id, () => {
			sessionEnv().set("SUBAGENT_SUPERVISOR", "1");
			sessionEnv().set("PI_MESH_SESSION", "parent");
			expect(handIn()?.session).toBe(`parent.hand.${id}`);
		});
	}
});

/**
 * alpha as the orchestrator of ORCHST, in `cwd`, with the mesh tools
 * registered over `presences` and `more` of its own; and its `mesh_end`,
 * answering what it said.
 */
function orchestrator(
	cwd: string,
	presences: ReturnType<typeof createPresences>,
	more: Partial<Local> = {},
): {
	self: ReturnType<typeof localPeer>;
	end: (peer: string, signal?: AbortSignal) => Promise<string | undefined>;
	groups: () => Promise<string | undefined>;
} {
	const self = localPeer({
		session: "alpha-AAAAAAAA",
		cwd,
		records: paths,
		presences,
	});
	const tools = new Map<string, Tool>();
	registerTools(
		{
			registerTool: (tool: Tool) => tools.set(tool.name, tool),
		} as unknown as ExtensionAPI,
		() => ({
			peer: { ...self, orchestrates: "ORCHST" },
			presences,
			transport: folderTransport(join(paths.mesh, "messages")),
			board: createBoard(join(paths.mesh, "leases")),
			sent() {},
			// No log here unless a test gives one, so no end waits on a line.
			ownWords: { logOf: () => undefined },
			...more,
		}),
	);
	const end = async (peer: string, signal?: AbortSignal) =>
		(await tools.get("mesh_end")?.execute("end", { peer }, signal))?.content[0]
			?.text;
	const groups = async () =>
		(await tools.get("mesh_groups")?.execute("groups", {}))?.content[0]?.text;
	return { self, end, groups };
}

it("ends only the addressed conversation and refuses a foreign host without signalling it", async () => {
	const { open, host, whys } = await inHost();
	const a = await peer("alpha-AAAAAAAA");
	await peer("bravo-BBBBBBBB");
	const presences = createPresences(join(paths.mesh, "presence"));
	const bravo = presences.of("bravo-BBBBBBBB");
	if (!bravo) throw new Error("bravo did not publish");
	presences.publish({ ...bravo, owner: host.owner, orchestratedBy: "ORCHST" });
	const { self, end } = orchestrator(a.ctx.cwd, presences);
	presences.publish({
		...bravo,
		orchestratedBy: "ORCHST",
		hosted: { host: "foreign", conversation: bravo.session },
		owner: host.owner,
	});
	expect(await end("BBBBBBBB")).toContain("host control socket");
	expect(open.size).toBe(2);
	presences.publish({ ...bravo, orchestratedBy: "ORCHST", owner: host.owner });
	expect(await end("BBBBBBBB")).toContain("close only that conversation");
	expect([...open]).toEqual(["alpha-AAAAAAAA"]);
	expect(whys, "the host's close says who ended it").toEqual([
		"bravo-BBBBBBBB: closed, asked by mesh_end from AAAAAAAA",
	]);
	self.dispose();
});

it("asks a session for its necromass line before it ends it, waiting a bounded time", async () => {
	const { host } = await inHost();
	const a = await peer("alpha-AAAAAAAA");
	const b = await peer("bravo-BBBBBBBB");
	const presences = createPresences(join(paths.mesh, "presence"));
	const bravo = presences.of("bravo-BBBBBBBB");
	if (!bravo) throw new Error("bravo did not publish");
	// Closed as a reload closes it, so its presence stays as published here
	// rather than as its own peer would publish it on hearing the ask.
	await b.close("reload");
	presences.publish({ ...bravo, owner: host.owner, orchestratedBy: "ORCHST" });
	const log = join(root, "bravo.jsonl");
	writeFileSync(
		log,
		`${JSON.stringify({ type: "message", message: { role: "assistant", content: [{ type: "text", text: "working" }] } })}\n`,
	);
	const ownLine = `${JSON.stringify({
		type: "message",
		message: {
			role: "assistant",
			content: [
				{ type: "text", text: 'necromass: {"learnt": ["a"], "undone": []}' },
			],
		},
	})}\n`;
	const pivots: string[] = [];
	const ended: string[] = [];
	let answers = true;
	const { self, end } = orchestrator(a.ctx.cwd, presences, {
		wakeParked: () => false,
		sent: (message) => {
			pivots.push(
				`${message.intent} to ${message.to.join(",")}: ${message.text}`,
			);
			// It answers a moment later, as a session taking its turn does.
			if (answers) setTimeout(() => appendFileSync(log, ownLine), 20);
		},
		ownWords: {
			logOf: (session) => (session === "bravo-BBBBBBBB" ? log : undefined),
			waitMs: 60_000,
			lookMs: 5,
		},
		endProcess: async (_owner, by) => {
			ended.push(by);
			return "ended";
		},
	});
	expect(await end("BBBBBBBB")).toContain("It wrote its necromass line first.");
	expect(pivots).toHaveLength(1);
	expect(pivots[0]).toMatch(/^pivot to .*BBBBBBBB.*necromass: \{/s);
	expect(ended, "it is ended once the line is written").toEqual([
		"mesh_end from AAAAAAAA",
	]);

	// Ending it took it out of the orchestration; it is back for the next.
	presences.publish({ ...bravo, owner: host.owner, orchestratedBy: "ORCHST" });
	expect(
		await end("BBBBBBBB"),
		"a log holding its line is asked nothing more",
	).toContain("Its log already held its necromass line.");
	expect(pivots).toHaveLength(1);
	self.dispose();

	writeFileSync(log, "");
	answers = false;
	const quiet = orchestrator(a.ctx.cwd, presences, {
		wakeParked: () => false,
		sent: (message) => pivots.push(message.intent),
		ownWords: { logOf: () => log, waitMs: 30, lookMs: 5 },
		endProcess: async (_owner, by) => {
			ended.push(by);
			return "ended";
		},
	});
	expect(await quiet.end("BBBBBBBB")).toContain(
		"wrote none in time, so it ended without one",
	);
	expect(ended, "the end goes ahead without it").toHaveLength(3);
	quiet.self.dispose();
});

it("ends nothing when its call is stopped or its right to end lapses during the wait, and ends anyway when the ask can't be sent", async () => {
	const { host } = await inHost();
	const a = await peer("alpha-AAAAAAAA");
	const b = await peer("bravo-BBBBBBBB");
	const presences = createPresences(join(paths.mesh, "presence"));
	const bravo = presences.of("bravo-BBBBBBBB");
	if (!bravo) throw new Error("bravo did not publish");
	// Closed as a reload closes it, so its presence stays as published here
	// rather than as its own peer would publish it on hearing the ask.
	await b.close("reload");
	const orchestrated = () =>
		presences.publish({
			...bravo,
			owner: host.owner,
			orchestratedBy: "ORCHST",
		});
	orchestrated();
	const log = join(root, "bravo-quiet.jsonl");
	writeFileSync(log, "");
	const ended: string[] = [];
	const endProcess: Local["endProcess"] = async (_owner, by) => {
		ended.push(by);
		return "ended";
	};
	const ownWords = { logOf: () => log, waitMs: 60_000, lookMs: 5 };

	const told: string[] = [];
	const stop = new AbortController();
	const stopped = orchestrator(a.ctx.cwd, presences, {
		wakeParked: () => false,
		sent: (message) => {
			told.push(message.text);
			setTimeout(() => stop.abort(), 10);
		},
		ownWords,
		endProcess,
	});
	expect(await stopped.end("BBBBBBBB", stop.signal)).toContain(
		"the call was stopped while it waited",
	);
	expect(ended, "a stopped call ends nothing").toEqual([]);
	expect(told, "the session asked is told to carry on").toHaveLength(2);
	expect(told[1]).toMatch(/^Disregard the ask to end: .*carry on/);
	stopped.self.dispose();

	told.length = 0;
	const lapsing = orchestrator(a.ctx.cwd, presences, {
		wakeParked: () => false,
		// Taken out of the orchestration while it is asked.
		sent: (message) => {
			told.push(message.text);
			presences.publish({ ...bravo, owner: host.owner });
		},
		ownWords: { ...ownWords, waitMs: 30 },
		endProcess,
	});
	expect(await lapsing.end("BBBBBBBB")).toContain(
		"as it stood once its necromass line was waited for",
	);
	expect(ended, "a right lapsed ends nothing").toEqual([]);
	expect(told[1], "and it is told to carry on").toMatch(/^Disregard/);
	lapsing.self.dispose();

	orchestrated();
	const unsent = orchestrator(a.ctx.cwd, presences, {
		wakeParked: () => false,
		sent: () => {
			throw new Error("the mesh is full");
		},
		ownWords,
		endProcess,
	});
	expect(await unsent.end("BBBBBBBB")).toContain(
		"Its necromass ask couldn't be sent, so it ended without one.",
	);
	expect(ended, "the end goes ahead").toHaveLength(1);
	unsent.self.dispose();
});

it("wakes a parked session it is asked to end, signalling nothing", async () => {
	const { open, host } = await inHost();
	const a = await peer("alpha-AAAAAAAA");
	await peer("bravo-BBBBBBBB");
	const presences = createPresences(join(paths.mesh, "presence"));
	const bravo = presences.of("bravo-BBBBBBBB");
	if (!bravo) throw new Error("bravo did not publish");
	presences.publish({ ...bravo, owner: host.owner, orchestratedBy: "ORCHST" });
	const woken: string[] = [];
	const signalled: string[] = [];
	const { self, end } = orchestrator(a.ctx.cwd, presences, {
		wakeParked: (session, why) => {
			woken.push(`${session}: ${why}`);
			return true;
		},
		endProcess: async (_owner, by) => {
			signalled.push(by);
			return "gone";
		},
	});
	const said = await end("BBBBBBBB");
	expect(said).toContain("was parked, so nothing was signalled");
	expect(woken, "its holder is asked to wake it, saying who asked").toEqual([
		"bravo-BBBBBBBB: mesh-end-AAAAAAAA",
	]);
	expect(signalled, "no process is signalled").toEqual([]);
	expect(open.size, "no conversation is closed").toBe(2);
	self.dispose();
});

it("says a conversation its restarting host is bringing back is resuming, not ended", async () => {
	const { host } = await inHost();
	const a = await peer("alpha-AAAAAAAA");
	await peer("bravo-BBBBBBBB");
	const presences = createPresences(join(paths.mesh, "presence"));
	const bravo = presences.of("bravo-BBBBBBBB");
	if (!bravo) throw new Error("bravo did not publish");
	presences.publish({
		...bravo,
		orchestratedBy: "ORCHST",
		owner: host.owner,
		hosted: { host: "work-background", conversation: bravo.session },
	});
	const asked: string[] = [];
	let bringing = true;
	const { self, end, groups } = orchestrator(a.ctx.cwd, presences, {
		wakeParked: () => false,
		endProcess: async () => "gone",
		// With when the process that last ran it started, which each asks with.
		heldAsk: async (conversation, key, ranFrom) => {
			asked.push(`${key}/${conversation}@${ranFrom}`);
			return bringing;
		},
	});
	expect(await end("BBBBBBBB")).toContain(
		"is resuming as its host starts again, so nothing was signalled",
	);
	expect(asked).toEqual([
		`work-background/bravo-BBBBBBBB@${host.owner.startedAt}`,
	]);
	// Its process gone, as mesh_groups reads it while the host restarts.
	presences.publish({
		...bravo,
		orchestratedBy: "ORCHST",
		owner: { pid: process.pid, startedAt: 1 },
		hosted: { host: "work-background", conversation: bravo.session },
	});
	expect(
		await groups(),
		"mesh_groups asks as mesh_end does, so the two agree",
	).toContain("BBBBBBBB, resuming as its host starts again");
	expect(asked).toEqual([
		`work-background/bravo-BBBBBBBB@${host.owner.startedAt}`,
		"work-background/bravo-BBBBBBBB@1",
	]);
	bringing = false;
	expect(await end("BBBBBBBB")).toContain("had already ended");
	self.dispose();
});

it("ends a conversation another host holds through that host's socket, never a signal", async () => {
	const { host } = await inHost();
	const a = await peer("alpha-AAAAAAAA");
	const presences = createPresences(join(paths.mesh, "presence"));
	const runtime = join(root, "run");
	vi.stubEnv("XDG_RUNTIME_DIR", runtime);
	vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
	const far = "c0000000-0000-4000-8000-000000000003";
	const near = "d0000000-0000-4000-8000-000000000004";
	const open = new Set([far, near]);
	const askers: (string | undefined)[] = [];
	const identity = { key: "work-attended", owner: host.owner };
	const publishList = () => {
		const path = hostRegistryPath(host.owner, stateDir("hosts"));
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(
			path,
			JSON.stringify({
				...identity,
				sessions: [...open].map((id) => ({
					id,
					state: "idle",
					since: new Date().toISOString(),
				})),
			}),
		);
	};
	publishList();
	const kill = vi.spyOn(process, "kill");
	const listener = await listenControl({
		path: hostSocketPath("work", "attended", runtime),
		backend: {
			identity,
			execute: async (request) => {
				if (request.op !== "close") throw new Error(request.op);
				askers.push(request.by);
				open.delete(request.sessionId);
				publishList();
				return { sessionId: request.sessionId };
			},
		},
		report() {},
	});
	let listening = true;
	const stopListening = async () => {
		if (listening) await listener.close();
		listening = false;
	};
	stops.push(stopListening);
	const { self, end } = orchestrator(a.ctx.cwd, presences);
	const alpha = presences.of("alpha-AAAAAAAA");
	if (!alpha) throw new Error("alpha did not publish");
	for (const [session, address] of [
		[far, "far-FFFFFFFF"],
		[near, "near-EEEEEEEE"],
	] as const)
		presences.publish({
			...alpha,
			session: address,
			addresses: [address.slice(-8)],
			orchestratedBy: "ORCHST",
			owner: host.owner,
			hosted: { host: "work-attended", conversation: session },
		});
	expect(await end("FFFFFFFF")).toContain("close only that conversation");
	expect([...open]).toEqual([near]);
	expect(askers, "the far host hears who ended it").toEqual([
		"mesh_end from AAAAAAAA",
	]);
	expect(await end("FFFFFFFF")).toContain("already ended");
	await stopListening();
	expect(await end("EEEEEEEE")).toContain("did not confirm");
	expect([...open]).toEqual([near]);
	// Signal 0 sends nothing: it only asks whether a pid is alive, as the
	// liveness check does on a Mac, where no /proc lists its start.
	expect(kill.mock.calls.filter(([, signal]) => signal !== 0)).toEqual([]);
	kill.mockRestore();
	vi.unstubAllEnvs();
	self.dispose();
});
