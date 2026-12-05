/**
 * The strip's rows: one a line said, its words in one column, its time
 * muted, cut to the width rather than wrapped.
 */

import { visibleWidth } from "@earendil-works/pi-tui";
import { describe, expect, it } from "vitest";
import {
	stripRows,
	timeOf,
} from "../../../extensions/standing-widget/strip.ts";
import { fakeTheme, plainTheme } from "../../lib/ui/fake-theme.ts";

/** 1 December 2026, 22:41 local, and the next day's 00:05. */
const TUESDAY = new Date(2026, 11, 1, 22, 41);
const WEDNESDAY = new Date(2026, 11, 2, 0, 5);

describe("the strip", () => {
	it("shows a row a line said, in order, with the words in one column", () => {
		const rows = stripRows(
			{
				waitingOn: { text: "a review of the fix", at: TUESDAY.getTime() },
				landed: { text: "the fence fix", at: TUESDAY.getTime() },
			},
			120,
			plainTheme(),
			TUESDAY,
		);

		expect(rows).toEqual([
			"✓ Landed      22:41  the fence fix",
			"◷ Waiting on  22:41  a review of the fix",
		]);
	});

	it("says how many turns ago the Now line was said, before its words", () => {
		const rows = stripRows(
			{
				landed: { text: "the fence fix", at: TUESDAY.getTime() },
				now: { text: "the next change", at: TUESDAY.getTime() },
			},
			120,
			plainTheme(),
			TUESDAY,
			"31 turns ago",
		);

		expect(rows).toEqual([
			"✓ Landed      22:41  the fence fix",
			"▸ Now         22:41  31 turns ago: the next change",
		]);
	});

	it("keeps the turns said at a narrow width, in the warning colour, and cuts the words", () => {
		const standing = {
			now: {
				text: "the next change, which is a long one",
				at: TUESDAY.getTime(),
			},
		};

		const [plain] = stripRows(
			standing,
			40,
			plainTheme(),
			TUESDAY,
			"31 turns ago",
		);
		const [coloured] = stripRows(
			standing,
			// The stand-in theme's tags take width a terminal's colours don't.
			200,
			fakeTheme(),
			TUESDAY,
			"31 turns ago",
		);

		expect(plain).toMatch(/^▸ Now {9}22:41 {2}31 turns ago: th/);
		expect(visibleWidth(plain ?? ""), "cut to the width").toBeLessThanOrEqual(
			40,
		);
		expect(coloured).toContain(fakeTheme().fg("warning", "31 turns ago:"));
	});

	it("adds no row for a Now line nobody said, whatever work went by", () => {
		expect(
			stripRows(
				{ landed: { text: "the fence fix", at: TUESDAY.getTime() } },
				120,
				plainTheme(),
				TUESDAY,
				"31 turns ago",
			),
		).toEqual(["✓ Landed      22:41  the fence fix"]);
	});

	it("says the weekday of a time from another day, keeping the times aligned", () => {
		const rows = stripRows(
			{
				landed: { text: "yesterday's", at: TUESDAY.getTime() },
				now: { text: "today's", at: WEDNESDAY.getTime() },
			},
			120,
			plainTheme(),
			WEDNESDAY,
		);

		expect(rows).toEqual([
			"✓ Landed      Tue 22:41  yesterday's",
			"▸ Now             00:05  today's",
		]);
	});

	it("colours each name by its kind and mutes its time", () => {
		const [row] = stripRows(
			{ now: { text: "the strip", at: TUESDAY.getTime() } },
			120,
			fakeTheme(),
			TUESDAY,
		);

		expect(row).toContain("<accent>▸ Now       </accent>");
		expect(row).toContain("<muted>22:41</muted>");
	});

	it("cuts a long line to the width rather than wrapping it", () => {
		const rows = stripRows(
			{ now: { text: "word ".repeat(40), at: TUESDAY.getTime() } },
			40,
			plainTheme(),
			TUESDAY,
		);

		expect(rows).toHaveLength(1);
		expect(visibleWidth(rows[0] ?? "")).toBeLessThanOrEqual(40);
	});

	it("shows nothing for a standing that says nothing", () => {
		expect(stripRows({}, 80, plainTheme(), TUESDAY)).toEqual([]);
	});

	it("reads a time against today", () => {
		expect(timeOf(TUESDAY, TUESDAY)).toBe("22:41");
		expect(timeOf(TUESDAY, WEDNESDAY)).toBe("Tue 22:41");
	});
});
