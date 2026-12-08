/**
 * A reload at its wait and the compaction that cuts its session's run,
 * each workflow whole and both on one bus. On 7 December a session
 * nobody was at never reloaded: each compaction resumed the run it had
 * cut as it landed, so the second of rest the reload waited for never
 * came. Here a resume starts a run, as pi's does, so a reload that
 * left the moment would wait for good.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createEventBus,
	type EventBus,
	type ExtensionAPI,
	SessionManager,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import compactionWorkflow from "../../../extensions/compaction-workflow/index.ts";
import reloadWorkflow from "../../../extensions/reload-workflow/index.ts";
import { PACKAGE_ROOT } from "../../../extensions/reload-workflow/lifecycle.ts";
import { owesResume, RESUME_TEXT } from "../../../lib/compaction/resume.ts";
import { holdForCarry } from "../../../lib/internal/carry/under-way.ts";
import { reloadSlot } from "../../../lib/internal/reload/slot.ts";
import { endTurn } from "../../support/turn-end.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;

interface Command {
	handler: (args: string, ctx: unknown) => Promise<void>;
}

const SESSION_ID = "joined-session";

/** Each runtime asks git what runs, so its start may take seconds. */
const LANDS = { timeout: 30_000 };

let dir: string;
let events: EventBus;
const savedAgentDir = process.env.PI_CODING_AGENT_DIR;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "reload-joined-"));
	const agentDir = join(dir, "agent");
	mkdirSync(agentDir, { recursive: true });
	process.env.PI_CODING_AGENT_DIR = agentDir;
	writeFileSync(
		join(agentDir, "settings.json"),
		JSON.stringify({ packages: [PACKAGE_ROOT] }),
	);
	events = createEventBus();
	const slot = reloadSlot();
	slot.request = undefined;
	slot.dispatched = undefined;
	slot.reloading = undefined;
	slot.performing = undefined;
	slot.tookStill = undefined;
	slot.rolling = undefined;
	slot.landed = undefined;
});

