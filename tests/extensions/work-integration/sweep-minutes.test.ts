/**
 * What a sweep's run is held to: a few minutes for one nobody asked
 * for, and none of its own for one a person started by hand, where
 * that run can still stand down for him.
 */

import { describe, expect, it } from "vitest";
import {
	runByHand,
	SWEEP_ASKS_WITHIN_MS,
	SWEEP_JUDGES_WITHIN_MS,
	sweepMinutes,
} from "../../../extensions/work-integration/sweep-call.ts";

/** A run that has a place to look for an armed act. */
const PLACED = { XDG_RUNTIME_DIR: "/run/user/1000" };

const HELD = {
	asksWithinMs: SWEEP_ASKS_WITHIN_MS,
	judgesWithinMs: SWEEP_JUDGES_WITHIN_MS,
	othersFirstWithinMs: 60 * 1000,
};

describe("a run by hand", () => {
	it("is one whose setting holds anything but nothing or 0", () => {
		expect(runByHand({ PI_SWEEP_BY_HAND: "1" }), "set to 1").toBe(true);
		expect(runByHand({ PI_SWEEP_BY_HAND: "yes" }), "set to a word").toBe(true);
		expect(runByHand({}), "unset").toBe(false);
		expect(runByHand({ PI_SWEEP_BY_HAND: "" }), "set to nothing").toBe(false);
		expect(runByHand({ PI_SWEEP_BY_HAND: "0" }), "set to 0").toBe(false);
	});
});

describe("a run's minutes", () => {
	it("hold a run nobody asked for, which says nothing of them", () => {
		expect(sweepMinutes(PLACED, false)).toEqual({ bounds: HELD });
		expect(
			sweepMinutes({ ...PLACED, PI_SWEEP_BY_HAND: "0" }, false),
			"a run whose setting says 0",
		).toEqual({ bounds: HELD });
	});

	it("are lifted for a run by hand that can stand down, the other providers given twenty of its eighty", () => {
		// On 1 December a minute's share of an eighty-minute run left
		// 666, 489 and 688 of their folders unjudged.
		expect(sweepMinutes({ ...PLACED, PI_SWEEP_BY_HAND: "1" }, false)).toEqual({
			says: "it judges past a run's 5 minutes, as a person asked for it",
			bounds: { othersFirstWithinMs: 20 * 60 * 1000 },
		});
	});

	it("hold a run by hand that can't ask whether its person is on a call", () => {
		// The watch fails open, so the minutes were all that ended such
		// a run: on 8 December one read through two calls.
		expect(sweepMinutes({ ...PLACED, PI_SWEEP_BY_HAND: "1" }, true)).toEqual({
			says: "it keeps a run's 5 minutes, though run by hand: it can't ask whether the person is on a call",
			bounds: HELD,
		});
	});

	it("hold a run by hand that has no place to look for an armed act", () => {
		expect(sweepMinutes({ PI_SWEEP_BY_HAND: "1" }, false)).toEqual({
			says: "it keeps a run's 5 minutes, though run by hand: it has no place to look for an armed act",
			bounds: HELD,
		});
	});
});
