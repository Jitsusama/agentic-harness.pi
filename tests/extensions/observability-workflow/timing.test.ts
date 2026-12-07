/**
 * Each model call's timing and each typed message, kept in the session's
 * log as entries the model is never sent.
 */

import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	CALL_ENTRY,
	START_PROMPT_ENTRY,
	TYPED_ENTRY,
	timeCalls,
} from "../../../extensions/observability-workflow/timing.ts";
import {
	type Host,
	installHost,
	releaseSession,
	withSession,
} from "../../../lib/core/session/index.ts";
import {
	firstPromptHandedOn,
	noteFirstPrompt,
	runStarted,
} from "../../../lib/internal/session/first-prompt.ts";
import {
	type Entry,
	keptView,
} from "../../../lib/internal/session/rollover.ts";

type Handler = (event: unknown, ctx: unknown) => Promise<unknown>;

/** The context pi hands each hook: conversation "a"'s. */
const CTX = { sessionManager: { getSessionId: () => "a" } };

/**
 * Just pi's events and appendEntry, with every entry appended, in a
 * process started with `argv` after its program's name, or with what
 * this process itself was started with.
 */
function stub(argv: readonly string[] | "the process's own" = []) {
	const handlers = new Map<string, Handler[]>();
	const entries: { type: string; data: unknown }[] = [];
	const pi = {
		on(event: string, handler: Handler) {
			handlers.set(event, [...(handlers.get(event) ?? []), handler]);
		},
		appendEntry(type: string, data: unknown) {
			entries.push({ type, data });
		},
	};
	const fire = async (event: string, data: unknown) => {
		const answers: unknown[] = [];
		for (const handler of handlers.get(event) ?? [])
			answers.push(await handler(data, CTX));
		return answers;
	};
	if (argv === "the process's own") timeCalls(pi as unknown as ExtensionAPI);
	else timeCalls(pi as unknown as ExtensionAPI, argv);
	return { entries, fire };
}

/** An assistant message as pi finishes one. */
function assistant(
	timestamp: number,
	extra: Partial<AssistantMessage> = {},
): AssistantMessage {
	return {
		role: "assistant",
		content: [{ type: "text", text: "Done." }],
		api: "anthropic-messages",
		provider: "anthropic",
		model: "claude",
		usage: {
			input: 0,
			output: 0,
			cacheRead: 0,
			cacheWrite: 0,
			totalTokens: 0,
			cost: {
				input: 0,
				output: 0,
				cacheRead: 0,
				cacheWrite: 0,
				total: 0,
			},
		},
		stopReason: "stop",
		timestamp,
		...extra,
	};
}

const launched = process.argv;

beforeEach(() => {
	// What a start's prompts have passed, and whether a run has started,
	// are kept for the process: each case begins as a pi just started.
	for (const kept of [
		"agentic-harness.pi/first-prompt",
		"agentic-harness.pi/start-prompts-left",
	]) {
		delete (globalThis as Record<symbol, unknown>)[Symbol.for(kept)];
	}
});

afterEach(() => {
	process.argv = launched;
	vi.useRealTimers();
});

// 7QEY1S, 12 November: the log says when a call's request started and
// how long it ran, but not when its first token came, nor which user
// messages were typed.
describe("a model call's timing in the log", () => {
	it("says how long the harness took to ask, and the first token and whole call took", async () => {
		vi.useFakeTimers({ now: new Date("2026-11-12T07:00:00.000Z") });
		const { entries, fire } = stub();

		await fire("turn_start", { type: "turn_start" });
		const asked = Date.now() + 120;
		vi.setSystemTime(asked + 900);
		const streaming = { role: "assistant" };
		await fire("message_update", { message: streaming });
		vi.setSystemTime(asked + 1500);
		await fire("message_update", { message: streaming });
		await fire("message_end", {
			message: assistant(asked, { durationMs: 4200 }),
		});

		expect(entries, "one entry, naming the call by its request").toEqual([
			{
				type: CALL_ENTRY,
				data: {
					v: 1,
					of: asked,
					turnAt: "2026-11-12T07:00:00.000Z",
					preparedMs: 120,
					firstTokenMs: 900,
					durationMs: 4200,
					stopReason: "stop",
				},
			},
		]);
	});

	it("times each call of a turn once, and leaves out what it never saw", async () => {
		const { entries, fire } = stub();

		await fire("message_end", { message: assistant(Date.now()) });
		await fire("turn_start", { type: "turn_start" });
		await fire("message_end", { message: { role: "user", content: "hi" } });
		await fire("message_end", { message: assistant(Date.now()) });
		await fire("message_end", { message: assistant(Date.now()) });

		expect(entries.length, "only the call its turn began").toBe(1);
		expect(entries[0]?.data, "no first token, no duration").not.toHaveProperty(
			"firstTokenMs",
		);
		expect(
			entries[0]?.data,
			"no duration pi didn't measure",
		).not.toHaveProperty("durationMs");
	});
});

