/**
 * How the lent check reads vitest's reports: which test files failed, and
 * which failures at the head the commit it was cut from doesn't share.
 */

import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	failuresOf,
	main,
	newFailures,
} from "../../scripts/lent-check-failed.ts";

const made: string[] = [];
afterEach(() => {
	for (const folder of made.splice(0)) rmSync(folder, { recursive: true });
});

/** A case in a report, by its full name and how it ended. */
type Case = readonly [name: string, status: "passed" | "failed" | "skipped"];

/**
 * Writes a vitest JSON report of `files`, each named from `root`, as
 * `name` in a fresh folder, and answers its path.
 */
function report(
	root: string,
	files: Record<string, { status: string; cases: readonly Case[] }>,
): string {
	const folder = mkdtempSync(join(tmpdir(), "lent-check-failed-"));
	made.push(folder);
	const path = join(folder, "report.json");
	writeFileSync(
		path,
		JSON.stringify({
			numFailedTests: 1,
			testResults: Object.entries(files).map(([file, { status, cases }]) => ({
				name: join(root, file),
				status,
				assertionResults: cases.map(([fullName, caseStatus]) => ({
					fullName,
					status: caseStatus,
				})),
			})),
		}),
	);
	return path;
}

/** Runs the script on `words` from `root`, answering its output and exit. */
function run(
	root: string,
	words: readonly string[],
): { out: string; code: number } {
	let out = "";
	const code = main(words, root, {
		out: (line) => {
			out += `${line}\n`;
		},
		err: () => undefined,
	});
	return { out, code };
}

describe("lent-check-failed.ts", () => {
	it("names each case that failed, and a file that failed with none", () => {
		const path = report("/head", {
			"tests/a.test.ts": {
				status: "failed",
				cases: [
					["a passes", "passed"],
					["a fails", "failed"],
				],
			},
			"tests/b.test.ts": { status: "failed", cases: [] },
			"tests/c.test.ts": { status: "passed", cases: [["c", "passed"]] },
		});
		expect(failuresOf(path, "/head")).toEqual([
			{ file: "tests/a.test.ts", name: "a fails" },
			{ file: "tests/b.test.ts", name: "(the file itself)" },
		]);
	});

	it("reads a file from a root reached through a link as from the folder it names", () => {
		const folder = mkdtempSync(join(tmpdir(), "lent-check-failed-real-"));
		made.push(folder);
		mkdirSync(join(folder, "tests"));
		writeFileSync(join(folder, "tests", "a.test.ts"), "");
		const link = `${folder}-link`;
		symlinkSync(folder, link);
		made.push(link);
		const path = report(realpathSync(folder), {
			"tests/a.test.ts": { status: "failed", cases: [["a", "failed"]] },
		});
		expect(failuresOf(path, link)).toEqual([
			{ file: "tests/a.test.ts", name: "a" },
		]);
	});

	it("reads no failures from a report that isn't vitest's, or isn't there", () => {
		const folder = mkdtempSync(join(tmpdir(), "lent-check-failed-"));
		made.push(folder);
		writeFileSync(join(folder, "half.json"), '{"testResults": [');
		writeFileSync(join(folder, "other.json"), '{"results": []}');
		expect(failuresOf(join(folder, "half.json"), folder)).toBeUndefined();
		expect(failuresOf(join(folder, "other.json"), folder)).toBeUndefined();
		expect(failuresOf(join(folder, "gone.json"), folder)).toBeUndefined();
	});

	it("keeps only what fails at the head and not at the base, from either root", () => {
		const head = failuresOf(
			report("/head", {
				"tests/shared.test.ts": { status: "failed", cases: [["s", "failed"]] },
				"tests/new.test.ts": { status: "failed", cases: [["n", "failed"]] },
			}),
			"/head",
		);
		const base = failuresOf(
			report("/base", {
				"tests/shared.test.ts": { status: "failed", cases: [["s", "failed"]] },
				"tests/new.test.ts": { status: "passed", cases: [["n", "passed"]] },
			}),
			"/base",
		);
		expect(newFailures(head ?? [], base)).toEqual([
			{ file: "tests/new.test.ts", name: "n" },
		]);
		expect(newFailures(head ?? [], undefined), "no base report").toEqual(head);
	});

	it("prints each failed file once, and fails only on a failure the base doesn't share", () => {
		const root = mkdtempSync(join(tmpdir(), "lent-check-failed-root-"));
		made.push(root);
		const failing = {
			"tests/a.test.ts": {
				status: "failed",
				cases: [
					["one", "failed"],
					["two", "failed"],
				] as const,
			},
		};
		const head = report(root, failing);
		expect(run(root, ["files", head])).toEqual({
			out: "tests/a.test.ts\n",
			code: 0,
		});
		const sameAtBase = report("/base", failing);
		expect(run(root, ["new", head, sameAtBase, "/base"])).toEqual({
			out: "",
			code: 0,
		});
		const fixedAtBase = report("/base", {
			"tests/a.test.ts": { status: "failed", cases: [["one", "failed"]] },
		});
		expect(run(root, ["new", head, fixedAtBase, "/base"])).toEqual({
			out: "tests/a.test.ts > two\n",
			code: 1,
		});
		expect(
			run(root, ["new", head, join(root, "none.json"), "/base"]).code,
			"a base that left no report",
		).toBe(1);
		expect(run(root, ["files", join(root, "none.json")]).code).toBe(2);
	});
});
