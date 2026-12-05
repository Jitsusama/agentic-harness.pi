/** An orchestrator in one host ends the conversations of its quest, and only those. */

import { appendFileSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { expect, it, vi } from "vitest";
import {
	type Local,
	registerTools,
} from "../../../extensions/mesh-workflow/tools.ts";
import { hostSocketPath } from "../../../host/service/address.ts";
import { listenControl } from "../../../host/service/server.ts";
import { hostRegistryPath } from "../../../lib/core/session/index.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import { createBoard } from "../../../lib/mesh/lease.ts";
import { localPeer, type Surroundings } from "../../../lib/mesh/peer.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { folderTransport } from "../../../lib/mesh/transport.ts";
import { hosted, inHost, peer, stops, type Tool } from "./support/hosted.ts";

vi.mock("../../../lib/mesh/present.ts", () => ({
	keepPresent() {},
	whenPresent: () => () => {},
}));

/**
 * alpha as the orchestrator of `orchestrates` (none where undefined), in
 * `cwd`, with the mesh tools registered over `presences` and `more` of
 * its own, held as `held` says (a pi of its own unless it names a host);
 * its `mesh_end`, answering what it said; and its turn's end.
 */
function orchestrator(
	cwd: string,
	presences: ReturnType<typeof createPresences>,
	more: Partial<Local> = {},
	orchestrates: string | undefined = "ORCHST",
	held: Pick<Surroundings, "owner" | "hosted"> = {},
): {
	self: ReturnType<typeof localPeer>;
	end: (peer: string, signal?: AbortSignal) => Promise<string | undefined>;
	groups: () => Promise<string | undefined>;
	turnEnds: () => void;
} {
	const self = localPeer({
		session: "alpha-AAAAAAAA",
		cwd,
		records: hosted.paths,
		presences,
		...held,
	});
	const tools = new Map<string, Tool>();
	const turnEnded: (() => unknown)[] = [];
	registerTools(
		{
			registerTool: (tool: Tool) => tools.set(tool.name, tool),
			on: (name: string, handler: () => unknown) => {
				if (name === "agent_end") turnEnded.push(handler);
			},
			events: { on: () => () => {}, emit: () => {} },
		} as unknown as ExtensionAPI,
		() => ({
			peer: { ...self, orchestrates },
			presences,
			transport: folderTransport(join(hosted.paths.mesh, "messages")),
			board: createBoard(join(hosted.paths.mesh, "leases")),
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
	const turnEnds = () => {
		for (const handler of turnEnded) handler();
	};
	return { self, end, groups, turnEnds };
}

it("lets a hosted session end its own conversation once its turn ends, orchestrator or not", async () => {
	const { open, host, whys } = await inHost();
	const a = await peer("alpha-AAAAAAAA");
	await peer("bravo-BBBBBBBB");
	const presences = createPresences(join(hosted.paths.mesh, "presence"));
	// Its own peer says it is hosted, since each tool call publishes anew.
	const { self, end, turnEnds } = orchestrator(
		a.ctx.cwd,
		presences,
		{},
		undefined,
		{
			owner: host.owner,
			hosted: { host: host.key, conversation: "alpha-AAAAAAAA" },
		},
	);

	expect(await end("AAAAAAAA")).toContain(
		"closes in its host once this turn ends",
	);
	expect(open.size, "nothing closes inside the turn that asked").toBe(2);
	turnEnds();
	await vi.waitFor(() => expect([...open]).toEqual(["bravo-BBBBBBBB"]));
	expect(whys, "the host's close says it ended itself").toEqual([
		"alpha-AAAAAAAA: closed, asked by mesh_end from AAAAAAAA, of itself",
	]);
	self.dispose();
});

it("refuses a session its own end where no host holds it, and ends nothing", async () => {
	const { open } = await inHost();
	const a = await peer("alpha-AAAAAAAA");
	const presences = createPresences(join(hosted.paths.mesh, "presence"));
	const alpha = presences.of("alpha-AAAAAAAA");
	if (!alpha) throw new Error("alpha did not publish");
	const { hosted: _held, ...plain } = alpha;
	presences.publish(plain);
	const { self, end, turnEnds } = orchestrator(a.ctx.cwd, presences);

	expect(await end("AAAAAAAA")).toContain("runs as a pi of its own");
	turnEnds();
	// A close the turn's end asked would go over the host's socket some
	// turns of the loop later, so the count waits long enough to see one
	// land: the close case above lands within this on a loaded machine.
	await new Promise((resolve) => setTimeout(resolve, 500));
	expect(open.size, "nothing closed after the turn ended").toBe(2);
	self.dispose();
});

it("ends only the addressed conversation and refuses a foreign host without signalling it", async () => {
	const { open, host, whys } = await inHost();
	const a = await peer("alpha-AAAAAAAA");
	await peer("bravo-BBBBBBBB");
	const presences = createPresences(join(hosted.paths.mesh, "presence"));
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
	const presences = createPresences(join(hosted.paths.mesh, "presence"));
	const bravo = presences.of("bravo-BBBBBBBB");
	if (!bravo) throw new Error("bravo did not publish");
	// Closed as a reload closes it, so its presence stays as published here
	// rather than as its own peer would publish it on hearing the ask.
	await b.close("reload");
	presences.publish({ ...bravo, owner: host.owner, orchestratedBy: "ORCHST" });
	const log = join(hosted.root, "bravo.jsonl");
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

	// A link is never read through, but the sweep may follow it, so its
	// session is asked all the same and told truly why no line was seen.
	const linked = join(hosted.root, "bravo-linked.jsonl");
	symlinkSync(log, linked);
	const asked = pivots.length;
	const throughLink = orchestrator(a.ctx.cwd, presences, {
		wakeParked: () => false,
		sent: (message) => pivots.push(message.intent),
		ownWords: { logOf: () => linked, waitMs: 50, lookMs: 5 },
		endProcess: async (_owner, by) => {
			ended.push(by);
			return "ended";
		},
	});
	const saidThroughLink = await throughLink.end("BBBBBBBB");
	expect(saidThroughLink).toContain("its log isn't a plain file");
	expect(saidThroughLink).not.toContain("wrote none in time");
	expect(pivots, "a session whose log is a link is asked").toHaveLength(
		asked + 1,
	);
	expect(ended, "and ended after the wait").toHaveLength(4);
	throughLink.self.dispose();

	// A log gone since it was found is asked as before, not called a kind.
	const gone = join(hosted.root, "bravo-gone.jsonl");
	const throughGone = orchestrator(a.ctx.cwd, presences, {
		wakeParked: () => false,
		sent: (message) => pivots.push(message.intent),
		ownWords: { logOf: () => gone, waitMs: 50, lookMs: 5 },
		endProcess: async (_owner, by) => {
			ended.push(by);
			return "ended";
		},
	});
	const saidGone = await throughGone.end("BBBBBBBB");
	expect(saidGone).toContain("wrote none in time");
	expect(pivots, "a session whose log is gone is asked").toHaveLength(
		asked + 2,
	);
	throughGone.self.dispose();
});

it("ends nothing when its call is stopped, its right lapses or its address changes hands in the wait, waits however the ask's record went, and ends anyway when the ask can't be sent", async () => {
	const { host } = await inHost();
	const a = await peer("alpha-AAAAAAAA");
	const b = await peer("bravo-BBBBBBBB");
	const presences = createPresences(join(hosted.paths.mesh, "presence"));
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
	const log = join(hosted.root, "bravo-quiet.jsonl");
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
			setTimeout(() => stop.abort(), 10); // any time: the end waits 60 s for its own words, so a stop after the message lands inside that wait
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

	// A session whose log is a link is asked as well, so the same holds.
	orchestrated();
	const linked = join(hosted.root, "bravo-quiet-linked.jsonl");
	symlinkSync(log, linked);
	told.length = 0;
	const lapsingLinked = orchestrator(a.ctx.cwd, presences, {
		wakeParked: () => false,
		sent: (message) => {
			told.push(message.text);
			presences.publish({ ...bravo, owner: host.owner });
		},
		ownWords: { logOf: () => linked, waitMs: 30, lookMs: 5 },
		endProcess,
	});
	expect(await lapsingLinked.end("BBBBBBBB")).toContain(
		"as it stood once its necromass line was waited for",
	);
	expect(ended, "a right lapsed past a linked log ends nothing").toEqual([]);
	expect(told[1], "and it is told to carry on").toMatch(/^Disregard/);
	lapsingLinked.self.dispose();

	// A quest's address passes to the session that takes the quest on.
	const sentTo: string[] = [];
	presences.publish({
		...bravo,
		addresses: ["QUESTQ", ...bravo.addresses],
		owner: host.owner,
		orchestratedBy: "ORCHST",
	});
	const replaced = orchestrator(a.ctx.cwd, presences, {
		wakeParked: () => false,
		// Another session takes the address while the one asked is waited on.
		sent: (message) => {
			sentTo.push(`${message.to.join(",")}: ${message.text.slice(0, 10)}`);
			presences.forget(bravo.session);
			presences.publish({
				...bravo,
				session: "charlie-CCCCCCCC",
				addresses: ["QUESTQ", "CCCCCCCC"],
				owner: host.owner,
				orchestratedBy: "ORCHST",
			});
		},
		ownWords: { ...ownWords, waitMs: 30 },
		endProcess,
	});
	expect(await replaced.end("QUESTQ")).toContain(
		"now names another session than the one asked for its necromass line, so neither was ended. To end the one asked, call mesh_end on its own address, BBBBBBBB, never on QUESTQ.",
	);
	expect(ended, "neither session is ended").toEqual([]);
	expect(
		sentTo,
		"the session asked is asked and told, by its own address",
	).toEqual(["@BBBBBBBB: This sessi", "@BBBBBBBB: Disregard "]);
	replaced.self.dispose();
	presences.forget("charlie-CCCCCCCC");

	orchestrated();
	const unrecorded = orchestrator(a.ctx.cwd, presences, {
		wakeParked: () => false,
		// The ask went; only the record of it failed.
		sent: () => {
			throw new Error("the record is full");
		},
		ownWords: { ...ownWords, waitMs: 30 },
		endProcess,
	});
	expect(
		await unrecorded.end("BBBBBBBB"),
		"a sent ask is waited on however its record went",
	).toContain("wrote none in time, so it ended without one");
	expect(ended).toHaveLength(1);
	unrecorded.self.dispose();

	orchestrated();
	const transport = folderTransport(join(hosted.paths.mesh, "messages"));
	const unsent = orchestrator(a.ctx.cwd, presences, {
		wakeParked: () => false,
		transport: {
			...transport,
			send: () => {
				throw new Error("the mesh is full");
			},
		},
		ownWords,
		endProcess,
	});
	expect(await unsent.end("BBBBBBBB")).toContain(
		"Its necromass ask couldn't be sent, so it ended without one.",
	);
	expect(ended, "the end goes ahead").toHaveLength(2);
	unsent.self.dispose();
});

it("wakes a parked session it is asked to end, signalling nothing", async () => {
	const { open, host } = await inHost();
	const a = await peer("alpha-AAAAAAAA");
	await peer("bravo-BBBBBBBB");
	const presences = createPresences(join(hosted.paths.mesh, "presence"));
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
	const presences = createPresences(join(hosted.paths.mesh, "presence"));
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
	const presences = createPresences(join(hosted.paths.mesh, "presence"));
	const runtime = join(hosted.root, "run");
	vi.stubEnv("XDG_RUNTIME_DIR", runtime);
	vi.stubEnv("XDG_STATE_HOME", join(hosted.root, "state"));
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
