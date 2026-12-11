/**
 * A room's seat following its node's harness through the events pi
 * emits and a node's worker socket stood in for: the session starts,
 * its run ends, the seat asks its node and quits as parked.
 */

import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
	createEventBus,
	type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RESTARTING_ENTRY } from "../../../extensions/reload-workflow/follow.ts";
import reloadWorkflow from "../../../extensions/reload-workflow/index.ts";
import { PACKAGE_ROOT } from "../../../extensions/reload-workflow/lifecycle.ts";
import { reloadSlot } from "../../../lib/internal/reload/slot.ts";
import { PARKED_EXIT } from "../../../lib/internal/session/park.ts";
import { takeBackExit } from "../../../lib/internal/session/parked-exit.ts";
import {
	quitAsker,
	takeBackQuit,
} from "../../../lib/internal/session/quit-asker.ts";
import { quietFor, until } from "../../support/until.ts";
import {
	node,
	dir as nodeDir,
	useStandInNode,
} from "../../support/worker-node.ts";

// The node's link is a fixed path of a room's image; here it is the
// test's own, named as each test makes it. The harness under test runs
// from this checkout, which no node laid, so it is read as one laid
// beside the test's (`runs`), as a seat's is on a room.
const laid = vi.hoisted(() => ({ link: "", runs: "" }));
vi.mock(
	"../../../lib/internal/reload/laid.ts",
	async (
		importOriginal: () => Promise<
			typeof import("../../../lib/internal/reload/laid.ts")
		>,
	) => {
		const real = await importOriginal();
		return {
			...real,
			get LAID_HARNESS() {
				return laid.link;
			},
			laidElsewhere: (_running: string, link?: string) =>
				real.laidElsewhere(laid.runs, link),
		};
	},
);

type Handler = (event: unknown, ctx: unknown) => unknown;

/** A tool as the seat registers it, by what a call of it reads. */
interface Tool {
	name: string;
	execute: (
		id: string,
		params: Record<string, unknown>,
		signal: undefined,
		onUpdate: undefined,
		ctx: unknown,
	) => Promise<{ content: { text: string }[] }>;
}

const SESSION = "01a24583-8364-767f-b626-0b2e14c90f66";
const NEEDED = [
	"extensions/sandbox-file-interceptor/index.ts",
	"extensions/shell-workflow/index.ts",
	"extensions/secret-scrub-interceptor/index.ts",
];
/** A landing asks git what this checkout is, which a busy machine slows. */
const LANDS = { timeout: 30_000 };

let dir: string;
const savedAgentDir = process.env.PI_CODING_AGENT_DIR;
const tty = Object.getOwnPropertyDescriptor(process.stdout, "isTTY");

useStandInNode();

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "room-wiring-"));
	const agentDir = join(dir, "agent");
	mkdirSync(agentDir);
	process.env.PI_CODING_AGENT_DIR = agentDir;
	// As on a room: pi's settings name no package, and its launcher hands
	// pi the harness as a folder.
	writeFileSync(join(agentDir, "settings.json"), JSON.stringify({}));
	const now = join(dir, "store", "now");
	for (const file of NEEDED) {
		mkdirSync(dirname(join(now, file)), { recursive: true });
		writeFileSync(join(now, file), "");
	}
	laid.link = join(dir, "node-harness");
	laid.runs = join(dir, "store", "was");
	symlinkSync(now, laid.link);
	// As a seat's own pi: no command of another pi's started it.
	vi.stubEnv("PI_BASH_CALL", undefined);
	// Its log lies in pi's sessions folder itself, where a room's start
	// made again reads it.
	mkdirSync(join(agentDir, "sessions"));
	writeFileSync(join(agentDir, "sessions", "log.jsonl"), "{}\n");
	Object.defineProperty(process.stdout, "isTTY", {
		value: true,
		configurable: true,
	});
	const slot = reloadSlot();
	slot.request = undefined;
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
	// What a seat on its way out armed, which this process must not keep.
	takeBackExit();
	takeBackQuit(quitAsker() ?? "");
	if (tty) Object.defineProperty(process.stdout, "isTTY", tty);
	else Reflect.deleteProperty(process.stdout, "isTTY");
	if (savedAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
	else process.env.PI_CODING_AGENT_DIR = savedAgentDir;
	rmSync(dir, { recursive: true, force: true });
});