afterEach(() => {
	if (savedAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
	else process.env.PI_CODING_AGENT_DIR = savedAgentDir;
	rmSync(dir, { recursive: true, force: true });
});

const user = (text: string) => ({
	role: "user" as const,
	content: text,
	timestamp: Date.now(),
});

const assistant = (stopReason: "stop" | "aborted") => ({
	role: "assistant" as const,
	content: [{ type: "text" as const, text: "done" }],
	api: "anthropic-messages",
	provider: "anthropic",
	model: "claude",
	usage: {
		input: 1,
		output: 1,
		cacheRead: 0,
		cacheWrite: 0,
		totalTokens: 2,
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
	},
	stopReason,
	timestamp: Date.now(),
});

const ui = {
	setStatus: () => {},
	notify: () => {},
	theme: { fg: (_colour: string, text: string) => text },
};

/** The reload workflow, a run under way, its follower's reload at its wait. */
async function reloadAtItsWait() {
	const handlers = new Map<string, Handler[]>();
	let command: Command | undefined;
	reloadWorkflow({
		events,
		on: (name: string, handler: Handler) => {
			handlers.set(name, [...(handlers.get(name) ?? []), handler]);
		},
		registerCommand: (_name: string, definition: Command) => {
			command = definition;
		},
		registerTool: () => {},
		sendMessage: () => {},
		sendUserMessage: () => {},
		appendEntry: () => {},
	} as unknown as ExtensionAPI);
	const fire = async (name: string, event: unknown = {}) => {
		for (const handler of handlers.get(name) ?? [])
			await handler(event, { ui, cwd: dir });
	};
	await fire("session_start", { reason: "startup" });
	const slot = reloadSlot();
	slot.request = { reason: "the install moved", by: "self" };
	slot.dispatched = true;
	slot.dispatchedAt = Date.now();
	await fire("agent_start");
	let reloads = 0;
	const landing = command?.handler("reload", {
		ui,
		cwd: dir,
		sessionManager: { getSessionId: () => SESSION_ID },
		waitForIdle: async () => {},
		isIdle: () => true,
		hasPendingMessages: () => false,
		reload: async () => {
			reloads += 1;
		},
	});
	return { fire, landing, reloads: () => reloads };
}

/**
 * The compaction workflow in the same session, its policy compacting a
 * large log in a run and the compaction landed as pi lands it: the run
 * stopped, the compaction written, the workflow told. A resume it
 * sends starts a run, which the reload's workflow hears.
 */
async function compactionLands(reload: {
	fire: (name: string, event?: unknown) => Promise<void>;
}) {
	const manager = SessionManager.create(dir, dir);
	vi.spyOn(manager, "getSessionId").mockReturnValue(SESSION_ID);
	manager.appendMessage(user("early"));
	manager.appendMessage(assistant("stop"));
	const kept = manager.appendMessage(user("kept"));
	const own = new Map<string, Handler>();
	const resumes: unknown[] = [];
	compactionWorkflow({
		events,
		on: (name: string, handler: Handler) => own.set(name, handler),
		appendEntry: (type: string, data: unknown) =>
			manager.appendCustomEntry(type, data),
		registerCommand: () => {},
		sendMessage: () => {},
		sendUserMessage: (text: unknown) => {
			resumes.push(text);
			void reload.fire("agent_start");
		},
	} as never);
	let size = 60_000;
	let landing: { onComplete?: () => void } | undefined;
	const ctx = {
		hasUI: false,
		mode: "rpc",
		sessionManager: manager,
		isIdle: () => true,
		model: {
			provider: "anthropic",
			id: "claude",
			api: "anthropic-messages",
			cost: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
		},
		modelRegistry: { find: () => undefined },
		ui,
		getContextUsage: () => ({ tokens: size }),
		hasPendingMessages: () => false,
		compact: (options: { onComplete?: () => void }) => {
			landing = options;
		},
	};
	await own.get("session_start")?.({}, ctx);
	const turnEnd = () =>
		endTurn(
			(name, event, at) => own.get(name)?.(event, at),
			{ toolResults: [{}] },
			ctx,
		);
	await turnEnd();
	size = 900_000;
	for (let turn = 0; turn < 200 && !landing; turn++) await turnEnd();
	manager.appendMessage(assistant("aborted"));
	manager.appendCompaction("early work", kept, 100);
	await reload.fire("agent_settled", { aborted: true });
	landing?.onComplete?.();
	return {
		manager,
		resumes,
		stop: () => own.get("session_shutdown")?.({}, {}),
	};
}

describe(
	"a reload at its wait and the compaction that cuts its run, on one bus",
	LANDS,
	() => {
		it("goes at the compaction's end, the run left owed for the runtime it starts", async () => {
			const reload = await reloadAtItsWait();

			const { manager, resumes, stop } = await compactionLands(reload);
			expect(resumes, "nothing is resumed while the reload holds it").toEqual(
				[],
			);
			await reload.landing;

			expect(reload.reloads(), "the reload went").toBe(1);
			expect(resumes, "this runtime resumes nothing").toEqual([]);
			expect(
				owesResume(manager.getBranch(), Date.now()),
				"the log owes the run, for the runtime the reload started",
			).toBe(true);
			await stop();
		});

		it("called off, resumes the run the compaction cut, once", async () => {
			const hold = holdForCarry(SESSION_ID, "penelope");
			try {
				const reload = await reloadAtItsWait();

				const { resumes, stop } = await compactionLands(reload);
				expect(resumes, "nothing is resumed while it holds it").toEqual([]);
				await reload.landing;

				expect(reload.reloads(), "nothing reloaded under the carry").toBe(0);
				expect(resumes).toEqual([RESUME_TEXT]);
				await stop();
			} finally {
				hold.release();
			}
		});
	},
);
