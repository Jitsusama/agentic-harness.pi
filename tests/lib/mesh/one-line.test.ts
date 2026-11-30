import { describe, expect, it } from "vitest";
import {
	codesShown,
	cutMiddle,
	isName,
	oneLine,
	plainQuotes,
} from "../../../lib/mesh/one-line.ts";

describe("codesShown", () => {
	it.each([
		["a newline", "a\nb", "a\\x0ab"],
		["an escape sequence", "a\u001b[2Kb", "a\\x1b[2Kb"],
		["a next-line, from C1", "a\u0085b", "a\\x85b"],
		["a control sequence introducer, from C1", "a\u009bb", "a\\x9bb"],
		["a soft hyphen, the last code as a byte", "a\u00adb", "a\\xadb"],
		["a line separator", "a\u2028b", "a\\u{2028}b"],
		["a paragraph separator", "a\u2029b", "a\\u{2029}b"],
		["a right-to-left override", "a\u202eb", "a\\u{202e}b"],
		["a tag character, past the basic plane", "a\u{E0001}b", "a\\u{e0001}b"],
		["a backslash, doubled", "a\\b", "a\\\\b"],
	])("writes %s as its code", (_, text, shown) => {
		expect(codesShown(text)).toBe(shown);
	});

	it("leaves spaces, letters and emoji as they are", () => {
		const text = "sleep 60 caf\u00e9 \u{1F525}";
		expect(codesShown(text)).toBe(text);
	});

	it("never prints a name the same as a control it could pass for", () => {
		const written = codesShown("a\\x0ab");
		expect(written).toBe("a\\\\x0ab");
		expect(written).not.toBe(codesShown("a\nb"));
	});
});

describe("oneLine", () => {
	it.each([
		["a newline", "a\nb", "a b"],
		["a carriage return", "a\r\nb", "a b"],
		["a next-line", "a\u0085b", "a b"],
		["a line separator", "a\u2028b", "a b"],
		["an escape sequence", "a\u001b[2Kb", "a [2Kb"],
		["a right-to-left override", "a\u202eb", "a b"],
		["an isolate", "a\u2067b", "a b"],
		["a left-to-right mark", "a\u200eb", "a b"],
		["a right-to-left mark", "a\u200fb", "a b"],
		["an Arabic letter mark", "a\u061cb", "a b"],
		["a zero-width space", "a\u200bb", "a b"],
		["a word joiner", "a\u2060b", "a b"],
		["tag characters", "a\u{E0041}\u{E0042}b", "a b"],
		["a variation selector", "a\uFE0Fb", "a b"],
		["supplementary variation selectors", "a\u{E0100}\u{E01EF}b", "a b"],
		["a Hangul filler", "a\u3164b", "a b"],
		["a halfwidth Hangul filler", "a\uFFA0b", "a b"],
		["a Hangul choseong filler", "a\u115Fb", "a b"],
		["a Hangul jungseong filler", "a\u1160b", "a b"],
		["a blank Braille pattern", "a\u2800b", "a b"],
		["a combining grapheme joiner", "a\u034Fb", "a b"],
		["a Khmer inherent vowel", "a\u17B4\u17B5b", "a b"],
		["a Mongolian free variation selector", "a\u180Bb\u180Fc", "a b c"],
	])("says text broken by %s on one line", (_, text, said) => {
		expect(oneLine(text)).toBe(said);
	});

	it("folds each run of breaks to one space and trims the ends", () => {
		expect(oneLine("\n a \u0085\n\tb \u202e")).toBe("a b");
	});

	it("leaves a line that was one as it was", () => {
		expect(oneLine("changing a, b and c (my test)")).toBe(
			"changing a, b and c (my test)",
		);
	});
});