/** One seat of the extension, as pi would load it on a room; `quits` says whether pi's quit holds. */
function seat(quits = true) {
	// What was armed for this process's exit before the seat armed its own.
	const before = new Set(process.listeners("exit"));
	const handlers = new Map<string, Handler[]>();
	const entries: { type: string; data: Record<string, unknown> }[] = [];
	const exits: (string | number | null | undefined)[] = [];
	// What the seat said to its own session, and the tools it offers.
	const told: { customType?: string; content?: unknown }[] = [];
	// How each was handed to pi: whether it may start or steer a turn.
	const toldWith: unknown[] = [];
	const tools = new Map<string, Tool>();
	// Words typed in its editor and not yet sent.
	const typed = { text: "" };
	const pi = {
		events: createEventBus(),
		on: (name: string, handler: Handler) => {
			handlers.set(name, [...(handlers.get(name) ?? []), handler]);
		},
		registerCommand: () => undefined,
		registerTool: (tool: Tool) => {
			tools.set(tool.name, tool);
		},
		sendMessage: (
			message: { customType?: string; content?: unknown },
			options?: unknown,
		) => {
			told.push(message);
			toldWith.push(options);
		},
		sendUserMessage: () => undefined,
		appendEntry: (type: string, data: Record<string, unknown>) =>
			entries.push({ type, data }),
	};
	const ctx = {
		cwd: dir,
		hasUI: true,
		isIdle: () => true,
		hasPendingMessages: () => false,
		sessionManager: {
			getSessionId: () => SESSION,
			getSessionFile: () => join(dir, "agent", "sessions", "log.jsonl"),
			getBranch: () => [],
		},
		ui: {
			setStatus: () => undefined,
			notify: () => undefined,
			getEditorText: () => typed.text,
			theme: { fg: (_colour: string, text: string) => text },
		},
		// pi's quit ends the process; here it only reads the code the seat
		// armed, by running what it added for the exit and nothing else's.
		shutdown: async () => {
			if (!quits) throw new Error("pi couldn't quit");
			for (const armed of process.listeners("exit")) {
				if (!before.has(armed)) Reflect.apply(armed, process, [0]);
			}
			exits.push(process.exitCode);
			process.exitCode = undefined;
		},
	};
	reloadWorkflow(pi as unknown as ExtensionAPI);
	const fire = async (name: string, event: unknown = {}) => {
		for (const handler of handlers.get(name) ?? []) await handler(event, ctx);
	};
	/**
	 * Call its `reload` tool as a run of its own would: with nothing
	 * named, or with `onto` as given.
	 */
	const reload = async (...onto: [] | [string | null]): Promise<string> => {
		const params =
			onto.length === 0
				? { reason: "try it" }
				: { reason: "try it", onto: onto[0] };
		const result = await tools
			.get("reload")
			?.execute("call-1", params, undefined, undefined, ctx);
		return result?.content.map((part) => part.text).join("\n") ?? "";
	};
	return {
		entries,
		exits,
		fire,
		told,
		toldWith,
		typed,
		reload,
		/** How many exit listeners the seat has armed and not taken back. */
		armed: () =>
			process.listeners("exit").filter((one) => !before.has(one)).length,
	};
}

const NAMED = '{"Ok":{"Named":{"held":"hold-7"}}}';
const UNNAMED = '{"Ok":{"Unnamed":{"held":"hold-7"}}}';

/** A node that takes each of a seat's asks: a naming, and its take-back. */
const taking = (asked: Record<string, unknown>) => [
	"UnnameOwn" in asked ? UNNAMED : NAMED,
];