describe("a typed message in the log", () => {
	it("marks what the person typed, with how it was queued, and never an extension's", async () => {
		vi.useFakeTimers({ now: new Date("2026-11-12T07:05:00.000Z") });
		const { entries, fire } = stub();

		const answers = [
			...(await fire("input", {
				type: "input",
				text: "keep it",
				source: "interactive",
			})),
			...(await fire("input", {
				type: "input",
				text: "and shorter",
				source: "interactive",
				streamingBehavior: "steer",
			})),
			...(await fire("input", {
				type: "input",
				text: "[From the mesh]",
				source: "extension",
			})),
		];

		expect(entries, "two typed, the extension's left out").toEqual([
			{
				type: TYPED_ENTRY,
				data: {
					v: 1,
					at: "2026-11-12T07:05:00.000Z",
					source: "interactive",
					chars: 7,
				},
			},
			{
				type: TYPED_ENTRY,
				data: {
					v: 1,
					at: "2026-11-12T07:05:00.000Z",
					source: "interactive",
					queued: "steer",
					chars: 11,
				},
			},
		]);
		expect(answers, "every message goes on as typed").toEqual([
			{ action: "continue" },
			{ action: "continue" },
			{ action: "continue" },
		]);
	});
});

// On 7 December 14 of 19 typed marks on one room, and 33 of 1,566 on a
// home machine, sat on a session's opening prompt, which a program had
// passed as it started the process: pi sends that prompt as it sends a
// typed line. Read as the person's word, they were not his.
describe("a prompt passed as the process started", () => {
	const at = "2026-12-07T20:30:00.000Z";
	/** An idle line from the terminal, as pi sends a start's prompt too. */
	const line = (text: string, queued?: "steer" | "followUp") => ({
		type: "input",
		text,
		source: "interactive",
		...(queued ? { streamingBehavior: queued } : {}),
	});
	const started = (chars: number) => ({
		type: START_PROMPT_ENTRY,
		data: { v: 1, at, chars },
	});
	const typed = (chars: number, queued?: "steer" | "followUp") => ({
		type: TYPED_ENTRY,
		data: {
			v: 1,
			at,
			source: "interactive",
			...(queued ? { queued } : {}),
			chars,
		},
	});

	it("is marked as the start's, not as typed, and what is typed after is typed", async () => {
		vi.useFakeTimers({ now: new Date(at) });
		const { entries, fire } = stub(["--name", "a seat", "do the work"]);

		const answers = [
			...(await fire("input", line("do the work"))),
			...(await fire("input", line("keep it"))),
		];

		expect(entries).toEqual([started(11), typed(7)]);
		expect(answers, "both go on as sent").toEqual([
			{ action: "continue" },
			{ action: "continue" },
		]);
	});

	it("is marked for each prompt passed, each once", async () => {
		vi.useFakeTimers({ now: new Date(at) });
		const { entries, fire } = stub(["do the work", "then say so"]);

		await fire("input", line("do the work"));
		await fire("input", line("then say so"));
		await fire("input", line("do the work"));

		expect(entries).toEqual([started(11), started(11), typed(11)]);
	});

	it("is looked for no more once the person has typed a line of their own", async () => {
		vi.useFakeTimers({ now: new Date(at) });
		const { entries, fire } = stub(["do the work", "then say so"]);

		await fire("input", line("do the work"));
		await fire("input", line("hello"));
		await fire("input", line("then say so"));

		expect(entries).toEqual([started(11), typed(5), typed(11)]);
	});

	it("is the first line pi sends on, whatever a file's text made of its words, and each one after it", async () => {
		vi.useFakeTimers({ now: new Date(at) });
		const { entries, fire } = stub(["@brief.md", "do the work", "then say so"]);

		await fire("input", line("The brief.\ndo the work"));
		await fire("input", line("then say so"));
		await fire("input", line("then say so"));

		expect(entries).toEqual([started(22), started(11), typed(11)]);
	});

	it("is a file's text passed alone, which no word of the command line matches", async () => {
		vi.useFakeTimers({ now: new Date(at) });
		const { entries, fire } = stub(["@brief.md"]);

		await fire("input", line("The brief."));
		await fire("input", line("go on"));

		expect(entries).toEqual([started(10), typed(5)]);
	});

	it("is read as pi reads its command line, so a flag's value is no prompt", async () => {
		vi.useFakeTimers({ now: new Date(at) });
		const { entries, fire } = stub(["--name", "a seat", "do the work"]);

		await fire("input", line("do the work"));
		await fire("input", line("a seat"));

		expect(entries).toEqual([started(11), typed(6)]);
	});

	it("is read from the process's own command line where none is given", async () => {
		vi.useFakeTimers({ now: new Date(at) });
		process.argv = [...launched.slice(0, 2), "do the work"];
		const { entries, fire } = stub("the process's own");

		await fire("input", line("do the work"));
		await fire("input", line("keep it"));

		expect(entries).toEqual([started(11), typed(7)]);
	});

	it("is not looked for again by a reload, which loads this anew in the same process", async () => {
		vi.useFakeTimers({ now: new Date(at) });
		const first = stub(["do the work"]);
		await first.fire("input", line("do the work"));

		const again = stub(["do the work"]);
		await again.fire("input", line("do the work"));

		expect([...first.entries, ...again.entries]).toEqual([
			started(11),
			typed(11),
		]);
	});

	it("is none where this is first loaded once a run has started, as by a reload onto it", async () => {
		vi.useFakeTimers({ now: new Date(at) });
		runStarted();
		const { entries, fire } = stub(["do the work"]);

		await fire("input", line("do the work"));

		expect(entries).toEqual([typed(11)]);
	});

	it("is still to come after a line from elsewhere, or one queued, in other words", async () => {
		vi.useFakeTimers({ now: new Date(at) });
		const { entries, fire } = stub(["do the work", "then say so"]);

		await fire("input", line("do the work"));
		await fire("input", { type: "input", text: "hello", source: "rpc" });
		await fire("input", line("wait", "followUp"));
		await fire("input", line("then say so"));

		expect(entries).toEqual([
			started(11),
			{ type: TYPED_ENTRY, data: { v: 1, at, source: "rpc", chars: 5 } },
			typed(4, "followUp"),
			started(11),
		]);
	});

	it("is never a line queued under a run, which leaves the start's still to come", async () => {
		vi.useFakeTimers({ now: new Date(at) });
		const { entries, fire } = stub(["do the work", "then say so"]);

		await fire("input", line("do the work"));
		await fire("input", line("then say so", "steer"));
		await fire("input", line("then say so"));

		expect(entries).toEqual([started(11), typed(11, "steer"), started(11)]);
	});

	it("is never what a client sent over RPC in the same words", async () => {
		vi.useFakeTimers({ now: new Date(at) });
		const { entries, fire } = stub(["do the work"]);

		await fire("input", { type: "input", text: "do the work", source: "rpc" });
		await fire("input", line("do the work"));

		expect(entries).toEqual([
			{
				type: TYPED_ENTRY,
				data: { v: 1, at, source: "rpc", chars: 11 },
			},
			started(11),
		]);
	});

	// A host is one process for many conversations, so its command line
	// is no conversation's: it hands each its first words itself, over
	// RPC and queued behind whatever run the conversation carried.
	describe("in a hosted conversation", () => {
		let removeHost: () => void;
		const words = (text: string) => ({
			type: "input",
			text,
			source: "rpc",
			streamingBehavior: "followUp",
		});
		const sent = (chars: number) => ({
			type: TYPED_ENTRY,
			data: { v: 1, at, source: "rpc", queued: "followUp", chars },
		});

		beforeEach(() => {
			const host: Host = {
				kind: "pi-durable",
				key: "timing-hosted",
				owner: { pid: process.pid, startedAt: 1000 },
				holds: () => "idle",
				env: () => {
					throw new Error("timing needs no environment");
				},
				hints: () => ({}),
				close: (id) => releaseSession(id),
				stamp: () => {},
			};
			removeHost = installHost(host);
		});
		afterEach(() => {
			releaseSession("a");
			removeHost();
		});

		it("is the first words its host hands on, and nothing a client sends once they are handed on", async () => {
			vi.useFakeTimers({ now: new Date(at) });
			const { entries, fire } = stub([]);

			// pi calls an input hook outside the host's wrapping of its
			// conversation, so the hook knows its conversation by its context.
			withSession("a", () => noteFirstPrompt("do the work"));
			await fire("input", words("do the work"));
			withSession("a", () => firstPromptHandedOn());
			await fire("input", words("do the work"));

			expect(entries).toEqual([started(11), sent(11)]);
		});

		it("is nothing sent to a conversation opened with no words", async () => {
			vi.useFakeTimers({ now: new Date(at) });
			const { entries, fire } = stub([]);

			withSession("a", () => noteFirstPrompt(undefined));
			await fire("input", words("hello"));

			expect(entries).toEqual([sent(5)]);
		});

		it("is never a line typed in its window, in the host's own command line's words or while first words wait", async () => {
			vi.useFakeTimers({ now: new Date(at) });
			const { entries, fire } = stub(["do the work"]);

			withSession("a", () => noteFirstPrompt("go"));
			await fire("input", line("do the work"));

			expect(entries).toEqual([typed(11)]);
		});

		it("is another conversation's first words to none but that one", async () => {
			vi.useFakeTimers({ now: new Date(at) });
			const { entries, fire } = stub([]);

			withSession("b", () => noteFirstPrompt("do the work"));
			withSession("a", () => noteFirstPrompt(undefined));
			try {
				await fire("input", words("do the work"));
			} finally {
				releaseSession("b");
			}

			expect(entries).toEqual([sent(11)]);
		});
	});
});