describe("isName", () => {
	it.each([
		["a machine", "optimus"],
		["a cloud machine", "v2s-gcp-provider-9r6ra6-1795414159"],
		["a machine on a domain", "equilibrius.local"],
		["a tool", "mcp__tool_gateway"],
		["a name 64 long", "a".repeat(64)],
	])("takes %s", (_, text) => {
		expect(isName(text), `it reads as a name: ${text}`).toBe(true);
	});

	it.each([
		["nothing", ""],
		["a comma", "x,quest:QEST-20261021-OWNERQ"],
		["a blank that isn't a space", "x\u2800quest"],
		["a quest id inside it", "x-QEST-20261021-OWNERQ"],
		["a quest id in other letters", "x-qest-20261021-ownerq"],
		["a leading dot", ".hidden"],
		["a newline", "optimus\nOWNERQ"],
		["a trailing newline", "optimus\n"],
		["a name 65 long", "a".repeat(65)],
		["a quest id joined by underscores", "x_QEST_20261021_OWNERQ"],
		["a quest id joined by dots", "x.QEST.20261021.OWNERQ"],
		["a quest id run together", "xqest20261021ownerq"],
		["a quest id joined by a doubled dash", "x--QEST--20261021--OWNERQ"],
		["a quest id joined by mixed joiners", "quest_QEST-_20261021-OWNERQ"],
		["a quest id with its digits split", "x-QEST-2026-1021-OWNERQ"],
	])("refuses %s", (_, text) => {
		expect(isName(text), `it reads as no name: ${text}`).toBe(false);
	});
});

describe("plainQuotes", () => {
	it.each([
		["a straight double quote", '"'],
		["a backtick", "`"],
		["curly double quotes", "\u201C\u201D"],
		["curly single quotes", "\u2018\u2019"],
		["a low double quote", "\u201E"],
		["a fullwidth double quote", "\uFF02"],
		["a fullwidth backtick", "\uFF40"],
		["a double prime", "\u2033"],
		["a quadruple prime, which draws as two double quotes", "\u2057"],
		["a modifier grave accent", "\u02CB"],
		["an ornamental quote", "\u275E"],
		["heavy low comma quote ornaments", "\u275F\u2760"],
		["sans-serif heavy quote ornaments", "\u{1F676}\u{1F677}\u{1F678}"],
		["the Greek varia and oxia, a grave and an acute", "\u1FEF\u1FFD"],
		["the Greek numeral sign, a prime by another code point", "\u0374"],
		["corner brackets", "\u300C\u300D\u300E\u300F"],
		["halfwidth corner brackets", "\uFF62\uFF63"],
		["vertical corner brackets", "\uFE41\uFE42\uFE43\uFE44"],
		["the Hebrew gershayim, which draws as a double quote", "\u05F4"],
		["the ideographic ditto mark", "\u3003"],
		["a modifier double acute accent", "\u02DD"],
		["the mid-height double grave and double acute", "\u02F5\u02F6"],
	])("says %s as a straight single quote", (_, quote) => {
		expect(plainQuotes(`y${quote}z`)).toBe(
			`y${"'".repeat([...quote].length)}z`,
		);
	});

	// The list is kept by hand, so every mark Unicode itself names a
	// quotation mark is walked, which no addition to Unicode's list can
	// slip past unseen (#2220's third judge).
	it("says every mark Unicode names a quotation mark as a straight single quote", () => {
		const marks: string[] = [];
		for (let point = 0; point <= 0x10ffff; point++) {
			const mark = String.fromCodePoint(point);
			if (/\p{Quotation_Mark}/u.test(mark)) marks.push(mark);
		}

		expect(marks.length, "Unicode names some").toBeGreaterThan(20);
		expect(
			marks.filter((mark) => plainQuotes(mark) !== "'"),
			"none left as it was",
		).toEqual([]);
	});

	it("leaves accented letters and other punctuation as they are", () => {
		expect(plainQuotes("caf\u00E9 na\u0303o (a, b; c)")).toBe(
			"caf\u00E9 na\u0303o (a, b; c)",
		);
	});
});

// Paths in one checkout share a long head, so a cut keeps each one's
// tail as well (#2243's fourth council, F4 and F19).
describe("cutMiddle", () => {
	it("keeps text at the bound whole", () => {
		expect(cutMiddle("abcd", 4)).toBe("abcd");
	});

	it("keeps the head and the tail of longer text", () => {
		expect(cutMiddle("abcdefg", 4)).toBe("ab...fg");
		expect(cutMiddle("abcdefg", 3), "the odd one to the head").toBe("ab...g");
	});

	it("counts characters past the basic plane whole at either end", () => {
		const cut = cutMiddle("a\u{1F344}xyz\u{1F344}b", 4);
		expect(cut).toBe("a\u{1F344}...\u{1F344}b");
	});
});
