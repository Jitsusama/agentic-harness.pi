/**
 * A prompt left unanswered says its session wants its person, as an
 * approval by its title unless it says otherwise, and a question that
 * says its choices takes an answer given from away. It says so at once
 * where nobody has been at the session within the last minute, and
 * after a glance's wait where somebody has. The panel itself is stood
 * in for: what is checked is what the prompt says while it waits.
 */

import {
	createEventBus,
	type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	goAway,
	resetAway,
	sawTyping,
} from "../../../lib/internal/away/state.ts";
import {
	answerWant,
	forgetWants,
	onWants,
	sessionWants,
	WANT_AFTER_MS,
	type WantEvent,
	wantId,
} from "../../../lib/internal/session/wants.ts";
import { watchKeys } from "../../../lib/ui/dock.ts";
import { promptSingle, promptTabbed } from "../../../lib/ui/panel.ts";
import type { AnsweredElsewhere } from "../../../lib/ui/prompt/prompt-single.ts";
import { FOCUS_IN, FOCUS_OUT } from "../../../lib/ui/terminal-reports.ts";

const { answers, shown } = vi.hoisted(() => {
	const answers = {
		resolve: (_: unknown) => {},
		verdict: (): string | undefined => undefined,
	};
	// Comes down as the real panel does once answered from elsewhere.
	const shown = (_ctx: unknown, _config: unknown, away?: AnsweredElsewhere) =>
		new Promise((resolve) => {
			answers.resolve = resolve;
			answers.verdict = () => away?.verdict();
			away?.signal.addEventListener("abort", () => resolve(null));
		});
	return { answers, shown };
});
vi.mock("../../../lib/ui/prompt/prompt-single.ts", () => ({
	showSinglePrompt: shown,
	elsewhereVerdict: () => "Picked, from outside this window",
}));
vi.mock("../../../lib/ui/prompt/prompt-tabbed.ts", () => ({
	showTabbedPrompt: shown,
}));

const ctx = { hasUI: true } as unknown as ExtensionContext;
const CHOICES = [
	{ label: "Keep it", value: "keep" },
	{ label: "Roll it back", value: "back" },
	{ label: "Type something...", value: "__other__", opensEditor: true },
];
const ASK = {
	choices: [
		{ value: "keep", label: "Keep it" },
		{ value: "back", label: "Roll it back" },
	],
	allowOther: true,
};
const content = () => [];
const WHOLE = "1. Keep the cache?\n2. Which?";
let heard: WantEvent[] = [];

/** The id of the first want said, as the launcher would name it. */
function firstWant(): string {
	const first = heard[0];
	return first && "since" in first ? wantId(first.kind, first.since) : "";
}

/** A window whose input reaches the returned `send`. */
function watched() {
	let listener: ((data: string) => unknown) | undefined;
	const window = {
		hasUI: true,
		mode: "tui",
		ui: {
			onTerminalInput: (handler: (data: string) => unknown) => {
				listener = handler;
				return () => {
					listener = undefined;
				};
			},
		},
	} as unknown as ExtensionContext;
	const stop = watchKeys(window);
	return { send: (data: string) => listener?.(data), stop };
}

/** Each case's own hour, so a key in one is long past in the next. */
const FIRST_HOUR = Date.UTC(2026, 11, 12, 7);
let hours = 0;

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(FIRST_HOUR + hours * 3_600_000);
	hours += 1;
	resetAway();
	forgetWants();
	const bus = createEventBus();
	heard = [];
	onWants(bus, (want) => heard.push(want));
	sessionWants().bind(bus);
});

afterEach(() => {
	vi.useRealTimers();
	resetAway();
	forgetWants();
});

