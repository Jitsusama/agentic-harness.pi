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
		expect(
			saysAnything(after),
			"a standing with a landed line says something",
		).toBe(true);
		expect(saysAnything({}), "an empty standing says nothing").toBe(false);
	});

	// Council 000072, E: the words are drawn on Joel's screen.
	it("reads an escape, a bell, or a bidi or zero-width mark as a space", () => {
		const after = standingAfter(
			{},
			{
				landed: "red\u001b[31m here\u0007",
				now: "a\u202ebc\u200bd",
				waitingOn: "\u001b\u200b",
			},
			7,
		);

		expect(after).toEqual({
			landed: { text: "red [31m here", at: 7 },
			now: { text: "a bc d", at: 7 },
		});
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

	// Council 000059, D.
	it("is none where the latest entry is cleared or unreadable, whatever an older one says", () => {
		const older = kept({ now: { text: "older", at: 1 } });

		expect(standingOf([older, kept({})]), "cleared").toEqual({});
		expect(standingOf([older, kept(null)]), "unreadable").toBeUndefined();
		expect(
			standingOf([older, kept({ now: { text: "\u0007 ", at: 2 } })]),
			"a line that reads as nothing",
		).toEqual({});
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
		expect(
			standingOf([kept({ now: { text: "one\u001b]0;two\u0007", at: 3 } })]),
			"an escape kept by hand, held to one row",
		).toEqual({ now: { text: "one ]0;two", at: 3 } });
		expect(standingOf([kept(null)])).toBeUndefined();
		expect(standingOf([{ type: "message" }])).toBeUndefined();
	});
});
