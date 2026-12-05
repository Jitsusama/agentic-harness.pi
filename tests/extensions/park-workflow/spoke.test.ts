/**
 * When its person last wrote to a session, as its log says, and how
 * long that keeps it from parking.
 */

import { describe, expect, it } from "vitest";
import {
	judgedEntry,
	PERSON_HOLDS_MS,
	PERSON_SPOKE,
	spokeAtIn,
	spokeEntry,
	wroteLately,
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
const judged = (at: number) => ({
	type: "custom",
	customType: PERSON_SPOKE,
	timestamp: iso(at),
	data: judgedEntry(at),
});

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

	it("is the latest time written, not the entry logged last", () => {
		// Words sent from the launcher to a parked session are logged as
		// it wakes, after a line typed since.
		const log = [
			spoke(NOW - 3 * MINUTE),
			spoke(NOW - 40 * MINUTE, NOW - 2 * MINUTE),
		];

		expect(spokeAtIn(log, NOW)).toBe(NOW - 3 * MINUTE);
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

	it("is none once a park has judged it, until a line written since", () => {
		const parked = [
			spoke(NOW - 20 * MINUTE),
			judged(NOW - 10 * MINUTE),
			message(NOW - MINUTE),
		];

		expect(spokeAtIn(parked, NOW), "judged").toBeUndefined();
		expect(
			spokeAtIn([...parked, spoke(NOW - MINUTE)], NOW),
			"a line since",
		).toBe(NOW - MINUTE);
		expect(judgedEntry(NOW - 10 * MINUTE), "what the log holds").toEqual({
			ended: iso(NOW - 10 * MINUTE),
		});
	});

	it("is none where an entry's own time can't be read, since nothing says how old it is", () => {
		expect(
			spokeAtIn(
				[
					{ ...spoke(NOW - MINUTE), timestamp: undefined },
					{ ...spoke(NOW - MINUTE), timestamp: "no time" },
				],
				NOW,
			),
		).toBeUndefined();
	});

	it("is never after its entry was logged, whatever a clock ahead wrote", () => {
		expect(spokeAtIn([spoke(NOW + MINUTE, NOW)], NOW), "logged now").toBe(NOW);
		expect(
			spokeAtIn([spoke(NOW + 90 * MINUTE, NOW - 30 * MINUTE)], NOW),
			"logged half an hour ago, it lapses half an hour from now",
		).toBe(NOW - 30 * MINUTE);
	});
});

describe("whether its person wrote to a session lately", () => {
	it("is so for an hour past their line, and not where they wrote none", () => {
		expect(wroteLately(undefined, NOW), "no line").toBe(false);
		expect(wroteLately(NOW, NOW), "just now").toBe(true);
		expect(
			wroteLately(NOW - PERSON_HOLDS_MS + 1, NOW),
			"a moment short of the hour",
		).toBe(true);
		expect(wroteLately(NOW - PERSON_HOLDS_MS, NOW), "an hour ago").toBe(false);
	});
});
