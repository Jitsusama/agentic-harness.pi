/**
 * The standing a call leaves, and the one a session's entries keep.
 */

import { describe, expect, it } from "vitest";
import {
	STANDING_ENTRY,
	saysAnything,
	standingAfter,
	standingOf,
} from "../../../extensions/standing-widget/standing.ts";

/** A custom entry as pi keeps one on a session's branch. */
const kept = (data: unknown) => ({
	type: "custom",
	customType: STANDING_ENTRY,
	data,
});

describe("the standing after a call", () => {
	it("stamps each line said, keeps each left out, and clears each said empty", () => {
		const before = standingAfter(
			{},
			{ landed: "the fence fix", now: "the strip", waitingOn: "a review" },
			1000,
		);

		const after = standingAfter(
			before,
			{ now: "its tests", waitingOn: "" },
			2000,
		);

		expect(after).toEqual({
			landed: { text: "the fence fix", at: 1000 },
			now: { text: "its tests", at: 2000 },
		});
	});

	it("keeps each line to one row, and words of only spaces clear it", () => {
		const after = standingAfter(
			{ now: { text: "old", at: 1 } },
			{ landed: "  two\nlines  ", now: "   " },
			5,
		);

		expect(after).toEqual({ landed: { text: "two lines", at: 5 } });
		expect(saysAnything(after)).toBe(true);
		expect(saysAnything({})).toBe(false);
	});
});

describe("the standing a session keeps", () => {
	it("is the latest entry's, so a cleared line never comes back from an older one", () => {
		const entries = [
			kept({ now: { text: "first", at: 1 } }),
			{ type: "message" },
			kept({ landed: { text: "second", at: 2 } }),
			{ type: "custom", customType: "other", data: {} },
		];

		expect(standingOf(entries)).toEqual({
			landed: { text: "second", at: 2 },
		});
	});

	it("keeps only the lines that read as lines, and is none where nothing was kept", () => {
		expect(
			standingOf([
				kept({
					landed: { text: "ok", at: 3 },
					now: { text: 4 },
					waitingOn: "loose",
				}),
			]),
		).toEqual({ landed: { text: "ok", at: 3 } });
		expect(standingOf([kept(null)])).toBeUndefined();
		expect(standingOf([{ type: "message" }])).toBeUndefined();
	});
});
