/**
 * The gate before another session's hold is ended is taken back when
 * nobody answers, and the hold stands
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
import { confirmEnd } from "../../../extensions/mesh-workflow/end-hold.ts";
import {
	resetUnanswered,
	TAKEN_BACK_AFTER_MS,
} from "../../../lib/guardian/unanswered.ts";
import { goAway, resetAway } from "../../../lib/internal/away/state.ts";
import {
	declareGuards,
	GUARDS,
} from "../../../lib/internal/guardian/guards.ts";
import type { Message } from "../../../lib/mesh/message.ts";

/** A ctx whose panel nobody answers. */
const unanswered = {
	hasUI: true,
	ui: { setStatus: () => {}, custom: () => new Promise(() => {}) },
} as unknown as ExtensionContext;

const HOLD: Message = {
	v: 1,
	id: "01JE0000000000000000000000",
	at: "2026-12-03T20:00:00.000Z",
	from: "AAAAAA",
	to: ["#machine"],
	intent: "hold",
	text: "hold before the reboot",
	pid: 1,
};

beforeAll(() => declareGuards(GUARDS.meshEndHold));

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

describe("the gate before a hold is ended, nobody answering", () => {
	it("leaves the hold standing after ten minutes, and says why", async () => {
		const confirming = confirmEnd(unanswered, HOLD, "the reboot is done", []);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		expect(await confirming).toContain(
			"nobody answered its panel in ten minutes",
		);
	});

	it("is taken back at once when the session goes away, and held for the return", async () => {
		const confirming = confirmEnd(unanswered, HOLD, "the reboot is done", []);
		// A turn of the queue first, so the panel stands when they go.
		await vi.advanceTimersByTimeAsync(0);
		goAway("finish the plan");

		expect(await confirming).toContain("Held as #1");
	});
});
