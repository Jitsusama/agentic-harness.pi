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
	FRESH,
	failuresOf,
	main,
	newFailures,
} from "../../scripts/lent-check-failed.ts";

const made: string[] = [];
afterEach(() => {
	for (const folder of made.splice(0)) rmSync(folder, { recursive: true });
});

/** A case in a report, by its full name, how it ended and what it said. */
type Case = readonly [
	name: string,
	status: "passed" | "failed" | "skipped",
	said?: string,
];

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
				assertionResults: cases.map(([fullName, caseStatus, said]) => ({
					fullName,
					status: caseStatus,
					...(said === undefined ? {} : { failureMessages: [said] }),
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

	it("says a run counted no test only of a report that says so", () => {
		const folder = mkdtempSync(join(tmpdir(), "lent-check-failed-"));
		made.push(folder);
		const none = join(folder, "none.json");
		const some = join(folder, "some.json");
		const uncounted = join(folder, "uncounted.json");
		const unloaded = join(folder, "unloaded.json");
		// Every file failed to load: no test counted, but each file named.
		writeFileSync(
			unloaded,
			'{"numTotalTests": 0, "testResults": [{"name": "/r/tests/a.test.ts", "status": "failed", "assertionResults": []}]}',
		);
		writeFileSync(none, '{"numTotalTests": 0, "testResults": []}');
		writeFileSync(some, '{"numTotalTests": 3, "testResults": []}');
		writeFileSync(uncounted, '{"testResults": []}');

		expect(run(folder, ["none", none]).code, "none ran").toBe(0);
		expect(run(folder, ["none", some]).code, "some ran").toBe(1);
		expect(run(folder, ["none", uncounted]).code, "no count").toBe(1);
		expect(run(folder, ["none", unloaded]).code, "files that ran").toBe(1);
		expect(run(folder, ["none", join(folder, "gone")]).code, "no report").toBe(
			1,
		);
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

	it("excuses a package rule's failure only where the base fails it the same way", () => {
		const rule = (root: string, said: string) =>
			failuresOf(
				report(root, {
					"tests/package/rule.test.ts": {
						status: "failed",
						cases: [["holds", "failed", said]],
					},
					"tests/timing.test.ts": {
						status: "failed",
						cases: [["is quick", "failed", said]],
					},
				}),
				root,
			) ?? [];
		const base = rule(
			"/base",
			"AssertionError: expected [ '/base/a.ts' ] to be empty\n    at /base/tests/package/rule.test.ts:9:1",
		);
		const same = rule(
			"/head",
			"AssertionError: expected [ '/head/a.ts' ] to be empty\n    at /head/tests/package/rule.test.ts:12:5",
		);
		const more = rule(
			"/head",
			"AssertionError: expected [ '/head/a.ts', '/head/b.ts' ] to be empty\n    at /head/x:1:1",
		);

		expect(newFailures(same, base)).toEqual([]);
		expect(newFailures(more, base).map((each) => each.file)).toEqual([
			"tests/package/rule.test.ts",
		]);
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
			code: FRESH,
		});
		expect(FRESH, "apart from node's exit for a crash").not.toBe(1);
		expect(
			run(root, ["new", head, join(root, "none.json"), "/base"]).code,
			"a base that left no report",
		).toBe(FRESH);
		expect(run(root, ["files", join(root, "none.json")]).code).toBe(2);
	});

	it("counts a file it was asked for that the report doesn't hold as ended as failed", () => {
		const root = mkdtempSync(join(tmpdir(), "lent-check-failed-root-"));
		made.push(root);
		const head = report(root, {
			"tests/ran.test.ts": { status: "passed", cases: [["r", "passed"]] },
			"tests/pending.test.ts": {
				status: "pending",
				cases: [["p", "skipped"]],
			},
		});
		const asked = join(root, "asked");
		writeFileSync(
			asked,
			"tests/ran.test.ts\ntests/pending.test.ts\ntests/left-out.test.ts\n",
		);
		expect(run(root, ["files", head, asked])).toEqual({
			out: "tests/pending.test.ts\ntests/left-out.test.ts\n",
			code: 0,
		});
		expect(run(root, ["files", head]), "asked for nothing").toEqual({
			out: "",
			code: 0,
		});
		const base = report("/base", {});
		expect(run(root, ["new", head, base, "/base", asked])).toEqual({
			out: "tests/pending.test.ts > (the file itself)\ntests/left-out.test.ts > (the file itself)\n",
			code: FRESH,
		});
	});
});
