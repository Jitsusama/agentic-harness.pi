import { describe, expect, it } from "vitest";
import {
	ansiDecoded,
	ansiDecodedFrom,
} from "../../../../lib/internal/pineapple/ansi-escapes.ts";

describe("ansiDecoded", () => {
	it("reads the letter escapes", () => {
		expect(ansiDecoded("\\a\\b\\e\\E\\f\\n\\r\\t\\v\\\\\\'\\\"\\?")).toBe(
			"\x07\b\x1b\x1b\f\n\r\t\v\\'\"?",
		);
	});

	it("reads at most three octal digits and two hex ones", () => {
		expect(ansiDecoded("\\1517")).toBe("i7");
		expect(ansiDecoded("\\x697")).toBe("i7");
		expect(ansiDecoded("\\x7")).toBe("\x07");
	});

	it("reads \\x{...}, every hex digit up to its brace, as one byte", () => {
		expect(ansiDecoded("p\\x{69}")).toBe("pi");
		expect(ansiDecoded("\\x{0069}x")).toBe("ix");
		expect(ansiDecoded("\\x{169}")).toBe("i");
		// Past 13 digits a number loses its low byte to rounding.
		expect(ansiDecoded("p\\x{10000000000000069}")).toBe("pi");
	});

	it("reads at most four digits for \\u and eight for \\U", () => {
		expect(ansiDecoded("\\u00691")).toBe("i1");
		expect(ansiDecoded("\\U000000691")).toBe("i1");
		expect(ansiDecoded("\\u69")).toBe("i");
	});

	it("reads \\cx as a control character, \\c\\\\ taking both backslashes", () => {
		expect(ansiDecoded("\\cJ")).toBe("\n");
		expect(ansiDecoded("\\cj")).toBe("\n");
		expect(ansiDecoded("\\c?")).toBe("\x7f");
		expect(ansiDecoded("\\c\\\\\\n")).toBe("\x1c\n");
	});

	it("keeps an escape bash doesn't know as written", () => {
		expect(ansiDecoded("\\q\\8\\x\\u\\U")).toBe("\\q\\8\\x\\u\\U");
		expect(ansiDecoded("a\\")).toBe("a\\");
		expect(ansiDecoded("\\c")).toBe("\\c");
	});

	it("ends at a decoded NUL", () => {
		expect(ansiDecoded("pi\\x00x")).toBe("pi");
		expect(ansiDecoded("pi\\0 x")).toBe("pi");
		expect(ansiDecoded("pi\\c@x")).toBe("pi");
	});

	it("writes a decoded private-use character as the replacement one", () => {
		expect(ansiDecoded("\\uE000\\uF8FF\\uF900")).toBe("\uFFFD\uFFFD\uF900");
	});
});

describe("ansiDecodedFrom", () => {
	it("reads from where it is told to, to the body's end", () => {
		expect(ansiDecodedFrom("\\x67\\x69t", 4)).toEqual({ text: "it", ends: 9 });
	});

	it("says where the NUL that ended it stands, past its escape", () => {
		expect(ansiDecodedFrom("pi\\x00x", 0)).toEqual({ text: "pi", ends: 6 });
		expect(ansiDecodedFrom("pi\\0 x", 1)).toEqual({ text: "i", ends: 4 });
	});
});
