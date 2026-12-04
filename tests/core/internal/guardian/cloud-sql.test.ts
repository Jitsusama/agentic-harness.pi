import { describe, expect, it } from "vitest";
import { ReadBudgetSpent } from "../../../../lib/core/internal/guardian/cloud-shell.ts";
import { isGraveSql } from "../../../../lib/core/internal/guardian/cloud-sql.ts";

describe("SQL that deletes or grants", () => {
	it.each([
		"DROP TABLE ds.t",
		"drop/**/table ds.t",
		"DROP -- gone\n  # too\n /* and\n this */ TABLE ds.t",
		"DELETE `ds.t` WHERE true",
		"DELETE my-project.ds.t WHERE true",
		"DELETE ds.t-- which\n WHERE true",
		"ALTER TABLE ds.t DROP CONSTRAINT k",
		"ALTER TABLE ds.t# which\n DROP CONSTRAINT k",
		"ALTER TABLE ds.t/**/DROP COLUMN c",
		"DELETE `ds.a--b` WHERE true",
		"ALTER TABLE `ds.a#b` DROP COLUMN c",
		"DROP ALL ROW ACCESS POLICIES ON ds.t",
		'GRANT `roles/x` ON TABLE ds.t TO "user:a@b.c"',
		"EXECUTE IMMEDIATE x",
	])("is found: %s", (text) => {
		expect(isGraveSql(text), text).toBe(true);
	});

	it.each([
		"SELECT 1",
		"SELECT 1 -- DROP",
		"DROP/* TABLE ds.t",
		"DROPTABLE",
		"SELECT dropped, tables FROM ds.t",
		"docker run --cap-drop ALL img",
	])("isn't found where none is: %s", (text) => {
		expect(isGraveSql(text), text).toBe(false);
	});

	it("finds what a grant is made on within two hundred characters of it, a word between", () => {
		const grant = (said: string) => `GRANT${said} ON TABLE ds.t`;

		expect(isGraveSql(grant(` ${"a".repeat(200)}`)), "two hundred").toBe(true);
		expect(isGraveSql(grant(` ${"a".repeat(201)}`)), "one more").toBe(false);
		expect(isGraveSql(grant("")), "nothing granted").toBe(false);
		expect(isGraveSql(grant("-a")), "no space after it").toBe(false);
	});

	it("reads a gap of twenty comments and no more, so a longer one costs no more to read", () => {
		const gap = (comments: number) =>
			`DROP${"/**/".repeat(comments)}TABLE ds.t`;

		expect(isGraveSql(gap(20)), "twenty").toBe(true);
		expect(isGraveSql(gap(21)), "twenty-one").toBe(false);
	});

	/** Twenty lines of comment, each holding 39 words a statement starts with. */
	const STARTS = `${`#${"DROP#".repeat(39)}\n`.repeat(20)}`;

	/** Texts built to be slow to read, each near the most a door reads. */
	const hostile: ReadonlyArray<readonly [string, string]> = [
		["closed comments side by side", `DROP${"/**/".repeat(8000)}x`],
		["comment lines that each begin a match", "#DROP\n".repeat(5400)],
		["grants within comment lines", "#GRANT a ON\n".repeat(2700)],
		["no space at all", "ALTER/**/TABLE/**/".repeat(1800)],
		["one long name", `ALTER TABLE ${"x".repeat(30_000)}`],
		["one long space", `DROP${" ".repeat(30_000)}x`],
		[
			"dashes before a delete, each of which could open a comment",
			`${"-".repeat(194)}DELETE\n`.repeat(160),
		],
		[
			"a name of comment openers",
			`#${"ALTER/**/TABLE#".repeat(6)}${"#".repeat(103)}\n`.repeat(160),
		],
		["comment openers that never close", "DROP/*".repeat(5400)],
		[
			"many starts that all reach one long space",
			`${STARTS}x${STARTS}x${STARTS}${" ".repeat(20_000)}x`,
		],
		[
			"many starts that reach one name in backticks and a long space after it",
			`${`#${"ALTER#".repeat(33)}\n`.repeat(15)}TABLE \`${"x".repeat(200)}\`${" ".repeat(29_000)}x`,
		],
		[
			"names in backticks that hold comments",
			`${`DELETE \`${"/**/".repeat(20)}a\` `.repeat(300)}${" ".repeat(5000)}`,
		],
		[
			"deletes of names as long as one is read",
			`DELETE ${"x".repeat(199)} `.repeat(155),
		],
		["grants and every place one could be made on", "GRANT a ON ".repeat(2900)],
		["one grant and its places", `GRANT${" ON".repeat(10_000)}`],
	];

	/** What reading `text` takes from a budget. */
	const cost = (text: string) => {
		const budget = { left: 10_000_000 };
		isGraveSql(text, budget);
		return 10_000_000 - budget.left;
	};

	it.each(hostile)(
		"answers soon, and for under ten times its length, for this text made of %s",
		(_, text) => {
			const from = performance.now();

			expect(isGraveSql(text), "grave").toBe(false);
			// Each took hours or seconds once, and takes some milliseconds.
			expect(performance.now() - from).toBeLessThan(2000);
			expect(cost(text)).toBeLessThan(10 * text.length);
		},
	);

	it("is paid for by a text's length alone where no statement could start", () => {
		expect(cost("x".repeat(1000))).toBe(1000);
		expect(cost("gcloud run deploy svc --image=i")).toBe(31);
		expect(() => isGraveSql("x".repeat(1001), { left: 1000 })).toThrow(
			ReadBudgetSpent,
		);
	});

	it.each([
		["a start with no gap after it", '{"op":"create","id":1}', 22],
		["a start no statement follows", "gcloud scheduler jobs create http j", 36],
		["a start and lines that close no comment", "DROP\n\n\nx", 10],
		["a start beside a comment", "DROP -- g\nx", 15],
		["a start beside a comment never closed", "DROP -- g", 11],
		[
			"a start beside a comment closed too far on",
			`DROP --${"g".repeat(210)}\nx y`,
			223,
		],
		["a start beside comments in blocks", "DROP/**//**//**/x", 25],
		[
			"a start and more comments than a gap reads",
			`DROP${" -- g\n".repeat(70)}`,
			466,
		],
		["two starts", "DROP x\nDROP # y\n", 22],
		["a delete and the name after it", "DELETE ds.t SET", 21],
		["a delete and a name in backticks", "DELETE `ds.t` SET", 31],
		[
			"a delete and a word longer than a name",
			`DELETE ${"x".repeat(300)}`,
			508,
		],
		[
			"a query of many lines",
			`SELECT CASE a\n${"WHEN 1 THEN 'x'\n".repeat(25)}END`,
			442,
		],
		["a revoke", "REVOKE a ON b\n", 15],
		[
			"a grant past three places one was made on",
			`${"x ON TABLE t ".repeat(3)}GRANT a`,
			52,
		],
		[
			"a grant and the places what it is made on may follow",
			`GRANT${" ON".repeat(70)} # d\n`,
			291,
		],
	])(
		"is paid for as it is read: its length and a step for each word, comment or letter of a name after %s",
		(_, text, most) => {
			expect(cost(text)).toBe(most);
		},
	);

	it("stops where a budget runs out part of the way through a text", () => {
		const text = "#DROP\n".repeat(5400);

		expect(() => isGraveSql(text, { left: 2 * text.length + 100 })).toThrow(
			ReadBudgetSpent,
		);
	});
});

