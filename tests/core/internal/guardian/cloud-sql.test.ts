import { describe, expect, it } from "vitest";
import { ReadBudgetSpent } from "../../../../lib/core/internal/guardian/cloud-shell.ts";
import { isGraveSql } from "../../../../lib/core/internal/guardian/cloud-sql.ts";

describe("SQL that deletes or grants", () => {
	it.each([
		"DROP TABLE ds.t",
		"drop/**/table ds.t",
		"DROP -- gone\n  # too\n /* and\n this */ TABLE ds.t",
		"DELETE `ds.t` WHERE true",
		"ALTER TABLE ds.t/**/DROP COLUMN c",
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
	])("answers soon for text made of %s", (_, text) => {
		const from = performance.now();

		expect(isGraveSql(text), "grave").toBe(false);
		// Each took hours or seconds once, and takes some milliseconds.
		expect(performance.now() - from).toBeLessThan(2000);
	});

	it("is paid for from a caller's budget, by more than the text's length", () => {
		const budget = { left: 1000 };
		isGraveSql("SELECT 1", budget);

		expect(budget.left).toBeLessThan(1000 - "SELECT 1".length);
		expect(() => isGraveSql("x".repeat(1000), { left: 1000 })).toThrow(
			ReadBudgetSpent,
		);
	});
});
