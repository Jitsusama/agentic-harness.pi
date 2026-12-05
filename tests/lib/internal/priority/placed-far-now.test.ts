/**
 * What a guard is told of where elsewhere places a kind of job: asked
 * for each call, sharing only the ask one call's handlers make within
 * seconds of each other, and nothing where elsewhere gave no answer.
 */

import { describe, expect, it } from "vitest";
import {
	placedFarKnown,
	placedFarNow,
} from "../../../../lib/internal/priority/send.ts";

/** Elsewhere answering each ask in turn, and how often it was asked. */
function elsewhere(...answers: (boolean | undefined)[]) {
	let asks = 0;
	const ask = async () => {
		asks += 1;
		return answers[Math.min(asks, answers.length) - 1];
	};
	return { ask, asks: () => asks };
}

const NOW = Date.UTC(2026, 11, 5, 3);

describe("where elsewhere places a kind, for a guard", () => {
	it("is asked again for a later call, and says what elsewhere says then", async () => {
		const { ask, asks } = elsewhere(true, false);

		expect(
			await placedFarNow("asked-again", "Q", ask, NOW),
			"elsewhere places it far when first asked",
		).toBe(true);
		expect(
			await placedFarNow("asked-again", "Q", ask, NOW + 6_000),
			"six seconds on, elsewhere is asked again and now places it here",
		).toBe(false);
		expect(asks()).toBe(2);
	});

	it("shares the ask one call's handlers make within five seconds", async () => {
		const { ask, asks } = elsewhere(true, false);

		const [first, second] = await Promise.all([
			placedFarNow("one-call", "Q", ask, NOW),
			placedFarNow("one-call", "Q", ask, NOW + 4_000),
		]);

		expect([first, second]).toEqual([true, true]);
		expect(asks(), "asked once for the two").toBe(1);
	});

	it("says nothing where elsewhere gave no answer, and asks again straight after", async () => {
		const { ask, asks } = elsewhere(undefined, true);

		expect(await placedFarNow("no-answer", "Q", ask, NOW)).toBeUndefined();
		expect(
			await placedFarNow("no-answer", "Q", ask, NOW + 6_000),
			"the non-answer is not kept as an answer",
		).toBe(true);
		expect(asks()).toBe(2);
	});

	it("asks by quest and kind, so one quest's answer is never another's", async () => {
		const far = elsewhere(true);
		const here = elsewhere(false);

		expect(
			[
				await placedFarNow("by-quest", "Q1", far.ask, NOW),
				await placedFarNow("by-quest", "Q2", here.ask, NOW),
			],
			"far for the first quest, here for the second",
		).toEqual([true, false]);
	});

	it("leaves the queue its answer, which reads no answer as here", async () => {
		const none = elsewhere(undefined);
		await placedFarNow("for-the-queue", "Q", none.ask, Date.now());

		expect(
			placedFarKnown("for-the-queue", Date.now(), async () => true, "Q"),
			"the queue holds a run of a kind elsewhere said nothing of",
		).toBe(false);
	});
});