/**
 * The reading as one pattern, which says what is grave in a few lines
 * and can take hours over text built for it. The reader is held to it.
 */
const GAP =
	"(?=\\s|/\\*|--|#)\\s*(?:(?:/\\*(?:[^*]|\\*(?!/)){0,200}\\*/|(?:--|#)[^\\n]{0,200}\\n)\\s*){0,20}";
const NAME = "(?:`[^`\\s]{1,200}`|(?:(?!/\\*|--|#)\\S){1,200})";
const PATTERN = new RegExp(
	[
		"\\b(DROP (TABLE|DATABASE|SCHEMA|VIEW|COLUMN|MATERIALIZED|EXTERNAL|SNAPSHOT|FUNCTION|PROCEDURE|MODEL|INDEX|ROW|ALL ROW)",
		"TRUNCATE TABLE",
		"DELETE FROM",
		`DELETE ${NAME} WHERE`,
		"THEN DELETE",
		"CREATE OR REPLACE (TABLE|VIEW|MATERIALIZED|EXTERNAL)",
		`ALTER TABLE ${NAME} DROP`,
		"(GRANT|REVOKE)\\s[\\s\\S]{1,200}?\\sON (SCHEMA|TABLE|VIEW|EXTERNAL|MATERIALIZED)",
		"EXECUTE IMMEDIATE)\\b",
	]
		.join("|")
		.replaceAll(" ", GAP),
	"i",
);

