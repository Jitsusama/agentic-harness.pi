/**
 * pi-record as a node or a window's program runs it: node running the
 * script as it stands, its ask on stdin, in a home of its own whose
 * sessions folder holds logs written for the test.
 */

import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as later } from "node:timers/promises";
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

/** pi-record started, with nothing reading what it says. */
function started(): ChildProcessWithoutNullStreams {
	const child = spawn(
		"node",
		["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", SCRIPT],
		{ env: { PATH: process.env.PATH, HOME: home } },
	);
	running.push(child);
	child.stdin.on("error", () => {});
	return child;
}

/**
 * Writes the log of session `s1` as entries of a kilobyte each, just
 * past the eight megabytes one part of a record holds, so its last
 * part is a line or two; gives the last entry's id.
 */
function writeLongLog(): string {
	const count = Math.ceil((8 * 1024 * 1024) / 1024) + 1;
	const entries = Array.from({ length: count }, (_, at) =>
		typed(`e${at}`, "x".repeat(1024)),
	);
	writeLog(sessions(), "2026-12-09T10-00-00-000Z_s1.jsonl", entries);
	return `e${count - 1}`;
}

/** pi-record started, with what it says read a line at a time. */
function piRecord() {
	const child = started();
	let stderr = "";
	child.stderr.on("data", (part) => {
		stderr += String(part);
	});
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
		"says the newest entries asked for, lean, with the earliest of them and that more lies before",
		RUN_WITHIN,
		async () => {
			const whole = {
				type: "message",
				id: "e2",
				timestamp: "2026-12-09T10:00:01.000Z",
				message: {
					role: "assistant",
					content: [{ type: "text", text: "It ran." }],
					usage: { input: 12, output: 3 },
				},
			};
			writeLog(sessions(), "2026-12-09T10-00-00-000Z_s1.jsonl", [
				typed("e1", "Run the gate"),
				whole,
			]);
			const run = piRecord();
			run.child.stdin.end(
				`${JSON.stringify({ session: "s1", lean: true, last: 1 })}\n`,
			);

			const ran = await run.whole();

			// What lean leaves out is gone, so the word reached the reader.
			expect(ran.said).toEqual([
				{ type: "page", last: 1, lean: true },
				{ type: "header", header: HEADER },
				{ type: "entry", entry: replied("e2", "It ran.") },
				{ type: "caught-up", last: "e2", first: "e2", earlier: true },
			]);
			expect(ran.code).toBe(0);
			expect(ran.stderr).toBe("");
		},
	);

	it(
		"ends 2 and says nothing where it is asked for what lies before an entry with no count",
		RUN_WITHIN,
		async () => {
			writeLog(sessions(), "2026-12-09T10-00-00-000Z_s1.jsonl", [
				typed("e1", "Run the gate"),
			]);
			const run = piRecord();
			run.child.stdin.end(
				`${JSON.stringify({ session: "s1", before: "e1" })}\n`,
			);

			const ran = await run.whole();

			expect(ran.said).toEqual([]);
			expect(ran.code).toBe(2);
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
		"says the end of a long log, and that it is caught up, to an asker slow to read, who keeps stdin open",
		RUN_WITHIN,
		async () => {
			const last = writeLongLog();
			const child = started();
			child.stdin.write(`${JSON.stringify({ session: "s1" })}\n`);
			const ended = new Promise<number | null>((resolve) => {
				child.on("close", (code) => resolve(code));
			});
			// Lets it fill the pipe and wait on its reader before any is read.
			await later(300);

			const parts: Buffer[] = [];
			for await (const part of child.stdout) {
				parts.push(part);
				// A slow reader: the pipe stays full as the program ends.
				await later(1);
			}
			const said = Buffer.concat(parts).toString("utf8");

			expect(said.slice(said.lastIndexOf("\n", said.length - 2) + 1)).toBe(
				`${JSON.stringify({ type: "caught-up", last })}\n`,
			);
			expect(await ended).toBe(0);
		},
	);

	it(
		"ends once its asker closes stdin, though the asker stopped reading with more to say",
		RUN_WITHIN,
		async () => {
			writeLongLog();
			const child = started();
			const ended = new Promise<number | null | "still running">((resolve) => {
				child.on("close", (code) => resolve(code));
			});
			child.stdin.write(`${JSON.stringify({ session: "s1", follow: true })}\n`);
			// Lets it fill the pipe nobody reads and wait there.
			await later(500);

			child.stdin.end();

			// Well past the quarter second it reads a followed log every.
			expect(
				await Promise.race([ended, later(5_000, "still running" as const)]),
			).toBe(0);
		},
	);

	it(
		"keeps a separator of lines inside an entry off its output, so a line is an entry whatever ends lines for its reader",
		RUN_WITHIN,
		async () => {
			const entry = typed("e1", "one\u2028two\u2029three\u0085four");
			writeLog(sessions(), "2026-12-09T10-00-00-000Z_s1.jsonl", [entry]);
			const child = started();
			child.stdin.end(`${JSON.stringify({ session: "s1" })}\n`);
			const parts: Buffer[] = [];
			for await (const part of child.stdout) parts.push(part);
			const said = Buffer.concat(parts).toString("utf8");

			expect(/[\u2028\u2029\u0085]/.test(said), "a separator").toBe(false);
			expect(
				said
					.split("\n")
					.slice(0, 3)
					.map((one) => JSON.parse(one)),
			).toEqual([
				{ type: "header", header: HEADER },
				{ type: "entry", entry },
				{ type: "caught-up", last: "e1" },
			]);
		},
	);

	it(
		"ends badly, saying why and nothing on its output, where its sessions folder can't be listed",
		RUN_WITHIN,
		async () => {
			const run = piRecord();
			run.child.stdin.end(JSON.stringify({ session: "none" }));

			const ran = await run.whole();

			expect(ran.said).toEqual([]);
			expect(ran.code).toBe(1);
			expect(ran.stderr).toContain("can't be listed");
		},
	);

	it(
		"is caught up with nothing for a session with no log here",
		RUN_WITHIN,
		async () => {
			mkdirSync(sessions(), { recursive: true });
			const run = piRecord();
			run.child.stdin.end(JSON.stringify({ session: "none" }));

			const ran = await run.whole();

			expect(ran.said).toEqual([{ type: "caught-up" }]);
			expect(ran.code).toBe(0);
		},
	);

	it(
		"says first that a page follows where a count was asked for, and never where none was",
		RUN_WITHIN,
		async () => {
			writeLog(sessions(), "2026-12-09T10-00-00-000Z_s1.jsonl", [
				typed("e1", "One"),
				typed("e2", "Two"),
				typed("e3", "Three"),
			]);
			const asked = async (ask: object): Promise<unknown[]> => {
				const run = piRecord();
				run.child.stdin.end(`${JSON.stringify(ask)}\n`);
				return (await run.whole()).said;
			};

			expect(await asked({ session: "s1", last: 2, before: "e3" })).toEqual([
				{ type: "page", last: 2, before: "e3" },
				{ type: "header", header: HEADER },
				{ type: "entry", entry: typed("e1", "One") },
				{ type: "entry", entry: typed("e2", "Two") },
				{ type: "caught-up", first: "e1", earlier: false },
			]);
			expect((await asked({ session: "s1" }))[0]).toEqual({
				type: "header",
				header: HEADER,
			});
			expect((await asked({ session: "s1", lean: true }))[0]).toEqual({
				type: "header",
				header: HEADER,
			});
		},
	);

	it(
		"says a page follows for a session with no log here, before it is caught up with nothing",
		RUN_WITHIN,
		async () => {
			mkdirSync(sessions(), { recursive: true });
			const run = piRecord();
			run.child.stdin.end(JSON.stringify({ session: "none", last: 300 }));

			const ran = await run.whole();

			expect(ran.said).toEqual([
				{ type: "page", last: 300 },
				{ type: "caught-up" },
			]);
			expect(ran.code).toBe(0);
		},
	);

	it(
		"says no page where the ask is refused, the folder can't be listed or the log found can't be read",
		RUN_WITHIN,
		async () => {
			const asked = async (ask: object) => {
				const run = piRecord();
				run.child.stdin.end(`${JSON.stringify(ask)}\n`);
				return run.whole();
			};

			// No sessions folder yet: a count that is asked rightly ends 1.
			const unlisted = await asked({ session: "s1", last: 3 });
			mkdirSync(sessions(), { recursive: true });
			const refused = await asked({ session: "s1", last: 0 });
			// A log nobody may open is found, and can't be read.
			const log = writeLog(sessions(), "2026-12-09T10-00-00-000Z_s1.jsonl", [
				typed("e1", "One"),
			]);
			chmodSync(log, 0);
			const unread = await asked({ session: "s1", last: 3 });

			expect(unlisted.said).toEqual([]);
			expect(unlisted.code).toBe(1);
			expect(unlisted.stderr).toContain("can't be listed");
			expect(refused.said).toEqual([]);
			expect(refused.code).toBe(2);
			// An account that may open any file reads the log all the same.
			if (process.getuid?.() !== 0) {
				expect(unread.said).toEqual([]);
				expect(unread.code).toBe(1);
				expect(unread.stderr).toContain("can't be opened or read");
			}
		},
	);

	it(
		"says a page follows once on a followed record, whatever lands after",
		RUN_WITHIN,
		async () => {
			const log = writeLog(sessions(), "2026-12-09T10-00-00-000Z_s1.jsonl", [
				typed("e1", "One"),
				typed("e2", "Two"),
			]);
			const run = piRecord();
			run.child.stdin.write(
				`${JSON.stringify({ session: "s1", last: 1, follow: true })}\n`,
			);
			const first = [
				await run.next(),
				await run.next(),
				await run.next(),
				await run.next(),
			];

			addToLog(log, [typed("e3", "Three")]);
			const third = await run.next();
			addToLog(log, [typed("e4", "Four")]);
			const fourth = await run.next();
			run.child.stdin.end();

			expect(first).toEqual([
				{ type: "page", last: 1 },
				{ type: "header", header: HEADER },
				{ type: "entry", entry: typed("e2", "Two") },
				{ type: "caught-up", last: "e2", first: "e2", earlier: true },
			]);
			expect(third).toEqual({ type: "entry", entry: typed("e3", "Three") });
			expect(fourth).toEqual({ type: "entry", entry: typed("e4", "Four") });
			expect(await run.ended).toBe(0);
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
