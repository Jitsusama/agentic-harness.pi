/**
 * pi-record as a node or a window's program runs it: node running the
 * script as it stands, its ask on stdin, in a home of its own whose
 * sessions folder holds logs written for the test.
 */

import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addToLog, replied, typed, writeLog } from "../support/written-logs.ts";

const SCRIPT = join(import.meta.dirname, "..", "..", "scripts", "pi-record.ts");

/** How long a run may take on a busy machine before it is given up on. */
const RUN_WITHIN = { timeout: 60_000 };

const HEADER = { type: "session", version: 3, cwd: "/src" };

let home: string;
let running: ChildProcessWithoutNullStreams[];

/** The folder pi keeps its logs in under the test's home. */
const sessions = (): string => join(home, ".pi", "agent", "sessions");

beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), "pi-record-home-"));
	running = [];
});

afterEach(() => {
	for (const child of running) child.kill("SIGKILL");
	rmSync(home, { recursive: true, force: true });
});

/** pi-record started, with what it says read a line at a time. */
function piRecord() {
	const child = spawn(
		"node",
		["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", SCRIPT],
		{ env: { PATH: process.env.PATH, HOME: home } },
	);
	running.push(child);
	let stderr = "";
	child.stderr.on("data", (part) => {
		stderr += String(part);
	});
	child.stdin.on("error", () => {});
	const lines = createInterface(child.stdout)[Symbol.asyncIterator]();
	const ended = new Promise<number | null>((resolve) => {
		child.on("close", (code) => resolve(code));
	});
	return {
		child,
		/** The next line it says, read as JSON; nothing once it ended. */
		async next(): Promise<unknown> {
			const line = await lines.next();
			return line.done ? undefined : JSON.parse(line.value);
		},
		/** Every line it says until it ends, and how it ended. */
		async whole(): Promise<{
			code: number | null;
			said: unknown[];
			stderr: string;
		}> {
			const said: unknown[] = [];
			for (
				let one = await this.next();
				one !== undefined;
				one = await this.next()
			)
				said.push(one);
			return { code: await ended, said, stderr };
		},
		ended,
	};
}

describe("pi-record", () => {
	it(
		"says a session's log a line each from after the entry asked, and ends well",
		RUN_WITHIN,
		async () => {
			const entries = [typed("e1", "Run the gate"), replied("e2", "It ran.")];
			writeLog(
				sessions(),
				"--src--/2026-12-09T10-00-00-000Z_s1.jsonl",
				entries,
			);
			const run = piRecord();
			run.child.stdin.end(
				`${JSON.stringify({ session: "s1", after: "e1" })}\n`,
			);

			const ran = await run.whole();

			expect(ran.said).toEqual([
				{ type: "header", header: HEADER },
				{ type: "entry", entry: entries[1] },
				{ type: "caught-up", last: "e2" },
			]);
			expect(ran.code).toBe(0);
			expect(ran.stderr).toBe("");
		},
	);

	it(
		"says each entry as it lands while its asker keeps stdin open, and ends well once it is closed",
		RUN_WITHIN,
		async () => {
			const log = writeLog(sessions(), "2026-12-09T10-00-00-000Z_s1.jsonl", [
				typed("e1", "Run the gate"),
			]);
			const run = piRecord();
			run.child.stdin.write(
				`${JSON.stringify({ session: "s1", follow: true })}\n`,
			);
			const first = [await run.next(), await run.next(), await run.next()];

			addToLog(log, [replied("e2", "It ran.")]);
			const landed = await run.next();
			run.child.stdin.end();

			expect(first).toEqual([
				{ type: "header", header: HEADER },
				{ type: "entry", entry: typed("e1", "Run the gate") },
				{ type: "caught-up", last: "e1" },
			]);
			expect(landed).toEqual({
				type: "entry",
				entry: replied("e2", "It ran."),
			});
			expect(await run.ended).toBe(0);
		},
	);

	it(
		"is caught up with nothing for a session with no log here",
		RUN_WITHIN,
		async () => {
			const run = piRecord();
			run.child.stdin.end(JSON.stringify({ session: "none" }));

			const ran = await run.whole();

			expect(ran.said).toEqual([{ type: "caught-up" }]);
			expect(ran.code).toBe(0);
		},
	);

	it(
		"says nothing on its output, ends badly and names nothing asked where the ask is out of shape",
		RUN_WITHIN,
		async () => {
			const run = piRecord();
			run.child.stdin.end(
				`${JSON.stringify({ session: "../secret-session" })}\n`,
			);

			const ran = await run.whole();

			expect(ran.code).toBe(2);
			expect(ran.said).toEqual([]);
			expect(ran.stderr).toContain("pi-record:");
			expect(ran.stderr).not.toContain("secret");
		},
	);
});
