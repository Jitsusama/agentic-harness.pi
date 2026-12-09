/**
 * The strip's rows: one a line said, its words in one column, its time
 * muted, cut to the width rather than wrapped.
 */

import { visibleWidth } from "@earendil-works/pi-tui";
import { describe, expect, it } from "vitest";
import {
	personZone,
	stripRows,
	timeOf,
} from "../../../extensions/standing-widget/strip.ts";
import { fakeTheme, plainTheme } from "../../lib/ui/fake-theme.ts";

/** 1 December 2026, 22:41 local, and the next day's 00:05. */
const TUESDAY = new Date(2026, 11, 1, 22, 41);
const WEDNESDAY = new Date(2026, 11, 2, 0, 5);

describe("the strip", () => {
	it("says the quest's count on the Landed row, before the session's words", () => {
		const rows = stripRows(
			{
				landed: { text: "the fence fix", at: TUESDAY.getTime() },
				now: { text: "writing the next", at: TUESDAY.getTime() },
			},
			120,
			plainTheme(),
			TUESDAY,
			undefined,
			undefined,
			{ words: "3 of 5 on main, last 21:10", at: TUESDAY.getTime() - 1 },
		);

		expect(rows).toEqual([
			"✓ Landed      22:41  3 of 5 on main, last 21:10 · the fence fix",
			"▸ Now         22:41  writing the next",
		]);
	});

	it("shows the count by itself, at its last landing, with no Landed line said", () => {
		const rows = stripRows(
			{ now: { text: "writing the next", at: WEDNESDAY.getTime() } },
			120,
			plainTheme(),
			WEDNESDAY,
			undefined,
			undefined,
			{ words: "1 of 2 on main, last Tue 22:41", at: TUESDAY.getTime() },
		);

		expect(rows).toEqual([
			"✓ Landed      Tue 22:41  1 of 2 on main, last Tue 22:41",
			"▸ Now             00:05  writing the next",
		]);
	});

	it("shows a count nothing has landed of with no time", () => {
		const rows = stripRows(
			{},
			120,
			plainTheme(),
			TUESDAY,
			undefined,
			undefined,
			{
				words: "0 of 2 on main",
			},
		);

		expect(rows).toEqual(["✓ Landed        0 of 2 on main"]);
	});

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

// A zone no machine of ours keeps, so the cases can't pass by the
// machine's own clock.
const THERE = "Asia/Tokyo";

describe("the strip in the person's zone", () => {
	it("reads a time as a clock there does", () => {
		const at = new Date("2026-12-06T13:16:00Z");

		expect(timeOf(at, at, THERE)).toBe("22:16");
	});

	it("says the weekday of a time from another day there, whatever day it is here", () => {
		// Saturday 23:00 there, and Sunday 01:00: one day by a clock in UTC.
		const said = new Date("2026-12-05T14:00:00Z");
		const now = new Date("2026-12-05T16:00:00Z");

		expect(timeOf(said, now, THERE)).toBe("Sat 23:00");
		expect(timeOf(said, said, THERE), "the same day there").toBe("23:00");
	});

	it("says the weekday as the zone has it, and midnight as 00", () => {
		// Sunday's first minute there, on a Saturday by a clock in UTC.
		const said = new Date("2026-12-05T15:00:00Z");
		const now = new Date("2026-12-07T03:00:00Z");

		expect(timeOf(said, now, THERE)).toBe("Sun 00:00");
	});

	it("says the weekday of the same day of another month or year", () => {
		const now = new Date("2026-12-06T13:00:00Z");

		expect(timeOf(new Date("2026-11-06T13:00:00Z"), now, THERE)).toBe(
			"Fri 22:00",
		);
		expect(timeOf(new Date("2025-12-06T13:00:00Z"), now, THERE)).toBe(
			"Sat 22:00",
		);
	});

	it("shows each row's time as a clock there does", () => {
		const rows = stripRows(
			{
				landed: {
					text: "the fence fix",
					at: Date.parse("2026-12-06T13:16:00Z"),
				},
			},
			120,
			plainTheme(),
			new Date("2026-12-06T13:20:00Z"),
			undefined,
			THERE,
		);

		expect(rows).toEqual(["✓ Landed      22:16  the fence fix"]);
	});

	it("draws a row whose time no clock can read", () => {
		// A number no date holds, as a kept line's may be.
		const rows = stripRows(
			{ landed: { text: "the fence fix", at: 9e15 } },
			120,
			plainTheme(),
			TUESDAY,
			undefined,
			THERE,
		);

		expect(rows).toEqual(["✓ Landed      --:--  the fence fix"]);
		expect(timeOf(TUESDAY, new Date(Number.NaN))).toBe("--:--");
	});
});

describe("the person's zone a session's start names", () => {
	it("is the zone named, less the space around it", () => {
		expect(personZone({ PI_PERSON_ZONE: "Asia/Tokyo" })).toBe("Asia/Tokyo");
		expect(personZone({ PI_PERSON_ZONE: " Asia/Tokyo\n" })).toBe("Asia/Tokyo");
	});

	it("is none where the name is no zone, or none is named", () => {
		for (const env of [
			{ PI_PERSON_ZONE: "Nowhere/Never" },
			{ PI_PERSON_ZONE: " " },
			{ PI_PERSON_ZONE: "" },
			{},
		]) {
			expect(personZone(env), JSON.stringify(env)).toBeUndefined();
		}
	});
});