/** What stands between two words, some of it no gap at all. */
const GAPS = [
	" ",
	"\n",
	"  ",
	"\t",
	"\u00a0",
	"",
	"/**/",
	" /* c */ ",
	"-- c\n",
	"# c\n",
	" -- c\n  ",
	"/*",
	"#",
	"--",
	"/**/".repeat(20),
	"/**/".repeat(21),
	`/*${"y".repeat(200)}*/`,
	`/*${"y".repeat(201)}*/`,
	`#${"y".repeat(200)}\n`,
	`--${"y".repeat(201)}\n`,
	`#${"y".repeat(201)}\n`,
	`--${"y".repeat(200)}\n`,
];

/** A table's name, some of them none. */
const NAMES = [
	"ds.t",
	"`ds.t`",
	"`a--b`",
	"`a/**/b`",
	"`a`b",
	"`a``b`",
	"`a b`",
	"``",
	"`",
	"a-b",
	"a--b",
	"a#b",
	"a/*b",
	"FROM",
	"x".repeat(200),
	"x".repeat(201),
	`\`${"x".repeat(200)}\``,
	`\`${"x".repeat(201)}\``,
	`\`${"x".repeat(199)}\`x`,
];

/** What a grant says before its `ON`. */
const GRANTED = [
	"a",
	" a ON",
	" ON TABLE ",
	"",
	" ",
	"x".repeat(198),
	"x".repeat(199),
	"x".repeat(200),
	"x".repeat(201),
];

const KINDS = [
	"TABLE",
	"table",
	"VIEW",
	"SCHEMA",
	"ROW",
	"ROWS",
	"ALL ROW",
	"INDEX",
	"TABLES",
	"EXTERNAL",
	"MATERIALIZED",
	"x",
	"TABLE_",
];

/** What stands where a grant's words meet, some of it no gap. */
const JOINS = [" ", " ", "\n", "", "/**/"];

/** What a statement is written straight after, and straight before. */
const BEFORE = ["", "", "x", " ", ";", "_", "#", "SELECT 1; "];
const AFTER = ["", "", " x", "S", "_", ";", " WHERE", "\n"];

/** A statement's words: a space a gap, K a kind, N a name, F a grant's words. */
const SHAPES = [
	"DROP K",
	"TRUNCATE TABLE",
	"DELETE FROM",
	"DELETE N WHERE",
	"DELETE N N WHERE",
	"THEN DELETE",
	"CREATE OR REPLACE K",
	"ALTER TABLE N DROP",
	"ALTER TABLE N",
	"GRANT_F_ON K",
	"REVOKE_F_ON K",
	"GRANT_F_ON_F_ON K",
	"EXECUTE IMMEDIATE",
];

describe("the reader of SQL, beside the pattern it stands in for", () => {
	it("answers as the pattern does for 20,000 texts put together from a statement's parts", () => {
		let seed = 20261204;
		const picks = new Map<readonly unknown[], Set<number>>();
		// Whole-number steps, read from the high bits: the low ones of
		// such a sequence repeat within a few picks, and a product kept
		// as a float loses them altogether.
		const pick = <T>(from: readonly T[]): T => {
			seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
			const at = (seed >>> 16) % from.length;
			picks.set(from, (picks.get(from) ?? new Set()).add(at));
			const picked = from[at];
			if (picked === undefined) throw new Error("nothing to pick");
			return picked;
		};
		const statement = () =>
			pick(BEFORE) +
			pick(SHAPES)
				.split(/( |_|K|N|F)/)
				.map((part) => {
					if (part === " ") return pick(GAPS);
					if (part === "_") return pick(JOINS);
					if (part === "K") return pick(KINDS).replace(" ", () => pick(GAPS));
					if (part === "N") return pick(NAMES);
					if (part === "F") return pick(GRANTED);
					return pick([part, part, part.toLowerCase()]);
				})
				.join("") +
			pick(AFTER);
		const differ: string[] = [];
		let grave = 0;

		for (let made = 0; made < 20_000; made++) {
			const text =
				made % 3 === 0 ? statement() + pick(GAPS) + statement() : statement();
			const patterned = PATTERN.test(text);
			if (patterned) grave++;
			if (isGraveSql(text) !== patterned) differ.push(text);
		}

		expect(differ.slice(0, 3), "texts the two read differently").toEqual([]);
		// The texts are worth reading only if both answers are well met.
		expect(grave).toBeGreaterThan(1000);
		expect(grave).toBeLessThan(18_000);
		// And only if every part written above found its way into one.
		const parts = { GAPS, NAMES, GRANTED, KINDS, JOINS, BEFORE, AFTER, SHAPES };
		const unpicked = Object.entries(parts).flatMap(([name, list]) =>
			list.flatMap((_, at) =>
				picks.get(list)?.has(at) ? [] : [`${name}[${at}]`],
			),
		);
		expect(unpicked, "parts no text was made of").toEqual([]);
	});
});
