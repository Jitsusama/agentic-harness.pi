/**
 * What a node hashes of a seed, to say whose ask a start was: the
 * words and the link alone, byte for byte, and nothing of a seed it
 * wouldn't read.
 */

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { seedAskHash } from "../../../../../lib/internal/quest/sessions/sprout-seed.ts";

const sha = (text: string) =>
	createHash("sha256").update(text, "utf8").digest("hex");

/** SHA-256 of "heavily review", a line feed, "https://chat.example/p1". */
const VECTOR =
	"2d4e34fa01dac9da68d6b7d7fba42b81ec407b0ad5529f7e4672940348cc09de";

const seed = (fields: Record<string, unknown>): string =>
	JSON.stringify({ v: 1, ...fields });

describe("the hash of what a start was asked with", () => {
	it("is over the words, a line feed and the link", () => {
		expect(
			seedAskHash(
				seed({ words: "heavily review", link: "https://chat.example/p1" }),
			),
		).toBe(sha("heavily review\nhttps://chat.example/p1"));
	});

	it("is this one for these words and this link, as a node's must be", () => {
		// Said as letters, not made by the formula here: the node makes
		// its own, and the two must agree for an ask to be taken.
		expect(
			seedAskHash(
				seed({ words: "heavily review", link: "https://chat.example/p1" }),
			),
		).toBe(VECTOR);
	});

	it("takes each as it stands, untrimmed", () => {
		expect(seedAskHash(seed({ words: " review it ", link: "" }))).toBe(
			sha(" review it \n"),
		);
	});

	it("reads a member that isn't there as empty", () => {
		expect(seedAskHash(seed({ words: "review it" }))).toBe(sha("review it\n"));
		expect(seedAskHash(seed({ link: "https://chat.example/p1" }))).toBe(
			sha("\nhttps://chat.example/p1"),
		);
	});

	it("is these two for a seed with one of them, as a node's must be", () => {
		// Letters again, held on both sides: the one left out is empty,
		// and the line feed between stays.
		expect(seedAskHash(seed({ words: "heavily review" }))).toBe(
			"6e0e200db52fb55b83ac85a06452048a660a4d37c023187b910eac73fbfdaea9",
		);
		expect(seedAskHash(seed({ link: "https://chat.example/p1" }))).toBe(
			"8a3ff054280d3658f5ceaeac6a85d37ff3943928b586a315230916a2b3187edc",
		);
	});

	it("is the same whatever else the seed holds", () => {
		const bare = seedAskHash(seed({ words: "review it" }));

		expect(bare).toBeDefined();
		expect(
			seedAskHash(
				seed({ words: "review it", told: "a tree", id: "s-1", from: "AAAAAA" }),
			),
		).toBe(bare);
	});

	it("hashes what the letters are, not how the seed escaped them", () => {
		expect(seedAskHash('{"v":1,"words":"caf\\u00e9"}')).toBe(sha("café\n"));
	});

	it.each([
		["no seed", undefined],
		["an empty one", ""],
		["words that are no JSON", "review it"],
		["a list", "[]"],
		["another version", JSON.stringify({ v: 2, words: "review it" })],
		["no version", JSON.stringify({ words: "review it" })],
		["words that are no string", seed({ words: 5 })],
		["a link that is no string", seed({ words: "review it", link: null })],
	])("is nothing of %s", (_what, raw) => {
		expect(seedAskHash(raw)).toBeUndefined();
	});
});
