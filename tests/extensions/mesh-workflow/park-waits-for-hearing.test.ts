/**
 * A park waits for a line still being heard: between a message landing
 * and its hand-over the hearing waits on the node and the classifier,
 * and a session that parked in that window left the line untaken, with
 * nothing to wake it once its node had seen it busy since.
 */

import { describe, expect, it, vi } from "vitest";
import { PARK_ASK } from "../../../lib/internal/session/park.ts";
import { fromElsewhere, session, startSession } from "./support/mesh.ts";

/** What is said to refuse a park while a line is still being heard. */
const HEARING = "a message it heard is not handed over yet";

/** A classifier whose one answer waits until `answer` is called. */
const slow = () => {
	let answer: () => void = () => undefined;
	const asked = new Promise<void>((resolve) => {
		answer = resolve;
	});
	let calls = 0;
	return {
		answer: () => answer(),
		calls: () => calls,
		ctx: {
			modelRegistry: {
				getAvailableOfType: async () => [
					{ provider: "typesafe", id: "jev-latest" },
				],
				classify: async () => {
					calls += 1;
					await asked;
					return { stopReason: "stop", answers: { about: undefined } };
				},
			},
		},
	};
};

/** What a park asked now is refused for. */
const refusals = (
	emit: (channel: string, data: unknown) => void,
	more: object = {},
) => {
	const ask = { session, refusals: [] as string[], ...more };
	emit(PARK_ASK, ask);
	return ask.refusals;
};

describe("a park asked while a line is still being heard", () => {
	it("is refused until the line is handed over, and not after", async () => {
		const judged = slow();
		const { emit, sent } = await startSession({}, judged.ctx);
		expect(refusals(emit), "nothing heard yet").toEqual([]);

		fromElsewhere({ text: "the build queue is short again" });
		await vi.waitFor(() => expect(judged.calls()).toBe(1));

		expect(refusals(emit)).toEqual([HEARING]);

		judged.answer();
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(refusals(emit), "handed over").toEqual([]);
	});

	it("still starts again in place, since what waits is read as it starts", async () => {
		const judged = slow();
		const { emit } = await startSession({}, judged.ctx);
		fromElsewhere({ text: "the build queue is short again" });
		await vi.waitFor(() => expect(judged.calls()).toBe(1));

		expect(refusals(emit, { restart: true })).toEqual([]);
		expect(refusals(emit, { goesOn: true })).toEqual([]);
		judged.answer();
	});
});
