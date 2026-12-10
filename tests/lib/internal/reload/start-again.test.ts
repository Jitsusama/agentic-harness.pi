/**
 * What answers an ask to start a seat again now, as its follower
 * leaves it for another extension to find.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
	offerStartAgain,
	type StartAgain,
	startAgainOf,
	withdrawStartAgain,
} from "../../../../lib/internal/reload/start-again.ts";

const STAYS: StartAgain = {
	now: async () => ({ leaving: false, why: "a prompt is open" }),
};

afterEach(() => withdrawStartAgain());

describe("what answers an ask to start again", () => {
	it("is nothing where no follower left one", () => {
		expect(startAgainOf()).toBeUndefined();
	});

	it("is what its follower left", async () => {
		offerStartAgain(STAYS);

		expect(await startAgainOf()?.now()).toEqual({
			leaving: false,
			why: "a prompt is open",
		});
	});

	it("is the newest left, as a reload's follower replaces the last", () => {
		const newer: StartAgain = { now: async () => ({ leaving: true }) };
		offerStartAgain(STAYS);

		offerStartAgain(newer);

		expect(startAgainOf()).toBe(newer);
	});

	it("is nothing again once its follower withdrew it", () => {
		offerStartAgain(STAYS);

		withdrawStartAgain();

		expect(startAgainOf()).toBeUndefined();
	});
});
