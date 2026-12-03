/**
 * A review command or ledger read that runs past a few seconds leaves a
 * line saying what it was and how long it took; a fast one leaves none.
 */

import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	truncateSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	REVIEW_COMMANDS,
	reviewExec,
	runCommandsWith,
} from "../../../extensions/review-integration/commands.ts";
import {
	councilFirst,
	witnessCouncilsWith,
} from "../../../extensions/review-integration/reviewed-first.ts";
import {
	logSlowCallsTo,
	noteIfSlow,
	SLOW_MS,
	timedRead,
} from "../../../extensions/review-integration/slow-calls.ts";

let folder: string;
let log: string;

/** The clock reads `times` in turn, one a call to Date.now. */
function clockReads(...times: number[]): void {
	const spy = vi.spyOn(Date, "now");
	for (const time of times) spy.mockReturnValueOnce(time);
}

/** The lines written so far. */
function lines(): Record<string, unknown>[] {
	if (!existsSync(log)) return [];
	return readFileSync(log, "utf8")
		.split("\n")
		.filter(Boolean)
		.map((line) => JSON.parse(line) as Record<string, unknown>);
}

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "slow-calls-"));
	log = join(folder, "review", "slow-calls.jsonl");
	logSlowCallsTo(log);
	runCommandsWith({
		exec: async () => ({ code: 0, stdout: "", stderr: "", killed: false }),
	});
});

afterEach(() => {
	witnessCouncilsWith(undefined);
	runCommandsWith(undefined);
	logSlowCallsTo(undefined);
	vi.restoreAllMocks();
	rmSync(folder, { recursive: true, force: true });
});

describe("the review commands' slow-call log", () => {
	it("writes a command that ran past the bound, with what ran and how long", async () => {
		clockReads(1000, 1000 + SLOW_MS + 1);
		await reviewExec("git", ["-C", "/src/world", "rev-list", "main..head"]);

		expect(lines()).toEqual([
			{
				at: new Date(1000).toISOString(),
				what: "git",
				args: ["-C", "/src/world", "rev-list", "main..head"],
				ms: SLOW_MS + 1,
				code: 0,
			},
		]);
	});

	it("writes nothing for a command under the bound", async () => {
		clockReads(1000, 1000 + SLOW_MS - 1);
		await REVIEW_COMMANDS.exec("git", ["status", "--porcelain"]);

		expect(lines(), "a fast command was written down").toEqual([]);
	});

	it("keeps a command's first arguments, each cut short", async () => {
		clockReads(0, SLOW_MS);
		const long = "x".repeat(500);
		await reviewExec("gh", [long, "2", "3", "4", "5", "6", "7", "8", "9"]);

		const [line] = lines();
		const args = line?.args;
		expect(Array.isArray(args) && args.length, "arguments kept").toBe(8);
		expect(Array.isArray(args) && String(args[0]).length).toBe(203);
	});

	it("writes no credential a command carries", async () => {
		clockReads(0, SLOW_MS);
		const token = `ghs_${"a1B2".repeat(9)}`;
		await reviewExec("git", [
			"-c",
			"http.extraHeader=Authorization: Basic c2VjcmV0dmFsdWU=",
			"fetch",
			`https://x-access-token:${token}@github.com/o/r.git`,
			"https://someone:hunter2pass@example.com/r.git",
			// Outside any URL, for the scrubber alone to find.
			`token=${token}x`,
		]);

		const written = readFileSync(log, "utf8");
		expect(written, "a token in a remote or bare").not.toContain(token);
		expect(written, "a password in a remote").not.toContain("hunter2pass");
		expect(written, "a header's value").not.toContain("c2VjcmV0dmFsdWU");
		expect(written, "the header's name is kept").toContain("Authorization");
		expect(written, "where it went is kept").toContain("github.com/o/r.git");
	});

	it("times the own-council gate whole, however short its calls", async () => {
		witnessCouncilsWith(async () => true);
		vi.spyOn(Date, "now")
			.mockReturnValueOnce(0)
			.mockReturnValue(SLOW_MS * 3);
		const exec = async () => ({ code: 0, stdout: "", stderr: "" });

		await councilFirst(
			exec,
			{ repo: "github:o/r", checkout: "/c", base: "main", head: "topic" },
			"proposed for review",
		);

		expect(lines()).toEqual([
			{
				at: new Date(0).toISOString(),
				what: "the own-council gate on main..topic in /c",
				ms: SLOW_MS * 3,
			},
		]);
	});

	it("times a ledger read, even one that throws", async () => {
		clockReads(0, SLOW_MS * 2);
		await expect(
			timedRead("the ledgers asked of github:shop/world", () =>
				Promise.reject(new Error("torn")),
			),
		).rejects.toThrow("torn");

		expect(lines()).toEqual([
			{
				at: new Date(0).toISOString(),
				what: "the ledgers asked of github:shop/world",
				ms: SLOW_MS * 2,
			},
		]);
	});

	it("adds nothing once the log has grown past its ceiling", async () => {
		await noteIfSlow({ at: "then", what: "git", ms: SLOW_MS });
		truncateSync(log, 4 * 1024 * 1024);
		await noteIfSlow({ at: "now", what: "git", ms: SLOW_MS });

		expect(readFileSync(log, "utf8")).not.toContain('"now"');
	});

	it("costs the command nothing when the log can't be written", async () => {
		const blocker = join(folder, "blocker");
		writeFileSync(blocker, "");
		logSlowCallsTo(join(blocker, "slow-calls.jsonl"));
		clockReads(0, SLOW_MS);

		await expect(reviewExec("git", ["status"])).resolves.toMatchObject({
			code: 0,
		});
	});
});
