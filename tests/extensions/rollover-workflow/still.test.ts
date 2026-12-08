/**
 * A roll taken at a compaction's own end: a session that works without
 * a person never ends a run by itself, so the still moment a roll waits
 * for is the one its compaction makes.
 */

import { mkdtempSync, rmSync, truncateSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createEventBus,
	type EventBus,
	SessionManager,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import compactionWorkflow from "../../../extensions/compaction-workflow/index.ts";
import rolloverWorkflow, {
	COMMAND,
} from "../../../extensions/rollover-workflow/index.ts";
import {
	ASKED_ENTRY,
	owesResume,
	RESUME_TEXT,
} from "../../../lib/compaction/resume.ts";
import { reloadSlot } from "../../../lib/internal/reload/slot.ts";
import {
	isRestartAsk,
	RESTART_ASK,
} from "../../../lib/internal/session/park.ts";
import {
	ROLLOVER_BYTES,
	ROLLOVER_ENV,
} from "../../../lib/internal/session/rollover.ts";
import {
	STILL_MOMENT,
	STILL_RETURNED,
	type StillMoment,
} from "../../../lib/internal/session/still.ts";
import { endTurn } from "../../support/turn-end.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;

interface Command {
	handler: (args: string, ctx: unknown) => Promise<void>;
}

let dir: string;
let events: EventBus;
let handlers: Map<string, Handler[]>;
let command: Command | undefined;
let sent: string[];
let sendFails: boolean;
/** What pi does inside a send, such as run the command it names. */
let inSend: (() => void) | undefined;
let returned: unknown[];
const saved = process.env[ROLLOVER_ENV];

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "rollover-still-"));
	events = createEventBus();
	handlers = new Map();
	command = undefined;
	sent = [];
	sendFails = false;
	inSend = undefined;
	returned = [];
	process.env[ROLLOVER_ENV] = "on";
	const pi = {
		events,
		on: (name: string, handler: Handler) => {
			handlers.set(name, [...(handlers.get(name) ?? []), handler]);
		},
		registerCommand: (name: string, definition: Command) => {
			if (name === COMMAND) command = definition;
		},
		getThinkingLevel: () => "high",
		setThinkingLevel: () => {},
		setModel: async () => true,
		sendUserMessage: (text: string) => {
			if (sendFails) throw new Error("this runtime has gone");
			sent.push(text);
			inSend?.();
		},
	};
	rolloverWorkflow(pi as never);
	events.on(STILL_RETURNED, (data) => returned.push(data));
});

afterEach(async () => {
	await emit("session_shutdown", {}, {});
	if (saved === undefined) delete process.env[ROLLOVER_ENV];
	else process.env[ROLLOVER_ENV] = saved;
	rmSync(dir, { recursive: true, force: true });
});

async function emit(name: string, event: unknown, ctx: unknown) {
	for (const handler of handlers.get(name) ?? []) await handler(event, ctx);
}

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

/**
 * A large log as a compaction the harness asked for leaves it: the ask,
 * the run it stopped, and the compaction, which no run has followed.
 */
function cutByCompaction(): SessionManager {
	const manager = SessionManager.create(dir, dir);
	manager.appendMessage(user("early"));
	manager.appendMessage(assistant("stop"));
	const kept = manager.appendMessage(user("kept"));
	manager.appendCustomEntry(ASKED_ENTRY, { at: Date.now(), resume: true });
	manager.appendMessage(assistant("aborted"));
	manager.appendCompaction("early work", kept, 100);
	truncateSync(manager.getSessionFile() ?? "", ROLLOVER_BYTES);
	return manager;
}

function contextOf(manager: SessionManager, idle: boolean) {
	return {
		hasUI: true,
		sessionManager: manager,
		isIdle: () => idle,
		model: { provider: "anthropic", id: "claude" },
		modelRegistry: { find: () => undefined },
		ui: { notify: () => {}, setStatus: () => {} },
	};
}

/** A compaction lands while pi still counts itself busy with it. */
async function compactionLands(manager: SessionManager): Promise<void> {
	await emit("session_compact", {}, contextOf(manager, false));
}

/** Say the still moment of `session`, and answer what the bus left on it. */
function moment(session: string, taken?: string): StillMoment {
	const said: StillMoment = { session, ...(taken ? { taken } : {}) };
	events.emit(STILL_MOMENT, said);
	return said;
}