describe("a room's seat, from its start to its quit", () => {
	it(
		"asks its node as its run ends, and leaves as parked with no hint to resume",
		LANDS,
		async () => {
			const heard = await node((asked) =>
				"AgainOwn" in asked || "UnnameOwn" in asked
					? taking(asked)
					: ['{"Err":"not asked here"}'],
			);
			vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(nodeDir, "worker.sock"));
			vi.stubEnv("PI_ROOM_KEEPS_SESSIONS", "1");
			vi.stubEnv("PI_ROOM_BEGINS_WHERE_HELD", "1");
			const room = seat();
			await room.fire("session_start", { reason: "startup" });

			await room.fire("agent_settled");
			await until("the seat to quit", () => room.exits.length > 0);
			await room.fire("session_shutdown", { reason: "quit" });

			expect(heard.connections.map((on) => on.said)).toEqual([
				[{ UnnameOwn: {} }],
				[
					{
						AgainOwn: {
							command: expect.arrayContaining(["pi", "--session", SESSION]),
							at_once: true,
						},
					},
				],
			]);
			expect(room.exits, "the code that says it parked").toEqual([PARKED_EXIT]);
			expect(
				room.entries.filter((entry) => entry.type === RESTARTING_ENTRY),
			).toEqual([
				{
					type: RESTARTING_ENTRY,
					data: expect.objectContaining({
						from: PACKAGE_ROOT,
						held: "hold-7",
					}),
				},
			]);
			expect(quitAsker()).toBe(
				"reload-workflow, starting again on the harness its node laid",
			);
			expect(process.stdout.isTTY, "pi reads no terminal to hint at").toBe(
				false,
			);
		},
	);

	it(
		"leaves pi's hint to resume alone when it ends for another reason",
		LANDS,
		async () => {
			const heard = await node(() => ['{"Err":"the asker runs in no hold"}']);
			vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(nodeDir, "worker.sock"));
			vi.stubEnv("PI_ROOM_KEEPS_SESSIONS", "1");
			vi.stubEnv("PI_ROOM_BEGINS_WHERE_HELD", "1");
			const room = seat();
			await room.fire("session_start", { reason: "startup" });

			await room.fire("agent_settled");
			await until("its node to be asked", () => heard.connections.length > 0);
			await until("it to say why it stays", () => room.entries.length > 0);
			await room.fire("session_shutdown", { reason: "quit" });

			expect(room.exits).toEqual([]);
			expect(process.stdout.isTTY, "pi hints as it always does").toBe(true);
		},
	);

	it("stops looking as its session ends", LANDS, async () => {
		const heard = await node(taking);
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(nodeDir, "worker.sock"));
		vi.stubEnv("PI_ROOM_KEEPS_SESSIONS", "1");
		vi.stubEnv("PI_ROOM_BEGINS_WHERE_HELD", "1");
		const room = seat();
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
		await room.fire("session_start", { reason: "startup" });
		const looking = vi.getTimerCount();

		await room.fire("session_shutdown", { reason: "reload" });
		await room.fire("agent_settled");
		// any time: long enough for an ask to reach the node, had one gone.
		await quietFor(20, 5);

		expect(vi.getTimerCount(), "its look at the link is over").toBe(
			looking - 1,
		);
		expect(heard.connections).toEqual([]);
		expect(room.exits).toEqual([]);
	});

	it(
		"holds while a prompt is open for the person, and goes once it closes",
		LANDS,
		async () => {
			const heard = await node(taking);
			vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(nodeDir, "worker.sock"));
			vi.stubEnv("PI_ROOM_KEEPS_SESSIONS", "1");
			vi.stubEnv("PI_ROOM_BEGINS_WHERE_HELD", "1");
			const room = seat();
			await room.fire("session_start", { reason: "startup" });

			await room.fire("ui_prompt_start");
			await room.fire("agent_settled");
			// any time: long enough for an ask to reach the node, had one gone.
			await quietFor(20, 5);
			expect(heard.connections, "held").toEqual([]);

			await room.fire("ui_prompt_end");
			await room.fire("agent_settled");

			await until("the seat to quit", () => room.exits.length > 0);
		},
	);

	it(
		"holds through a run that began before its node answered",
		LANDS,
		async () => {
			// The first naming is answered when the test says, the rest at once.
			let answer: (() => void) | undefined;
			const heard = await node((asked, on) => {
				if ("UnnameOwn" in asked || answer !== undefined) return taking(asked);
				answer = () => on.socket.write(`${NAMED}\n`);
				return [];
			});
			vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(nodeDir, "worker.sock"));
			vi.stubEnv("PI_ROOM_KEEPS_SESSIONS", "1");
			vi.stubEnv("PI_ROOM_BEGINS_WHERE_HELD", "1");
			const room = seat();
			await room.fire("session_start", { reason: "startup" });
			await room.fire("agent_settled");
			await until("its node to be asked to name", () => answer !== undefined);

			await room.fire("agent_start");
			answer?.();
			await until(
				"what it named to be taken back",
				() => heard.connections.length === 3,
			);
			expect(room.exits, "the run goes on").toEqual([]);

			await room.fire("agent_settled");

			await until("the seat to quit", () => room.exits.length > 0);
			expect(
				heard.connections.map((on) => Object.keys(on.said[0] ?? {})[0]),
				"asked again as that run ended",
			).toEqual(["UnnameOwn", "AgainOwn", "UnnameOwn", "AgainOwn"]);
		},
	);

	it(
		"stays up, armed for nothing, when pi's quit doesn't hold",
		LANDS,
		async () => {
			const heard = await node(taking);
			vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(nodeDir, "worker.sock"));
			vi.stubEnv("PI_ROOM_KEEPS_SESSIONS", "1");
			vi.stubEnv("PI_ROOM_BEGINS_WHERE_HELD", "1");
			const room = seat(false);
			await room.fire("session_start", { reason: "startup" });

			await room.fire("agent_settled");
			await until(
				"it to say it stayed",
				() =>
					room.entries.filter((entry) => entry.type === RESTARTING_ENTRY)
						.length === 2,
			);
			await until(
				"what it named to be taken back",
				() => heard.connections.length === 3,
			);
			await room.fire("session_shutdown", { reason: "quit" });

			expect(
				heard.connections.map((on) => Object.keys(on.said[0] ?? {})[0]),
			).toEqual(["UnnameOwn", "AgainOwn", "UnnameOwn"]);
			expect(room.armed(), "no parked exit left armed").toBe(0);
			expect(
				quitAsker(),
				"nobody asked for the quit that comes",
			).toBeUndefined();
			expect(room.entries.at(-1)?.data, "its log says it stayed").toMatchObject(
				{ stayed: true },
			);
			expect(process.stdout.isTTY, "pi hints as it always does").toBe(true);
		},
	);

	it(
		"tells its own session what keeps it from the harness laid",
		LANDS,
		async () => {
			const heard = await node(taking);
			vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(nodeDir, "worker.sock"));
			vi.stubEnv("PI_ROOM_KEEPS_SESSIONS", "1");
			vi.stubEnv("PI_ROOM_BEGINS_WHERE_HELD", "1");
			const room = seat();
			room.typed.text = "half a thought";

			await room.fire("session_start", { reason: "startup" });

			expect(room.told).toEqual([
				{
					customType: "harness-laid-elsewhere",
					content: expect.stringContaining(
						"It stays for now: text is typed and unsent.",
					),
					display: false,
					details: { laid: join(dir, "store", "now"), of: "passing" },
				},
			]);
			expect(heard.connections, "its node isn't asked").toEqual([]);
			// Council 000007: handed over bare, a telling made while a run
			// goes on steers it, and waits as a message the seat then reads
			// as one more thing that keeps it.
			expect(room.toldWith, "it starts no turn and steers none").toEqual([
				{ triggerTurn: false },
			]);
		},
	);

	it(
		"answers a reload with the start that follows its run, and reloads nothing",
		LANDS,
		async () => {
			await node(taking);
			vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(nodeDir, "worker.sock"));
			vi.stubEnv("PI_ROOM_KEEPS_SESSIONS", "1");
			vi.stubEnv("PI_ROOM_BEGINS_WHERE_HELD", "1");
			const room = seat();
			await room.fire("session_start", { reason: "startup" });
			await room.fire("agent_start");

			const said = await room.reload();

			expect(said).toBe(
				`Another harness is laid for this room than this session runs (${join(dir, "store", "now")}). Nothing is reloaded: the session starts again on it by itself, on this conversation, once this run has ended and nothing it holds would be lost. Carry on with your work. To read this folder's settings again now, on the code it runs, call reload with onto "installed".`,
			);
			expect(reloadSlot().request, "no reload waits").toBeUndefined();
			await room.fire("agent_settled");
			await until("the seat to quit", () => room.exits.length > 0);
		},
	);

	it(
		"answers a reload with what keeps it, where its run's end would start nothing",
		LANDS,
		async () => {
			await node(taking);
			vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(nodeDir, "worker.sock"));
			vi.stubEnv("PI_ROOM_KEEPS_SESSIONS", "0");
			const room = seat();
			await room.fire("session_start", { reason: "startup" });
			await room.fire("agent_start");

			const said = await room.reload();

			expect(said).toBe(
				`Another harness is laid for this room than this session runs (${join(dir, "store", "now")}). Nothing is reloaded, and it keeps the code it runs: its room keeps no conversation across a start. To read this folder's settings again all the same, call reload with onto "installed".`,
			);
			expect(reloadSlot().request, "no reload waits").toBeUndefined();
		},
	);

	// Council 000007: the answer was given only where `onto` was left
	// out, and a reload reads an empty word, "null" and none alike.
	it.each([
		["an empty word", ""],
		["the word null", "null"],
		["null", null],
	])(
		"answers a reload that names no tree with %s the same",
		LANDS,
		async (_what, onto) => {
			await node(taking);
			vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(nodeDir, "worker.sock"));
			vi.stubEnv("PI_ROOM_KEEPS_SESSIONS", "1");
			vi.stubEnv("PI_ROOM_BEGINS_WHERE_HELD", "1");
			const room = seat();
			await room.fire("session_start", { reason: "startup" });
			await room.fire("agent_start");

			const said = await room.reload(onto);

			expect(said).toContain("Nothing is reloaded");
			expect(reloadSlot().request, "no reload waits").toBeUndefined();
		},
	);

	// The way through the answer names: a seat that needs its folder's
	// settings read again is not kept from that by a harness laid.
	it(
		"reloads the folder it runs where the install is asked for by name",
		LANDS,
		async () => {
			await node(taking);
			vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(nodeDir, "worker.sock"));
			vi.stubEnv("PI_ROOM_KEEPS_SESSIONS", "1");
			vi.stubEnv("PI_ROOM_BEGINS_WHERE_HELD", "1");
			const room = seat();
			await room.fire("session_start", { reason: "startup" });
			await room.fire("agent_start");

			const said = await room.reload("installed");

			expect(said).not.toContain("Nothing is reloaded");
			expect(reloadSlot().request, "a reload waits").toBeDefined();
		},
	);
});
