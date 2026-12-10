/**
 * The end of what a command said, as an answer shows it: found from
 * the stream's end, and bounded by lines, by a line's length and by
 * the tail's length in all.
 */

import { describe, expect, it } from "vitest";
import {
	boundedTail,
	lastLines,
	TAIL_LINES,
} from "../../../lib/core/work/said-tail.ts";

describe("the last lines of a stream", () => {
	it("takes the last lines and says more came before", () => {
		expect(lastLines("one\ntwo\nthree", 2)).toEqual({
			lines: ["two", "three"],
			more: true,
		});
	});

	it("takes a short stream whole", () => {
		expect(lastLines("one\r\ntwo", 5)).toEqual({
			lines: ["one", "two"],
			more: false,
		});
	});

	it("takes nothing from an empty stream", () => {
		expect(lastLines("", 5)).toEqual({ lines: [], more: false });
	});
});

describe("a tail an answer can hold", () => {
	it("keeps at most its last lines", () => {
		const lines = Array.from({ length: TAIL_LINES + 3 }, (_, at) => `l${at}`);

		const tail = boundedTail(lines);

		expect(tail).toHaveLength(TAIL_LINES);
		expect(tail.at(-1)).toBe(`l${TAIL_LINES + 2}`);
		expect(tail[0]).toBe("l3");
	});

	it("cuts a long line, saying how much it left out", () => {
		const [shown] = boundedTail(["x".repeat(450)]);

		expect(shown).toBe(`${"x".repeat(400)}... (50 more characters)`);
	});

	it("never cuts between the halves of one character", () => {
		const [shown] = boundedTail([`${"x".repeat(399)}\u{1f600}tail`]);

		expect(shown?.startsWith(`${"x".repeat(399)}...`), shown).toBe(true);
	});

	it("drops the earliest lines once the tail is full", () => {
		const lines = Array.from({ length: 30 }, () => "y".repeat(390));

		const tail = boundedTail(lines);

		expect(tail.length).toBeLessThan(lines.length);
		expect(tail.join("").length).toBeLessThanOrEqual(6000);
	});
});