// Nothing in the process reads either entry back; the latency pass reads
// the log on disk. Held from before the last compaction they cost a long
// conversation 2.1 MB of its kept view (a 68 MB log, 7,068 call entries).
describe("timing entries in a kept view", () => {
	it("stay behind with the turns they time, while other state is kept", () => {
		// Loading it names all three types as staying behind, for the whole
		// process, which keptView reads when given no set of its own.
		stub();
		const at = "2026-11-12T07:00:00.000Z";
		const custom = (id: string, parentId: string, customType: string) => ({
			type: "custom",
			id,
			parentId,
			timestamp: at,
			customType,
			data: {},
		});
		const message = (id: string, parentId: string | null) => ({
			type: "message",
			id,
			parentId,
			timestamp: at,
			message: { role: "user", content: "hi", timestamp: 0 },
		});
		const branch: Entry[] = [
			message("a0000001", null),
			custom("a0000002", "a0000001", TYPED_ENTRY),
			custom("a0000003", "a0000002", CALL_ENTRY),
			custom("a0000007", "a0000003", START_PROMPT_ENTRY),
			custom("a0000004", "a0000007", "some-state"),
			message("a0000005", "a0000004"),
			{
				type: "compaction",
				id: "a0000006",
				parentId: "a0000005",
				timestamp: at,
				summary: "so far",
				firstKeptEntryId: "a0000005",
				tokensBefore: 10,
			},
		];

		const kept = keptView(branch)?.entries.map((entry) => entry.id);

		expect(kept, "the state, then the turn kept and its compaction").toEqual([
			"a0000004",
			"a0000005",
			"a0000006",
		]);
	});
});
