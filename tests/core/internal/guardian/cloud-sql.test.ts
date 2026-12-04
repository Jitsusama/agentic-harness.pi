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

	it("reads a gap of twenty comments and no more, so a longer one costs no more to read", () => {
		const gap = (comments: number) =>
			`DROP${"/**/".repeat(comments)}TABLE ds.t`;

		expect(isGraveSql(gap(20)), "twenty").toBe(true);
		expect(isGraveSql(gap(21)), "twenty-one").toBe(false);
	});

	it.each([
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
	])("answers soon for text made of %s", (_, text) => {
		const from = performance.now();

		expect(isGraveSql(text), "grave").toBe(false);
		// Each took hours or seconds once, and takes some milliseconds.
		expect(performance.now() - from).toBeLessThan(2000);
	});

	/** What reading `text` takes from a budget. */
	const cost = (text: string) => {
		const budget = { left: 10_000_000 };
		isGraveSql(text, budget);
		return 10_000_000 - budget.left;
	};

	it("is paid for by a text's length alone where no statement could start", () => {
		expect(cost("x".repeat(1000))).toBe(1000);
		expect(cost("gcloud run deploy svc --image=i")).toBe(31);
		expect(() => isGraveSql("x".repeat(1001), { left: 1000 })).toThrow(
			ReadBudgetSpent,
		);
	});

	it.each([
		["a start and no comment", "gcloud scheduler jobs create http j", 71],
		["a start and lines that close no comment", "DROP\n\n\nx", 32],
		["a start and a comment past the words it reads", "DROP a b c -- g\n", 44],
		["a start beside a comment", "DROP -- g\nx", 47],
		["a start beside a comment never closed", "DROP -- g", 37],
		[
			"a start beside a comment closed too far on",
			`DROP --${"g".repeat(210)}\nx y`,
			1085,
		],
		["a start beside comments in blocks", "DROP/**//**//**/x", 77],
		[
			"a start beside a word longer than a name",
			`DROP ${"x".repeat(300)}`,
			1517,
		],
		[
			"a start and more comments than its gaps read",
			`DROP${" -- g\n".repeat(70)}`,
			1876,
		],
		["two starts", "DROP x\nDROP # y\n", 100],
		["a start that follows a `THEN`", "THEN DELETE", 55],
		[
			"a query of many lines and no comment",
			`SELECT CASE a\n${"WHEN 1 THEN 'x'\n".repeat(25)}END`,
			1609,
		],
		["a revoke", "REVOKE a ON b\n", 249],
		["a revoke beside a comment", "REVOKE a ON b # c\n", 253],
		[
			"a grant and a comment after one place its object may follow",
			"GRANT a ON # d\nb ON c",
			291,
		],
		[
			"a grant, a comment and more such places than it reaches",
			`GRANT${" ON".repeat(70)} # d\n`,
			1182,
		],
	])(
		"is paid for by what %s could cost, before it is read",
		(_, text, most) => {
			expect(cost(text)).toBe(most);
		},
	);

	it("costs a text of grants within comments more than a door reads", () => {
		expect(() =>
			isGraveSql("#GRANT a ON\n".repeat(400), { left: 6_000_000 }),
		).toThrow(ReadBudgetSpent);
	});
});
