/**
 * The footer a presence holds: what a session says of its line's
 * parts, held to the shape a reader of another program takes whole or
 * not at all, and what a reader takes of one from a presence's file.
 */

import { describe, expect, it } from "vitest";
import {
	FOOTER_PART_CHARS,
	FOOTER_RANK_MOST,
	FOOTER_SIDE_PARTS,
	footerSaid,
	footerToSay,
} from "../../../lib/mesh/presence-footer.ts";

/** `count` parts, each of `rank(at)`, named by where it stands. */
const many = (count: number, rank: (at: number) => number) =>
	Array.from({ length: count }, (_, at) => ({
		text: `p${at}`,
		rank: rank(at),
	}));

describe("the footer a session's presence says", () => {
	it("holds each side's parts in the order said, and whether pi draws the line", () => {
		const said = {
			drawn: true,
			left: [
				{ text: "~/work", rank: 0 },
				{ text: "opus", rank: 110 },
			],
			right: [
				{ text: "45.2k", rank: 10 },
				{ text: "main", rank: 80 },
			],
		};

		expect(footerToSay(said)).toEqual(said);
		expect(footerToSay({ ...said, drawn: false })).toMatchObject({
			drawn: false,
		});
	});

	it("holds a part to one line of bounded length, its cut marked", () => {
		const long = "a".repeat(FOOTER_PART_CHARS + 1);
		const fits = "b".repeat(FOOTER_PART_CHARS);

		const { left } = footerToSay({
			drawn: true,
			left: [
				{ text: " a status\nover two\r\nlines ", rank: 1 },
				{ text: long, rank: 2 },
				{ text: fits, rank: 3 },
			],
			right: [],
		});

		expect(left.map((part) => part.text)).toEqual([
			"a status over two lines",
			`${"a".repeat(FOOTER_PART_CHARS - 3)}...`,
			fits,
		]);
		expect([...(left[1]?.text ?? "")]).toHaveLength(FOOTER_PART_CHARS);
	});

	it("cuts by whole characters, never through one", () => {
		const { left } = footerToSay({
			drawn: true,
			left: [{ text: "🌲".repeat(FOOTER_PART_CHARS + 5), rank: 1 }],
			right: [],
		});

		expect(left[0]?.text).toBe(`${"🌲".repeat(FOOTER_PART_CHARS - 3)}...`);
	});

	it("keeps a credential out of a part", () => {
		const token = `ghp_${"a1B2".repeat(9)}`;

		const { right } = footerToSay({
			drawn: true,
			left: [],
			right: [{ text: `pushing with ${token}`, rank: 250 }],
		});

		expect(right).toHaveLength(1);
		expect(right[0]?.text).not.toContain(token);
		expect(right[0]?.text).toContain("pushing with");
	});

	it("leaves out a part with no words, or with a rank that is none", () => {
		const { left, right } = footerToSay({
			drawn: true,
			left: [
				{ text: "", rank: 1 },
				{ text: " \n ", rank: 2 },
				{ text: "kept", rank: 0 },
				{ text: "below", rank: -1 },
				{ text: "above", rank: FOOTER_RANK_MOST + 1 },
				{ text: "greatest", rank: FOOTER_RANK_MOST },
			],
			right: [
				{ text: "half", rank: 1.5 },
				{ text: "none", rank: Number.NaN },
				{ text: "endless", rank: Number.POSITIVE_INFINITY },
			],
		});

		expect(left).toEqual([
			{ text: "kept", rank: 0 },
			{ text: "greatest", rank: FOOTER_RANK_MOST },
		]);
		expect(right).toEqual([]);
	});

	it("holds no more parts to a side than a side holds, those that give way first left out", () => {
		// Ranks fall as the parts go on, so the first said give way first.
		const falling = many(FOOTER_SIDE_PARTS + 2, (at) => 100 - at);

		const { left, right } = footerToSay({
			drawn: true,
			left: falling,
			right: many(FOOTER_SIDE_PARTS, (at) => at),
		});

		expect(left).toEqual(falling.slice(2));
		expect(right).toHaveLength(FOOTER_SIDE_PARTS);
	});

	it("leaves out the later of parts ranked alike, and keeps the rest in order", () => {
		const alike = many(FOOTER_SIDE_PARTS + 2, () => 7);
		const mixed = [
			{ text: "first", rank: 9 },
			...many(FOOTER_SIDE_PARTS - 1, () => 1),
			{ text: "last", rank: 9 },
		];

		const { left, right } = footerToSay({
			drawn: true,
			left: alike,
			right: mixed,
		});

		expect(left).toEqual(alike.slice(0, FOOTER_SIDE_PARTS));
		expect(right).toEqual(mixed.slice(0, FOOTER_SIDE_PARTS));
	});

	it("counts a side's parts after those that can't be said are left out", () => {
		const { left } = footerToSay({
			drawn: true,
			left: [{ text: "", rank: 0 }, ...many(FOOTER_SIDE_PARTS, (at) => at)],
			right: [],
		});

		expect(left).toEqual(many(FOOTER_SIDE_PARTS, (at) => at));
	});
});

describe("the footer read from a presence's file", () => {
	it("is read as it was said", () => {
		const footer = {
			drawn: false,
			left: [{ text: "~/work", rank: 0 }],
			right: [{ text: "main", rank: 80 }],
		};

		expect(footerSaid(footer)).toEqual({ footer });
	});

	it("is none where it is no footer", () => {
		expect(footerSaid(undefined)).toEqual({});
		expect(footerSaid("~/work  main")).toEqual({});
		expect(footerSaid({ left: [], right: [] })).toEqual({});
		expect(footerSaid({ drawn: 1, left: [], right: [] })).toEqual({});
		expect(footerSaid({ drawn: true, left: [] })).toEqual({});
		expect(footerSaid({ drawn: true, left: {}, right: [] })).toEqual({});
	});

	it("is held to its shape whoever wrote it", () => {
		const read = footerSaid({
			drawn: true,
			left: [
				"~/work",
				{ text: "x".repeat(FOOTER_PART_CHARS + 40), rank: 1 },
				{ text: "ranked high", rank: 900 },
				{ text: "kept", rank: 2, more: "left out" },
			],
			right: many(FOOTER_SIDE_PARTS + 3, (at) => at),
		});

		expect(read.footer?.left).toEqual([
			{ text: `${"x".repeat(FOOTER_PART_CHARS - 3)}...`, rank: 1 },
			{ text: "kept", rank: 2 },
		]);
		expect(read.footer?.right).toEqual(many(FOOTER_SIDE_PARTS, (at) => at));
	});
});
