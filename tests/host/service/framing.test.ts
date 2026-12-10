/**
 * What a screen drew, cut into the frames it is sent in: each small
 * enough for a reader that holds a frame to a megabyte, whatever the
 * drawing holds, and none ending inside a character.
 */

import { describe, expect, it } from "vitest";
import { drawnFrames } from "../../../host/service/framing.ts";

describe("a screen's drawing cut into frames", () => {
	it("sends a short drawing as one frame, and nothing as none", () => {
		expect(drawnFrames("screen")).toEqual(["screen"]);
		expect(drawnFrames("")).toEqual([]);
	});

	it("cuts a long drawing into frames that join to it, each within the most", () => {
		const drawn = "abcdefghij".repeat(10);

		const frames = drawnFrames(drawn, 32);

		expect(frames.join("")).toBe(drawn);
		expect(frames.map((frame) => frame.length)).toEqual([32, 32, 32, 4]);
	});

	it("never ends a frame between the two units of a character", () => {
		const drawn = `a${"\u{1f642}".repeat(40)}`;

		const frames = drawnFrames(drawn, 16);

		expect(frames.join("")).toBe(drawn);
		expect(frames.filter((frame) => /[\ud800-\udbff]$/.test(frame))).toEqual(
			[],
		);
		expect(Math.max(...frames.map((frame) => frame.length))).toBe(16);
	});

	it("cuts by two units where it is asked for fewer, since one cannot hold a character of two", () => {
		expect(drawnFrames("abc", 0)).toEqual(["ab", "c"]);
		expect(drawnFrames("\u{1f642}\u{1f642}", 1)).toEqual([
			"\u{1f642}",
			"\u{1f642}",
		]);
		expect(drawnFrames("abc", Number.NaN)).toEqual(["ab", "c"]);
	});

	it("keeps a frame of the longest drawing under a megabyte as it is written", () => {
		// Each unit an escape, which JSON writes as six bytes.
		const frames = drawnFrames("\x1b".repeat(600_000));

		const written = frames.map((data) =>
			Buffer.byteLength(JSON.stringify({ type: "output", data })),
		);
		expect(Math.max(...written)).toBeLessThan(1024 * 1024);
	});
});
