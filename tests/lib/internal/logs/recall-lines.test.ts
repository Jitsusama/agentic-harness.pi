/**
 * What sessions on a machine wrote that answers a recall, read from a
 * folder of logs written for each test as pi writes its own.
 */

import { appendFileSync, mkdirSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RecallAsk } from "../../../../lib/internal/logs/recall-ask.ts";
import {
	type RecallAnswer,
	recalled,
	sessionsFolder,
} from "../../../../lib/internal/logs/recall-lines.ts";
import {
	addToLog,
	logsFolder,
	replied,
	typed,
	writeLog,
} from "../../../support/written-logs.ts";

let folder: string;

beforeEach(() => {
	folder = logsFolder("recall");
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

/** An ask for `words` in each of `ids`, `over` laid on it. */
function asking(
	ids: readonly string[],
	words: readonly string[],
	over: Partial<RecallAsk> = {},
): RecallAsk {
	return {
		sessions: ids.map((id) => ({ id, all: words, any: [] })),
		most: 20,
		within: 10_000,
		...over,
	};
}

/** The answer to `ask` from the test's folder, read with time to spare. */
function answer(ask: RecallAsk): RecallAnswer {
	return recalled(ask, { folder, until: Date.now() + 60_000 });
}

/** The texts found for the first session answered, as they are ordered. */
function texts(found: RecallAnswer): string[] {
	return (found.recalled[0]?.lines ?? []).map((line) => line.text);
}

describe("what a session wrote that answers a recall", () => {
	it("gives the lines that hold the word, the newest first", () => {
		writeLog(folder, "--src--/2026-12-09T10-00-00-000Z_s1.jsonl", [
			typed("e1", "Run the gate"),
			replied("e2", "## Done\n\nThe gate ran.\nNothing else did."),
			typed("e3", "And the other one?"),
			replied("e4", "The other GATE is red."),
		]);
		expect(answer(asking(["s1"], ["gate"]))).toEqual({
			recalled: [
				{
					id: "s1",
					lines: [
						{
							entry: "e4",
							nth: 0,
							who: "model",
							text: "The other GATE is red.",
						},
						{ entry: "e2", nth: 1, who: "model", text: "The gate ran." },
						{ entry: "e1", nth: 0, who: "person", text: "Run the gate" },
					],
					older: 0,
				},
			],
			unread: [],
		});
	});

	it("wants every word of all and, where any are named, one of them", () => {
		writeLog(folder, "2026-12-09T10-00-00-000Z_s1.jsonl", [
			typed("e1", "the gate is red"),
			typed("e2", "the gate is green"),
			typed("e3", "the gate is open"),
			typed("e4", "red and green"),
		]);
		const ask: RecallAsk = {
			sessions: [{ id: "s1", all: ["gate"], any: ["red", "green"] }],
			most: 20,
			within: 10_000,
		};
		expect(texts(answer(ask))).toEqual([
			"the gate is green",
			"the gate is red",
		]);
	});

	it("reads nothing a tool printed or was called with", () => {
		writeLog(folder, "2026-12-09T10-00-00-000Z_s1.jsonl", [
			{
				type: "message",
				id: "e1",
				message: {
					role: "assistant",
					content: [
						{ type: "thinking", thinking: "the token is sk-THOUGHT" },
						{
							type: "toolCall",
							id: "c1",
							name: "bash",
							arguments: { command: "echo sk-CALLED" },
						},
					],
				},
			},
			{
				type: "message",
				id: "e2",
				message: {
					role: "toolResult",
					content: [{ type: "text", text: "sk-PRINTED" }],
				},
			},
		]);
		expect(answer(asking(["s1"], ["sk-"]))).toEqual({
			recalled: [{ id: "s1", lines: [], older: 0 }],
			unread: [],
		});
	});

	it("gives the newest lines up to the most asked, and counts the older", () => {
		const entries = Array.from({ length: 30 }, (_, nth) =>
			typed(`e${nth}`, `the gate, run ${nth}`),
		);
		writeLog(folder, "2026-12-09T10-00-00-000Z_s1.jsonl", entries);
		const found = answer(asking(["s1"], ["gate"], { most: 5 }));
		expect(texts(found)).toEqual([
			"the gate, run 29",
			"the gate, run 28",
			"the gate, run 27",
			"the gate, run 26",
			"the gate, run 25",
		]);
		expect(found.recalled[0]?.older).toBe(25);
	});

	it("finds no word past where a long line is cut", () => {
		writeLog(folder, "2026-12-09T10-00-00-000Z_s1.jsonl", [
			typed("e1", `${"word ".repeat(120)}needle`),
		]);
		expect(texts(answer(asking(["s1"], ["needle"])))).toEqual([]);
	});

	it("leaves a line still being written for the next read", () => {
		const log = writeLog(folder, "2026-12-09T10-00-00-000Z_s1.jsonl", [
			typed("e1", "the gate"),
		]);
		appendFileSync(log, JSON.stringify(typed("e2", "half a gate")));
		expect(texts(answer(asking(["s1"], ["gate"])))).toEqual(["the gate"]);
	});
});

describe("which logs are a session's", () => {
	it("finds a log in the folder or a folder of it, and no deeper", () => {
		writeLog(folder, "2026-12-09T10-00-00-000Z_top.jsonl", [
			typed("e1", "gate"),
		]);
		writeLog(folder, "--src--/2026-12-09T10-00-00-000Z_in.jsonl", [
			typed("e1", "gate"),
		]);
		writeLog(folder, "--src--/deeper/2026-12-09T10-00-00-000Z_deep.jsonl", [
			typed("e1", "gate"),
		]);
		const found = answer(asking(["top", "in", "deep", "none"], ["gate"]));
		expect(found.recalled.map((one) => one.id)).toEqual(["top", "in"]);
		expect(found.unread).toEqual(["deep", "none"]);
	});

	it("reads no log that is a link", () => {
		const real = writeLog(folder, "elsewhere/kept.txt", [typed("e1", "gate")]);
		mkdirSync(join(folder, "--src--"), { recursive: true });
		symlinkSync(
			real,
			join(folder, "--src--", "2026-12-09T10-00-00-000Z_s1.jsonl"),
		);
		expect(answer(asking(["s1"], ["gate"])).unread).toEqual(["s1"]);
	});

	it("reads back through the logs a log rolled over from, each entry once", () => {
		const first = writeLog(
			folder,
			"--src--/2026-12-07T10-00-00-000Z_s0.jsonl",
			[typed("a1", "the first gate"), replied("a2", "the first gate ran")],
		);
		const second = writeLog(
			folder,
			"--src--/2026-12-08T10-00-00-000Z_s1.jsonl",
			[replied("a2", "the first gate ran"), typed("b1", "the second gate")],
			first,
		);
		writeLog(
			folder,
			"--src--/2026-12-09T10-00-00-000Z_s2.jsonl",
			[typed("b1", "the second gate"), typed("c1", "the third gate")],
			// Named by another folder than it is in: its name alone is read.
			join("/another/machine", second.slice(folder.length)),
		);
		const found = answer(asking(["s2"], ["gate"]));
		expect(texts(found)).toEqual([
			"the third gate",
			"the second gate",
			"the first gate ran",
			"the first gate",
		]);
		expect(found.recalled[0]?.older).toBe(0);
	});

	it("reads no older log once the most asked is found, and says more may hold it", () => {
		const first = writeLog(folder, "2026-12-08T10-00-00-000Z_s0.jsonl", [
			typed("a1", "an older gate"),
		]);
		writeLog(
			folder,
			"2026-12-09T10-00-00-000Z_s1.jsonl",
			[typed("b1", "one gate"), typed("b2", "two gates")],
			first,
		);
		const found = answer(asking(["s1"], ["gate"], { most: 2 }));
		expect(texts(found)).toEqual(["two gates", "one gate"]);
		expect(found.recalled[0]?.older).toBe("more");
	});

	it("counts what this machine holds where a log before is not on it", () => {
		writeLog(
			folder,
			"2026-12-09T10-00-00-000Z_s1.jsonl",
			[typed("b1", "one gate")],
			"/another/machine/2026-12-08T10-00-00-000Z_gone.jsonl",
		);
		expect(answer(asking(["s1"], ["gate"])).recalled[0]?.older).toBe(0);
	});

	it("reads back through no more than eight logs", () => {
		let parent: string | undefined;
		for (let nth = 0; nth <= 10; nth += 1) {
			parent = writeLog(
				folder,
				`2026-12-09T10-00-00-000Z_r${nth}.jsonl`,
				[typed(`e${nth}`, `gate ${nth}`)],
				parent,
			);
		}
		const found = answer(asking(["r10"], ["gate"]));
		expect(texts(found)).toEqual(
			[10, 9, 8, 7, 6, 5, 4, 3, 2].map((nth) => `gate ${nth}`),
		);
		expect(found.recalled[0]?.older).toBe("more");
	});

	it("stops at a log that names itself as what it rolled over from", () => {
		const path = join(folder, "2026-12-09T10-00-00-000Z_s1.jsonl");
		writeLog(
			folder,
			"2026-12-09T10-00-00-000Z_s1.jsonl",
			[typed("e1", "gate")],
			path,
		);
		expect(answer(asking(["s1"], ["gate"])).recalled[0]?.older).toBe(0);
	});
});

describe("what a read is held to", () => {
	it("leaves unread each session it has no time for", () => {
		writeLog(folder, "2026-12-09T10-00-00-000Z_s1.jsonl", [
			typed("e1", "gate"),
		]);
		writeLog(folder, "2026-12-09T10-00-00-000Z_s2.jsonl", [
			typed("e1", "gate"),
		]);
		// The clock is asked once before each log is opened, and passes
		// the read's end after the first.
		let asked = 0;
		const found = recalled(asking(["s1", "s2"], ["gate"]), {
			folder,
			until: 1_000,
			now: () => {
				asked += 1;
				return asked > 1 ? 2_000 : 0;
			},
		});
		expect(found.recalled.map((one) => one.id)).toEqual(["s1"]);
		expect(found.unread).toEqual(["s2"]);
	});

	it("gives what it found, and says more may hold it, where time ends in an older log", () => {
		const first = writeLog(folder, "2026-12-08T10-00-00-000Z_s0.jsonl", [
			typed("a1", "an older gate"),
		]);
		writeLog(
			folder,
			"2026-12-09T10-00-00-000Z_s1.jsonl",
			[typed("b1", "one gate")],
			first,
		);
		let asked = 0;
		const found = recalled(asking(["s1"], ["gate"]), {
			folder,
			until: 1_000,
			now: () => {
				asked += 1;
				return asked > 1 ? 2_000 : 0;
			},
		});
		expect(found).toEqual({
			recalled: [
				{
					id: "s1",
					lines: [{ entry: "b1", nth: 0, who: "person", text: "one gate" }],
					older: "more",
				},
			],
			unread: [],
		});
	});

	it("cuts the answer where its text would pass the most, and leaves the rest unread", () => {
		writeLog(folder, "2026-12-09T10-00-00-000Z_s1.jsonl", [
			typed("e1", "gate one"),
			typed("e2", "gate two"),
			typed("e3", "gate three"),
		]);
		writeLog(folder, "2026-12-09T10-00-00-000Z_s2.jsonl", [
			typed("e1", "gate"),
		]);
		const found = recalled(asking(["s1", "s2"], ["gate"]), {
			folder,
			until: Date.now() + 60_000,
			textMost: 20,
		});
		expect(found).toEqual({
			recalled: [
				{
					id: "s1",
					lines: [
						{ entry: "e3", nth: 0, who: "person", text: "gate three" },
						{ entry: "e2", nth: 0, who: "person", text: "gate two" },
					],
					older: "more",
				},
			],
			unread: ["s2"],
		});
	});

	it("reads a log added to since it was last asked of", () => {
		const log = writeLog(folder, "2026-12-09T10-00-00-000Z_s1.jsonl", [
			typed("e1", "gate one"),
		]);
		expect(texts(answer(asking(["s1"], ["gate"])))).toEqual(["gate one"]);
		addToLog(log, [typed("e2", "gate two")]);
		expect(texts(answer(asking(["s1"], ["gate"])))).toEqual([
			"gate two",
			"gate one",
		]);
	});
});

describe("the folder pi keeps its logs in", () => {
	it("is the one named for them, then pi's own, then the account's", () => {
		expect(
			sessionsFolder({
				PI_CODING_AGENT_SESSION_DIR: "/logs",
				PI_CODING_AGENT_DIR: "/pi",
				HOME: "/home/someone",
			}),
		).toBe("/logs");
		expect(
			sessionsFolder({ PI_CODING_AGENT_DIR: "/pi", HOME: "/home/someone" }),
		).toBe("/pi/sessions");
		expect(sessionsFolder({ HOME: "/home/someone" })).toBe(
			"/home/someone/.pi/agent/sessions",
		);
		expect(sessionsFolder({})).toBeUndefined();
	});
});
