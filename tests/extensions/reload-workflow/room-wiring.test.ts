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
import { until } from "../../support/until.ts";
import {
	node,
	dir as nodeDir,
	useStandInNode,
} from "../../support/worker-node.ts";

// The node's link is a fixed path of a room's image; here it is the
// test's own, named as each test makes it.
const laid = vi.hoisted(() => ({ link: "" }));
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
		};
	},
);

type Handler = (event: unknown, ctx: unknown) => unknown;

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
	symlinkSync(now, laid.link);
	writeFileSync(join(dir, "log.jsonl"), "{}\n");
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

/** One seat of the extension, as pi would load it on a room. */
function seat() {
	const handlers = new Map<string, Handler[]>();
	const entries: { type: string; data: Record<string, unknown> }[] = [];
	const exits: (string | number | null | undefined)[] = [];
	const pi = {
		events: createEventBus(),
		on: (name: string, handler: Handler) => {
			handlers.set(name, [...(handlers.get(name) ?? []), handler]);
		},
		registerCommand: () => undefined,
		registerTool: () => undefined,
		sendMessage: () => undefined,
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
			getSessionFile: () => join(dir, "log.jsonl"),
			getBranch: () => [],
		},
		ui: {
			setStatus: () => undefined,
			notify: () => undefined,
			getEditorText: () => "",
			theme: { fg: (_colour: string, text: string) => text },
		},
		// pi's quit ends the process; here it only reads the code armed.
		shutdown: async () => {
			process.emit("exit", 0);
			exits.push(process.exitCode);
			process.exitCode = undefined;
		},
	};
	reloadWorkflow(pi as unknown as ExtensionAPI);
	const fire = async (name: string, event: unknown = {}) => {
		for (const handler of handlers.get(name) ?? []) await handler(event, ctx);
	};
	return { entries, exits, fire };
}

describe("a room's seat, from its start to its quit", () => {
	it(
		"asks its node as its run ends, and leaves as parked with no hint to resume",
		LANDS,
		async () => {
			const heard = await node((asked) =>
				"AgainOwn" in asked
					? ['{"Ok":{"Named":{"held":"hold-7"}}}']
					: ['{"Err":"not asked here"}'],
			);
			vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(nodeDir, "worker.sock"));
			vi.stubEnv("PI_ROOM_KEEPS_SESSIONS", "1");
			const room = seat();
			await room.fire("session_start", { reason: "startup" });

			await room.fire("agent_settled");
			await until("the seat to quit", () => room.exits.length > 0);
			await room.fire("session_shutdown", { reason: "quit" });

			expect(heard.connections.map((on) => on.said)).toEqual([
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
		const heard = await node(() => ['{"Ok":{"Named":{"held":"hold-7"}}}']);
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(nodeDir, "worker.sock"));
		vi.stubEnv("PI_ROOM_KEEPS_SESSIONS", "1");
		const room = seat();
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
		await room.fire("session_start", { reason: "startup" });
		const looking = vi.getTimerCount();

		await room.fire("session_shutdown", { reason: "reload" });
		await room.fire("agent_settled");

		expect(vi.getTimerCount(), "its look at the link is over").toBe(
			looking - 1,
		);
		expect(heard.connections).toEqual([]);
		expect(room.exits).toEqual([]);
	});
});
