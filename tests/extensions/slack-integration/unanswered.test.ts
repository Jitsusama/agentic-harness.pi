/**
 * A Slack gate nobody answers is taken back, and nothing is sent
 * (lib/guardian/unanswered.ts says the whole of the cure).
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import {
	confirmReaction,
	confirmSendMessage,
} from "../../../extensions/slack-integration/confirmation.ts";
import {
	resetUnanswered,
	TAKEN_BACK_AFTER_MS,
} from "../../../lib/guardian/unanswered.ts";
import {
	goAway,
	heldCalls,
	resetAway,
} from "../../../lib/internal/away/state.ts";
import {
	declareGuards,
	GUARDS,
} from "../../../lib/internal/guardian/guards.ts";

/** A ctx whose panel nobody answers. */
const unanswered = {
	hasUI: true,
	ui: { setStatus: () => {}, custom: () => new Promise(() => {}) },
} as unknown as ExtensionContext;

beforeAll(() => declareGuards(GUARDS.slack));

beforeEach(() => {
	vi.useFakeTimers();
	resetAway();
	resetUnanswered();
});

afterEach(() => {
	vi.useRealTimers();
	resetAway();
	resetUnanswered();
});

describe("a Slack gate nobody answers", () => {
	it("sends no message after ten minutes, and says why", async () => {
		const confirming = confirmSendMessage(unanswered, "#general", "hello");
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		const result = await confirming;
		expect(result).toMatchObject({ approved: false });
		expect(result && "redirect" in result ? result.redirect : "").toContain(
			"nobody answered its panel in ten minutes",
		);
	});

	it("adds no reaction either", async () => {
		const confirming = confirmReaction(
			unanswered,
			"#general",
			"1.2",
			"eyes",
			"add",
		);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		expect(await confirming).toMatchObject({ approved: false });
	});

	it("is held for the person's return when the session goes away", async () => {
		const confirming = confirmSendMessage(unanswered, "#general", "hello");
		// A turn of the queue first, so the panel stands when they go.
		await vi.advanceTimersByTimeAsync(0);
		goAway("finish the plan");

		expect(await confirming).toMatchObject({ approved: false });
		expect(heldCalls().map((call) => call.title)).toEqual([
			"Send message to #general",
		]);
	});
});
