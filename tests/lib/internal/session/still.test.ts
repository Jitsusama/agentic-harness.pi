/**
 * The still moment at a compaction's own end, as the bus carries it.
 */

import { describe, expect, it } from "vitest";
import {
	isStillMoment,
	isStillReturned,
	STILL_MOMENT,
	STILL_RETURNED,
} from "../../../../lib/internal/session/still.ts";

describe("the still moment's words", () => {
	it("are two, versioned, and not each other", () => {
		expect(STILL_MOMENT).toBe("session:still-moment:v1");
		expect(STILL_RETURNED).toBe("session:still-returned:v1");
	});

	it("carry the session whose moment it is", () => {
		expect(isStillMoment({ session: "s1" }), "a moment").toBe(true);
		expect(
			isStillMoment({ session: "s1", taken: "a rollover" }),
			"a moment taken",
		).toBe(true);
		expect(isStillReturned({ session: "s1" }), "a return").toBe(true);
	});

	it.each([undefined, null, "s1", {}, { session: 1 }, { session: "" }])(
		"are not %j",
		(data) => {
			expect(isStillMoment(data), "a moment").toBe(false);
			expect(isStillReturned(data), "a return").toBe(false);
		},
	);

	it("are no moment where what took it is not said in words", () => {
		expect(isStillMoment({ session: "s1", taken: true }), "a moment").toBe(
			false,
		);
	});
});