describe("a prompt waited on", () => {
	it("wants an approval by its title until answered", async () => {
		const answer = promptSingle(ctx, {
			title: "Open PR #1",
			content,
			actions: [],
		});
		vi.advanceTimersByTime(WANT_AFTER_MS);
		answers.resolve(null);
		await answer;

		expect(heard.map((w) => [w.kind, w.said])).toEqual([
			["approval", "Open PR #1"],
			["approval", null],
		]);
	});

	it("wants what it says it waits for, a question asked through tabs too", async () => {
		const answer = promptTabbed(ctx, {
			items: [],
			want: { kind: "question", said: "2 questions: Which?" },
		});
		vi.advanceTimersByTime(WANT_AFTER_MS);
		answers.resolve(null);
		await answer;

		expect(heard.map((w) => [w.kind, w.said])).toEqual([
			["question", "2 questions: Which?"],
			["question", null],
		]);
	});

	it("takes a choice given from away as picked, and says so in its record", async () => {
		const answer = promptSingle(ctx, {
			content,
			options: CHOICES,
			want: { kind: "question", said: "Keep the bar?", ask: ASK },
		});
		vi.advanceTimersByTime(WANT_AFTER_MS);
		const id = firstWant();

		expect(heard[0], "the want says its choices").toMatchObject({ ask: ASK });
		expect(answers.verdict(), "no record before an answer").toBeUndefined();
		expect(answerWant(id, { value: "back" }), "the panel takes it").toBe(true);
		await expect(answer, "answered as if picked").resolves.toEqual({
			type: "option",
			value: "back",
		});
		expect(answers.verdict(), "its record says where").toBe(
			"Picked, from outside this window",
		);
		expect(heard.at(-1), "the want ends").toEqual({
			kind: "question",
			said: null,
		});
		expect(answerWant(id, { value: "keep" }), "answered once").toBe(false);
	});

	it("takes words given from away as typed into the option that opens an editor", async () => {
		const answer = promptSingle(ctx, {
			content,
			options: CHOICES,
			want: { kind: "question", said: "Keep the bar?", ask: ASK },
		});
		vi.advanceTimersByTime(WANT_AFTER_MS);
		const id = firstWant();

		expect(answerWant(id, { other: "Shorter" }), "the panel takes it").toBe(
			true,
		);
		await expect(answer, "answered as if typed").resolves.toEqual({
			type: "option",
			value: "__other__",
			editorText: "Shorter",
		});
	});

	it("takes nothing from away when it says no choices", async () => {
		const answer = promptSingle(ctx, {
			content,
			options: CHOICES,
			want: { kind: "question", said: "Keep the bar?" },
		});
		vi.advanceTimersByTime(WANT_AFTER_MS);
		const id = firstWant();

		expect(heard[0], "the want says no choices").not.toHaveProperty("ask");
		expect(answerWant(id, { value: "back" }), "nothing takes it").toBe(false);
		answers.resolve(null);
		await answer;
	});

	// This pins the prompts' half of a contract whose other half lives in
	// each gate: one built on these prompts reads a null with no screen as no
	// one asked, and tells the model so (`unattendedRefusal`), as
	// `makeDefaultWrap` does (its "says no one was asked" test in
	// tests/lib/mcp/frontend/defaults.test.ts) and the tool gateway's write
	// gate does in its own package. A want said here could be answered from
	// the launcher, and a No given there would reach the model as no one
	// being at the session.
	const headless = { hasUI: false } as unknown as ExtensionContext;
	it.each([
		[
			"a single prompt",
			() =>
				promptSingle(headless, {
					title: "Run delete_branch",
					content,
					options: CHOICES,
					want: { kind: "approval", said: "Run it?", ask: ASK },
				}),
		],
		[
			"a single prompt that asks nothing elsewhere",
			() =>
				promptSingle(headless, {
					title: "Run delete_branch",
					content,
					options: CHOICES,
					want: { kind: "approval", said: "Run it?" },
				}),
		],
		[
			"a tabbed prompt",
			() =>
				promptTabbed(headless, {
					items: [],
					want: { kind: "question", said: "2 questions: Which?" },
				}),
		],
	])(
		"wants nothing and answers nothing in %s with no screen",
		async (_, ask) => {
			const answer = ask();
			vi.advanceTimersByTime(WANT_AFTER_MS);

			// Before the answer is awaited, so a prompt shown by mistake fails
			// here, on what it said, rather than waiting out the test's time.
			expect(heard, "no want reaches the launcher").toEqual([]);
			answers.resolve("shown");
			expect(await answer, "nothing is shown to answer").toBeNull();
		},
	);

	it.each([
		[
			"a single prompt",
			() =>
				promptSingle(ctx, {
					content,
					actions: [],
					want: { kind: "question", said: "Which?", asked: WHOLE },
				}),
		],
		[
			"a single prompt that asks elsewhere too",
			() =>
				promptSingle(ctx, {
					content,
					options: CHOICES,
					want: { kind: "question", said: "Which?", ask: ASK, asked: WHOLE },
				}),
		],
		[
			"a tabbed prompt",
			() =>
				promptTabbed(ctx, {
					items: [],
					want: { kind: "question", said: "Which?", asked: WHOLE },
				}),
		],
	])("says the whole of what it asks in %s", async (_, ask) => {
		const answer = ask();
		vi.advanceTimersByTime(WANT_AFTER_MS);
		answers.resolve(null);
		await answer;

		expect(heard[0]).toMatchObject({ said: "Which?", asked: WHOLE });
	});

	it("wants nothing when answered before the wait counts", async () => {
		const answer = promptSingle(ctx, { content, actions: [] });
		vi.advanceTimersByTime(WANT_AFTER_MS - 1);
		answers.resolve(null);
		await answer;
		vi.advanceTimersByTime(WANT_AFTER_MS);

		expect(heard).toEqual([]);
	});
});

