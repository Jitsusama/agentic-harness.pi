/**
 * pi-recall as a node runs it: node running the script as it stands,
 * its ask on stdin, in a home of its own whose sessions folder holds
 * logs written for the test.
 */

import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { replied, typed, writeLog } from "../support/written-logs.ts";

const SCRIPT = join(import.meta.dirname, "..", "..", "scripts", "pi-recall.ts");

/** How long a run may take on a busy machine before it is given up on. */
const RUN_WITHIN = { timeout: 60_000 };

let home: string;

/** The folder pi keeps its logs in under the test's home. */
const sessions = (): string => join(home, ".pi", "agent", "sessions");

beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), "pi-recall-home-"));
});

afterEach(() => {
	rmSync(home, { recursive: true, force: true });
});

/** Runs pi-recall with `sent` on stdin, and says how it ended. */
function piRecall(
	sent: string,
	env: Record<string, string> = {},
): Promise<{ code: number | null; stdout: string; stderr: string }> {
	const child = spawn(
		"node",
		["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", SCRIPT],
		{ env: { PATH: process.env.PATH, HOME: home, ...env } },
	);
	let stdout = "";
	let stderr = "";
	child.stdout.on("data", (part) => {
		stdout += String(part);
	});
	child.stderr.on("data", (part) => {
		stderr += String(part);
	});
	// A run that stops reading a long ask closes its end first.
	child.stdin.on("error", () => {});
	child.stdin.end(sent);
	return new Promise((resolve) => {
		child.on("close", (code) => resolve({ code, stdout, stderr }));
	});
}

/** An ask for `word` in each of `ids`, its asker waiting `within` ms. */
function ask(ids: readonly string[], word: string, within = 20_000): string {
	return JSON.stringify({
		ask: "recall",
		sessions: ids.map((id) => ({ id, all: [word], any: [] })),
		most: 20,
		within,
	});
}

describe("pi-recall", () => {
	it(
		"answers on one line what the sessions asked of wrote, and ends well",
		RUN_WITHIN,
		async () => {
			writeLog(sessions(), "--src--/2026-12-09T10-00-00-000Z_s1.jsonl", [
				typed("e1", "Run the gate"),
				replied("e2", "The gate ran.\u2028It is green."),
			]);
			const ran = await piRecall(ask(["s1", "s2"], "gate"));
			expect(ran.code).toBe(0);
			expect(ran.stdout.endsWith("\n"), "the answer ends its line").toBe(true);
			expect(ran.stdout.trimEnd().split("\n").length).toBe(1);
			expect(JSON.parse(ran.stdout)).toEqual({
				recalled: [
					{
						id: "s1",
						lines: [
							{
								entry: "e2",
								nth: 0,
								who: "model",
								text: "The gate ran. It is green.",
							},
							{ entry: "e1", nth: 0, who: "person", text: "Run the gate" },
						],
						older: 0,
					},
				],
				unread: ["s2"],
			});
			expect(ran.stderr).toBe("");
		},
	);

	it(
		"reads the folder a variable names for pi's logs",
		RUN_WITHIN,
		async () => {
			const elsewhere = join(home, "logs");
			writeLog(elsewhere, "2026-12-09T10-00-00-000Z_s1.jsonl", [
				typed("e1", "the gate"),
			]);
			const ran = await piRecall(ask(["s1"], "gate"), {
				PI_CODING_AGENT_SESSION_DIR: elsewhere,
			});
			expect(ran.code).toBe(0);
			expect(JSON.parse(ran.stdout).unread).toEqual([]);
		},
	);

	it(
		"says nothing on its output, ends badly and names no word where the ask is out of shape",
		RUN_WITHIN,
		async () => {
			const ran = await piRecall(
				JSON.stringify({
					ask: "recall",
					sessions: [{ id: "../secret-session", all: ["hunter2"] }],
				}),
			);
			expect(ran.code).toBe(2);
			expect(ran.stdout).toBe("");
			expect(ran.stderr).toContain("pi-recall:");
			expect(ran.stderr).not.toContain("hunter2");
			expect(ran.stderr).not.toContain("secret-session");
		},
	);

	it(
		"ends badly on an ask that is no JSON, or one past what an ask may be",
		RUN_WITHIN,
		async () => {
			const none = await piRecall("recall, please");
			expect(none.code).toBe(2);
			expect(none.stdout).toBe("");
			// An ask it would answer, were it not past the most read.
			writeLog(sessions(), "2026-12-09T10-00-00-000Z_s1.jsonl", [
				typed("e1", "the gate"),
			]);
			const long = await piRecall(
				`${" ".repeat(300 * 1024)}${ask(["s1"], "gate")}`,
			);
			expect(long.code).toBe(2);
			expect(long.stdout).toBe("");
			expect(long.stderr).toContain("runs past");
		},
	);

	it(
		"answers each session as unread, and ends well, where its asker's wait is all but over",
		RUN_WITHIN,
		async () => {
			writeLog(sessions(), "2026-12-09T10-00-00-000Z_s1.jsonl", [
				typed("e1", "the gate"),
			]);
			// A wait of a millisecond is over before node has started.
			const ran = await piRecall(ask(["s1"], "gate", 1));
			expect(ran.code).toBe(0);
			expect(JSON.parse(ran.stdout)).toEqual({ recalled: [], unread: ["s1"] });
		},
	);

	it(
		"ends badly, saying why and answering nothing, where the sessions folder can't be listed",
		RUN_WITHIN,
		async () => {
			const ran = await piRecall(ask(["secret-session"], "hunter2"));
			expect(ran.code).toBe(1);
			expect(ran.stdout).toBe("");
			expect(ran.stderr).toContain("can't be listed");
			expect(ran.stderr).not.toContain("hunter2");
			expect(ran.stderr).not.toContain("secret-session");
		},
	);

	it("writes no file", RUN_WITHIN, async () => {
		writeLog(sessions(), "2026-12-09T10-00-00-000Z_s1.jsonl", [
			typed("e1", "the gate"),
		]);
		const before = readdirSync(home, { recursive: true }).sort();
		const ran = await piRecall(ask(["s1"], "gate"));
		expect(ran.code).toBe(0);
		expect(JSON.parse(ran.stdout).unread).toEqual([]);
		expect(readdirSync(home, { recursive: true }).sort()).toEqual(before);
	});
});