/** A command context whose switch opens the fresh log, or does as told. */
function commandContext(
	manager: SessionManager,
	switching: "switches" | "called off" | "throws" = "switches",
) {
	const switched: SessionManager[] = [];
	const ctx = {
		...contextOf(manager, true),
		waitForIdle: async () => {},
		switchSession: async (path: string) => {
			if (switching === "throws") throw new Error("the switch failed");
			if (switching === "called off") return { cancelled: true };
			switched.push(SessionManager.open(path));
			return { cancelled: false };
		},
	};
	return { ctx, switched };
}

describe("a roll due at a compaction's own end", () => {
	it("is not sent at the compaction, which pi is still busy with", async () => {
		const manager = cutByCompaction();

		await compactionLands(manager);

		expect(sent).toEqual([]);
	});

	it("takes the still moment the compaction offers, and rolls over", async () => {
		const manager = cutByCompaction();
		await compactionLands(manager);

		const said = moment(manager.getSessionId());

		expect(said.taken).toBe("a rollover");
		expect(sent).toEqual([`/${COMMAND}`]);
	});

	it("takes it once: the next moment finds no roll due", async () => {
		const manager = cutByCompaction();
		await compactionLands(manager);
		moment(manager.getSessionId());

		const again = moment(manager.getSessionId());

		expect(again.taken).toBeUndefined();
		expect(sent).toHaveLength(1);
	});

	it("leaves the moment of another session", async () => {
		const manager = cutByCompaction();
		await compactionLands(manager);

		const said = moment("another-session");

		expect(said.taken).toBeUndefined();
		expect(sent).toEqual([]);
	});

	it("leaves the moment where no roll is due", async () => {
		const manager = cutByCompaction();

		const said = moment(manager.getSessionId());

		expect(said.taken).toBeUndefined();
		expect(sent).toEqual([]);
	});

	it("leaves the moment while a reload waits, which goes first", async () => {
		const manager = cutByCompaction();
		await compactionLands(manager);
		const slot = reloadSlot();
		slot.request = { reason: "the install moved", by: "self" };
		try {
			const said = moment(manager.getSessionId());

			expect(said.taken).toBeUndefined();
			expect(sent).toEqual([]);
		} finally {
			slot.request = undefined;
		}
	});

	it("leaves a moment something else took first", async () => {
		const manager = cutByCompaction();
		await compactionLands(manager);

		const said = moment(manager.getSessionId(), "a reload");

		expect(said.taken).toBe("a reload");
		expect(sent).toEqual([]);
	});

	it("leaves the moment where the roll can't be sent, still due", async () => {
		const manager = cutByCompaction();
		await compactionLands(manager);
		sendFails = true;

		const said = moment(manager.getSessionId());

		expect(said.taken).toBeUndefined();
		sendFails = false;
		await emit("agent_settled", { aborted: false }, contextOf(manager, true));
		expect(sent).toEqual([`/${COMMAND}`]);
	});

	it("leaves every moment once its runtime has shut down", async () => {
		// pi's bus outlives a reload, and the runtime that came next
		// listens for itself.
		const manager = cutByCompaction();
		await compactionLands(manager);
		await emit("session_shutdown", {}, {});

		const said = moment(manager.getSessionId());

		expect(said.taken).toBeUndefined();
		expect(sent).toEqual([]);
	});
});