describe("how soon a prompt counts as a want", () => {
	/** The wants said once `ms` have passed since `ask` was put. */
	async function saidAfter(
		ms: number,
		ask: () => Promise<unknown> = single,
	): Promise<unknown[]> {
		const answer = ask();
		vi.advanceTimersByTime(ms);
		const said = heard.map((want) => want.said);
		answers.resolve(null);
		await answer;
		return said;
	}
	const single = () => promptSingle(ctx, { title: "Open PR #1", content });
	const tabbed = () =>
		promptTabbed(ctx, {
			items: [],
			want: { kind: "question", said: "Which?" },
		});
	const choices = () =>
		promptSingle(ctx, {
			content,
			options: CHOICES,
			want: { kind: "question", said: "Keep the bar?", ask: ASK },
		});

	const ASKS = [
		["a single prompt", single, "Open PR #1"],
		["a tabbed prompt", tabbed, "Which?"],
		["a prompt that says its choices", choices, "Keep the bar?"],
	] as const;
	const CLICK = "\x1b[<0;10;5M";

	it.each(ASKS)(
		"is at once for %s whose watched window nobody is at",
		async (_, ask, said) => {
			const { stop } = watched();

			expect(await saidAfter(0, ask)).toEqual([said]);
			stop();
		},
	);

	it.each(ASKS)(
		"waits a glance for %s with somebody at the window",
		async (_, ask, said) => {
			const { send, stop } = watched();
			send("a");

			expect(await saidAfter(WANT_AFTER_MS - 1, ask), "before").toEqual([]);
			send("b");
			expect(await saidAfter(WANT_AFTER_MS, ask), "after").toEqual([said]);
			stop();
		},
	);

	it("waits a glance where nothing watches the window: who is at it can't be told", async () => {
		expect(await saidAfter(WANT_AFTER_MS - 1), "before").toEqual([]);
		expect(await saidAfter(WANT_AFTER_MS), "after").toEqual(["Open PR #1"]);
	});

	it("waits a glance where a key came within the last minute", async () => {
		const { send, stop } = watched();
		send("a");
		vi.advanceTimersByTime(59_000);

		expect(await saidAfter(WANT_AFTER_MS - 1)).toEqual([]);
		stop();
	});

	it("waits a glance where a click came within the last minute", async () => {
		const { send, stop } = watched();
		send(CLICK);

		expect(await saidAfter(WANT_AFTER_MS - 1)).toEqual([]);
		stop();
	});

	it("is at once where the last key is a minute old and the window never said it holds focus", async () => {
		const { send, stop } = watched();
		send("a");
		vi.advanceTimersByTime(60_000);

		expect(await saidAfter(0)).toEqual(["Open PR #1"]);
		stop();
	});

	it("waits a glance where the window holds focus and a sign came within ten minutes: somebody may be reading", async () => {
		const { send, stop } = watched();
		send(FOCUS_IN);
		vi.advanceTimersByTime(599_000);

		expect(await saidAfter(WANT_AFTER_MS - 1)).toEqual([]);
		send(FOCUS_OUT);
		stop();
	});

	it("is at once where the window holds focus and no sign came for ten minutes", async () => {
		const { send, stop } = watched();
		send(FOCUS_IN);
		vi.advanceTimersByTime(600_000);

		expect(await saidAfter(0)).toEqual(["Open PR #1"]);
		send(FOCUS_OUT);
		stop();
	});

	it("is at once where focus left the window more than a minute ago", async () => {
		const { send, stop } = watched();
		send(FOCUS_IN);
		send(FOCUS_OUT);
		vi.advanceTimersByTime(60_000);

		expect(await saidAfter(0)).toEqual(["Open PR #1"]);
		stop();
	});

	it("is at once though words were said to it within the minute: they may come from a launcher", async () => {
		const { stop } = watched();
		sawTyping(new Date());

		expect(await saidAfter(0)).toEqual(["Open PR #1"]);
		stop();
	});

	it("is at once while the person is away and no sign has come", async () => {
		const { stop } = watched();
		goAway("carry on");

		expect(await saidAfter(0)).toEqual(["Open PR #1"]);
		stop();
	});

	it("goes by no key from a clock since set back", async () => {
		const { send, stop } = watched();
		send("a");
		vi.setSystemTime(Date.now() - 600_000);

		expect(await saidAfter(0)).toEqual(["Open PR #1"]);
		stop();
	});

	it("goes by a click that came after the clock was set back", async () => {
		const { send, stop } = watched();
		send("a");
		vi.setSystemTime(Date.now() - 600_000);
		send(CLICK);

		expect(await saidAfter(WANT_AFTER_MS - 1)).toEqual([]);
		stop();
	});
});
