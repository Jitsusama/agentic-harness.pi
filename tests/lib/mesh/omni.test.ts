/**
 * A message's `omni`: the bounds a worker's node holds it to, judged
 * here before anything is sent.
 */
import { describe, expect, it } from "vitest";
import {
	OMNI_DEEPEST,
	OMNI_MOST_BYTES,
	omniFrom,
	omniRefusal,
} from "../../../lib/mesh/omni.ts";

/** An object nesting `deep` deep, itself counted. */
function nested(deep: number): Record<string, unknown> {
	return deep <= 1 ? { at: "the bottom" } : { within: nested(deep - 1) };
}

/** An object that `JSON.stringify` writes in exactly `bytes` bytes. */
function weighing(bytes: number, fill = "a"): Record<string, unknown> {
	const empty = Buffer.byteLength(JSON.stringify({ words: "" }), "utf8");
	const each = Buffer.byteLength(fill, "utf8");
	return { words: fill.repeat((bytes - empty) / each) };
}

describe("what may ride as a message's omni", () => {
	// #2891's round, F4: judged in memory, an omni that is written as
	// nothing, or as no object, passed.
	it("is judged as it is written, not as it stands in memory", () => {
		expect(omniRefusal({ ask: undefined })).toBe("its omni holds nothing");
		expect(omniRefusal({ toJSON: () => "an omni" })).toBe(
			"its omni isn't an object",
		);
		expect(omniRefusal({ toJSON: () => nested(OMNI_DEEPEST + 1) })).toMatch(
			/nests past 8 deep/,
		);
		expect(
			omniRefusal({ ask: { id: "ask-1", rank: undefined } }),
		).toBeUndefined();
	});

	it("takes an object with a name in it, within both bounds", () => {
		expect(omniRefusal({ ask: { id: "ask-1" } })).toBeUndefined();
	});

	it("refuses anything but an object, and one that holds nothing", () => {
		expect(omniRefusal("words")).toBe("its omni isn't an object");
		expect(omniRefusal(null)).toBe("its omni isn't an object");
		expect(omniRefusal([{ ask: 1 }])).toBe("its omni isn't an object");
		expect(omniRefusal({})).toBe("its omni holds nothing");
	});

	it("takes one nesting eight deep, itself counted, and refuses nine", () => {
		expect(omniRefusal(nested(OMNI_DEEPEST))).toBeUndefined();
		expect(omniRefusal(nested(OMNI_DEEPEST + 1))).toMatch(/nests past 8 deep/);
	});

	it("counts a list as a level, as a node does", () => {
		expect(omniRefusal({ a: [[[[[[["seven lists"]]]]]]] })).toBeUndefined();
		expect(omniRefusal({ a: [[[[[[[["eight lists"]]]]]]]] })).toMatch(
			/nests past 8 deep/,
		);
	});

	it("refuses one that holds itself, without walking it to no end", () => {
		const round: Record<string, unknown> = {};
		round.again = round;

		expect(omniRefusal(round)).toMatch(/nests past 8 deep/);
	});

	it("takes one of 8 KiB as written, and refuses a byte more", () => {
		expect(omniRefusal(weighing(OMNI_MOST_BYTES))).toBeUndefined();
		expect(omniRefusal(weighing(OMNI_MOST_BYTES + 1))).toBe(
			"its omni is 8193 bytes, and a node carries at most 8192",
		);
	});

	it("counts bytes, not characters", () => {
		// Each é is two bytes: 4,000 of them pass, 5,000 don't.
		expect(omniRefusal({ words: "é".repeat(4000) })).toBeUndefined();
		expect(omniRefusal({ words: "é".repeat(5000) })).toMatch(/10012 bytes/);
	});

	it("refuses what JSON can't write", () => {
		expect(omniRefusal({ count: 1n })).toBe(
			"its omni can't be written as JSON",
		);
	});
});

describe("the omni read off a message from outside", () => {
	it("is the object as said, where a node would have carried it", () => {
		const said = { ask: { id: "ask-1" }, heard: true };

		expect(omniFrom(said)).toEqual(said);
	});

	it("is nothing where none was said, or one no node carries", () => {
		expect(omniFrom(undefined)).toBeUndefined();
		expect(omniFrom(null)).toBeUndefined();
		expect(omniFrom("ask")).toBeUndefined();
		expect(omniFrom({})).toBeUndefined();
		expect(omniFrom(nested(OMNI_DEEPEST + 1))).toBeUndefined();
		expect(omniFrom(weighing(OMNI_MOST_BYTES + 1))).toBeUndefined();
	});
});
