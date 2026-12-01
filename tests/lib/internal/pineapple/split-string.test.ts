import { describe, expect, it } from "vitest";
import { splitWords } from "../../../../lib/internal/pineapple/split-string.ts";

describe("splitWords", () => {
	it("splits on whitespace and \\_ outside double quotes", () => {
		expect(splitWords("  pi\t-p\ngo ")).toEqual(["pi", "-p", "go"]);
		expect(splitWords("pi\\_-p\\_go")).toEqual(["pi", "-p", "go"]);
		expect(splitWords('"a\\_b" c')).toEqual(["a b", "c"]);
	});

	it("joins quoted parts of a word and keeps an empty quoted word", () => {
		expect(splitWords("p'i' \"-p\" go")).toEqual(["pi", "-p", "go"]);
		expect(splitWords("A='1 2' pi")).toEqual(["A=1 2", "pi"]);
		expect(splitWords("'' x")).toEqual(["", "x"]);
	});

	it("reads single quotes as written but for \\\\ and \\'", () => {
		expect(splitWords("'a\\'b' 'c\\\\d' 'e\\nf'")).toEqual([
			"a'b",
			"c\\d",
			"e\\nf",
		]);
	});

	it("reads env's escapes outside single quotes", () => {
		expect(splitWords('\\"a\\" \\$x \\#y "\\t"')).toEqual([
			'"a"',
			"$x",
			"#y",
			"\t",
		]);
	});

	it("ends at \\c and at a # opening a word, not one inside a word", () => {
		expect(splitWords("ls\\c pi -p go")).toEqual(["ls"]);
		expect(splitWords("ls # pi -p go")).toEqual(["ls"]);
		expect(splitWords("a#b c")).toEqual(["a#b", "c"]);
	});

	it("refuses what env refuses, so nothing runs", () => {
		expect(splitWords("p\\i -p go")).toBeUndefined();
		expect(splitWords("pi\\")).toBeUndefined();
		expect(splitWords('"a\\cb"')).toBeUndefined();
	});

	it("keeps a variable, whose value isn't known, as written", () => {
		// Joined, since a ${ in a plain string reads as a template slip.
		const named = ["$", "{X}"].join("");
		expect(splitWords(`${named} -p go`)).toEqual([named, "-p", "go"]);
	});
});
