/**
 * When its person last wrote to a session, as its log says, and how
 * long that keeps it from parking.
 */

import { describe, expect, it } from "vitest";
import {
	heldForPerson,
	PERSON_HOLDS_MS,
	PERSON_SPOKE,
	spokeAtIn,
	spokeEntry,
} from "../../../extensions/park-workflow/spoke.ts";

const NOW = Date.parse("2026-12-05T05:00:00.000Z");
const MINUTE = 60 * 1000;
const iso = (at: number) => new Date(at).toISOString();
const spoke = (at: number, written = at) => ({
	type: "custom",
	customType: PERSON_SPOKE,
	timestamp: iso(written),
	data: spokeEntry(at),
});
const message = (at: number) => ({ type: "message", timestamp: iso(at) });

describe("when its person last wrote to a session", () => {
	it("is the latest line its log says, past whatever came after", () => {
		const log = [
			spoke(NOW - 50 * MINUTE),
			spoke(NOW - 7 * MINUTE),
			message(NOW - 6 * MINUTE),
			{ type: "custom", customType: "another", timestamp: iso(NOW) },
		];

		expect(spokeAtIn(log, NOW)).toBe(NOW - 7 * MINUTE);
	});

	it("is none where the log says none within the hour a line holds for", () => {
		expect(spokeAtIn([], NOW), "an empty log").toBeUndefined();
		expect(
			spokeAtIn([spoke(NOW - PERSON_HOLDS_MS), message(NOW)], NOW),
			"a line an hour old",
		).toBeUndefined();
		expect(
			spokeAtIn(
				[
					{ ...spoke(NOW), data: { at: "no time" } },
					{ ...spoke(NOW), data: undefined },
				],
				NOW,
			),
			"entries that say no time",
		).toBeUndefined();
	});

	it("is never after now, whatever a clock ahead wrote", () => {
		expect(spokeAtIn([spoke(NOW + MINUTE, NOW)], NOW)).toBe(NOW);
	});
});

describe("how long a line its person wrote keeps a session", () => {
	it("is its rule's own limit where they wrote nothing", () => {
		expect(heldForPerson(5 * MINUTE, NOW, undefined)).toBe(5 * MINUTE);
	});

	it("is as long as takes it an hour past their line, counted from when it last stirred", () => {
		expect(heldForPerson(5 * MINUTE, NOW, NOW), "idle since their line").toBe(
			PERSON_HOLDS_MS,
		);
		expect(
			heldForPerson(5 * MINUTE, NOW + 10 * MINUTE, NOW),
			"stirred ten minutes after it",
		).toBe(50 * MINUTE);
	});

	it("is its rule's limit once that outlasts the hour", () => {
		expect(heldForPerson(5 * MINUTE, NOW + 58 * MINUTE, NOW)).toBe(5 * MINUTE);
		expect(heldForPerson(5 * MINUTE, NOW + 3 * PERSON_HOLDS_MS, NOW)).toBe(
			5 * MINUTE,
		);
	});
});
