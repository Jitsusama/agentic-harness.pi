/**
 * A review gate nobody answers is taken back, and nothing is posted.
 *
 * A remark goes out in the person's name, so its gate waits for them.
 * Left alone it waited without end, and the session behind it stood
 * still (lib/guardian/unanswered.ts says the whole of the cure).
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	confirmBatch,
	confirmWrite,
	type GateItem,
} from "../../../../extensions/review-integration/gate.ts";
import {
	resetUnanswered,
	TAKEN_BACK_AFTER_MS,
} from "../../../../lib/guardian/unanswered.ts";
import { goAway, resetAway } from "../../../../lib/internal/away/state.ts";

/** A ctx whose panel nobody answers. */
const unanswered = {
	hasUI: true,
	ui: { setStatus: () => {}, custom: () => new Promise(() => {}) },
} as unknown as ExtensionContext;

/** Items that each carry the plain text of their own panel. */
function items(count: number): GateItem[] {
	return Array.from({ length: count }, (_, at) => ({
		label: "\u21b3",
		plain: `panel ${at + 1}: the body being sent`,
		views: [{ key: "1", label: "Reply", content: () => ["body"] }],
	}));
}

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

describe("a review gate nobody answers", () => {
	it.each([1, 3])(
		"sends none of its %i remarks after ten minutes, and says why",
		async (count) => {
			const deciding = confirmBatch(unanswered, "Post Remarks", items(count));
			await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

			const decision = await deciding;
			expect(decision).toMatchObject({
				proceed: false,
				accepted: [],
				rejected: items(count).map((_, at) => at),
			});
			expect(decision.redirect).toContain(
				"nobody answered its panel in ten minutes",
			);
		},
	);

	it("still stands a minute before that", async () => {
		// Its turn is stopped at the end, so the panel left standing
		// gives the screen back to the next case's.
		const turn = new AbortController();
		const standing = { ...unanswered, signal: turn.signal };
		let settled = false;
		const deciding = confirmBatch(standing, "Post Remarks", items(2)).then(
			(decision) => {
				settled = true;
				return decision;
			},
		);
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS - 60_000);

		expect(settled, "taken back a minute early").toBe(false);
		turn.abort();
		expect(await deciding).toMatchObject({ proceed: false });
	});

	it("is taken back at once when the session goes away", async () => {
		const deciding = confirmBatch(unanswered, "Post Remarks", items(2));
		goAway("finish the plan");

		expect(await deciding).toMatchObject({ proceed: false, accepted: [] });
	});

	it("makes no single write either", async () => {
		const deciding = confirmWrite(unanswered, "Merge Change", "merge #1");
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		expect(await deciding).toEqual({
			approved: false,
			redirect: expect.stringContaining(
				"nobody answered its panel in ten minutes",
			),
		});
	});
});