describe("the moment a roll took", () => {
	/** A roll that took its session's moment, up to its command. */
	async function taken(): Promise<SessionManager> {
		const manager = cutByCompaction();
		await compactionLands(manager);
		moment(manager.getSessionId());
		return manager;
	}

	it("is not returned by a roll that switched: the fresh log resumes", async () => {
		const manager = await taken();
		const { ctx, switched } = commandContext(manager);

		await command?.handler("", ctx);

		expect(returned).toEqual([]);
		expect(switched).toHaveLength(1);
	});

	it("leaves the run owed in the fresh log, for whichever runtime reads it", async () => {
		const manager = await taken();
		const { ctx, switched } = commandContext(manager);

		await command?.handler("", ctx);

		expect(
			owesResume(switched[0]?.getBranch() ?? [], Date.now()),
			"the fresh log still owes the run the compaction cut",
		).toBe(true);
	});

	it("is not returned by a roll its holder starts again in a new process", async () => {
		const manager = await taken();
		events.on(RESTART_ASK, (data) => {
			if (isRestartAsk(data)) data.restarting = true;
		});
		const { ctx } = commandContext(manager);

		await command?.handler("", ctx);

		expect(returned).toEqual([]);
	});

	it("is returned when the switch is called off", async () => {
		const manager = await taken();
		const { ctx } = commandContext(manager, "called off");

		await command?.handler("", ctx);

		expect(returned).toEqual([{ session: manager.getSessionId() }]);
	});

	it("is returned when the roll throws, which still throws", async () => {
		const manager = await taken();
		const { ctx } = commandContext(manager, "throws");

		await expect(command?.handler("", ctx)).rejects.toThrow(
			"the switch failed",
		);

		expect(returned).toEqual([{ session: manager.getSessionId() }]);
	});

	it("is returned once, not by a later roll a person asks for", async () => {
		const manager = await taken();
		await command?.handler("", commandContext(manager, "called off").ctx);

		await command?.handler("", commandContext(manager, "called off").ctx);

		expect(returned).toHaveLength(1);
	});

	it("is returned by a roll pi runs inside the send, and called off", async () => {
		const manager = cutByCompaction();
		await compactionLands(manager);
		let ran: Promise<void> | undefined;
		inSend = () => {
			ran = command?.handler("", commandContext(manager, "called off").ctx);
		};

		const said = moment(manager.getSessionId());
		await ran;

		expect(said.taken).toBe("a rollover");
		expect(returned).toEqual([{ session: manager.getSessionId() }]);
	});

	it("is not held where the roll could not be sent: a later roll returns none", async () => {
		const manager = cutByCompaction();
		await compactionLands(manager);
		sendFails = true;
		moment(manager.getSessionId());
		sendFails = false;

		await command?.handler("", commandContext(manager, "called off").ctx);

		expect(returned).toEqual([]);
	});

	it("is not returned by a roll that took none", async () => {
		const manager = cutByCompaction();
		const { ctx } = commandContext(manager, "called off");

		await command?.handler("", ctx);

		expect(returned).toEqual([]);
	});
});

describe("a compaction and the roll due at its end, on one bus", () => {
	/** The compaction workflow beside the rollover's, its resumes kept. */
	function compacting(manager: SessionManager) {
		const own = new Map<string, Handler>();
		const resumes: unknown[] = [];
		compactionWorkflow({
			events,
			on: (name: string, handler: Handler) => own.set(name, handler),
			appendEntry: (type: string, data: unknown) =>
				manager.appendCustomEntry(type, data),
			registerCommand: () => {},
			sendMessage: () => {},
			sendUserMessage: (text: unknown) => resumes.push(text),
		} as never);
		return { own, resumes };
	}

	/**
	 * Turns of a run until the policy compacts a large log, and the
	 * compaction landed as pi lands it: the run stopped, the compaction
	 * written, each workflow told.
	 */
	async function compactedInARun() {
		const manager = SessionManager.create(dir, dir);
		manager.appendMessage(user("early"));
		manager.appendMessage(assistant("stop"));
		const kept = manager.appendMessage(user("kept"));
		const { own, resumes } = compacting(manager);
		let size = 60_000;
		let landing: { onComplete?: () => void } | undefined;
		const ctx = {
			...contextOf(manager, true),
			mode: "rpc",
			hasUI: false,
			getContextUsage: () => ({ tokens: size }),
			model: {
				provider: "anthropic",
				id: "claude",
				api: "anthropic-messages",
				cost: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
			},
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
		truncateSync(manager.getSessionFile() ?? "", ROLLOVER_BYTES);
		await emit("session_compact", {}, contextOf(manager, false));
		landing?.onComplete?.();
		return { manager, resumes, own };
	}

	it("called off, resumes the run the compaction cut, once", async () => {
		const { manager, resumes, own } = await compactedInARun();
		expect(sent, "the roll took the moment").toEqual([`/${COMMAND}`]);
		expect(resumes, "nothing is resumed while the roll holds it").toEqual([]);

		await command?.handler("", commandContext(manager, "called off").ctx);
		await command?.handler("", commandContext(manager, "called off").ctx);

		expect(resumes).toEqual([RESUME_TEXT]);
		await own.get("session_shutdown")?.({}, {});
	});

	it("switched, resumes nothing here and leaves the run owed in the fresh log", async () => {
		const { manager, resumes, own } = await compactedInARun();
		const { ctx, switched } = commandContext(manager);

		await command?.handler("", ctx);

		expect(resumes).toEqual([]);
		expect(
			owesResume(switched[0]?.getBranch() ?? [], Date.now()),
			"the fresh log owes the run, for the runtime that opens it",
		).toBe(true);
		await own.get("session_shutdown")?.({}, {});
	});
});
