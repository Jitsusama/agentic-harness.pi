/**
 * What sessions on a machine wrote that answers a recall, read from a
 * folder of logs written for each test as pi writes its own.
 */

import { execFileSync } from "node:child_process";
import {
	appendFileSync,
	closeSync,
	mkdirSync,
	rmSync,
	symlinkSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RecallAsk } from "../../../../lib/internal/logs/recall-ask.ts";
import {
	opened,
	type RecallAnswer,
	type RecallFrom,
	ROLLED_RECORD,
	recalled,
	sessionsFolder,
} from "../../../../lib/internal/logs/recall-lines.ts";
import { ROLLOVER_RECORD } from "../../../../lib/internal/session/rollover.ts";
import {
	addToLog,
	logsFolder,
	replied,
	rolledRecord,
	typed,
	writeFork,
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

/**
 * The answer to `ask` from the test's folder, read with time to spare
 * unless `over` says otherwise.
 */
function answer(ask: RecallAsk, over: Partial<RecallFrom> = {}): RecallAnswer {
	const found = recalled(ask, { folder, until: 1, now: () => 0, ...over });
	if (found === undefined) throw new Error("the folder wasn't listed");
	return found;
}

/**
 * A clock that says one more each time it is asked, from 1: a read
 * held until N is late at its Nth asking. It is asked before each log
 * is opened and before each line of one after its first.
 */
function ticking(): () => number {
	let asked = 0;
	return () => {
		asked += 1;
		return asked;
	};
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

	it("looks in no folder that is a link", () => {
		const elsewhere = logsFolder("recall-elsewhere");
		try {
			writeLog(elsewhere, "2026-12-09T10-00-00-000Z_s1.jsonl", [
				typed("e1", "gate"),
			]);
			symlinkSync(elsewhere, join(folder, "--linked--"));
			expect(answer(asking(["s1"], ["gate"])).unread).toEqual(["s1"]);
		} finally {
			rmSync(elsewhere, { recursive: true, force: true });
		}
	});

	it("opens a plain file alone: no link to one, no pipe, no folder", () => {
		const real = writeLog(folder, "kept.jsonl", [typed("e1", "gate")]);
		const link = join(folder, "linked.jsonl");
		symlinkSync(real, link);
		const pipe = join(folder, "piped.jsonl");
		execFileSync("mkfifo", [pipe]);
		expect(opened(link), "a link to a log").toBeUndefined();
		expect(opened(pipe), "a pipe nobody writes to").toBeUndefined();
		expect(opened(folder), "a folder").toBeUndefined();
		expect(opened(join(folder, "none.jsonl")), "no file").toBeUndefined();
		const log = opened(real);
		try {
			expect(log?.size).toBeGreaterThan(0);
		} finally {
			if (log !== undefined) closeSync(log.fd);
		}
	});

	it("takes the log named for the later time where two are named for one session", () => {
		writeLog(folder, "--src--/2026-12-09T10-00-00-000Z_s1.jsonl", [
			typed("e1", "the later gate"),
		]);
		writeLog(folder, "--zzz--/2026-12-08T10-00-00-000Z_s1.jsonl", [
			typed("e1", "the earlier gate"),
		]);
		writeLog(folder, "2026-12-07T10-00-00-000Z_s1.jsonl", [
			typed("e1", "the earliest gate"),
		]);
		expect(texts(answer(asking(["s1"], ["gate"])))).toEqual(["the later gate"]);
	});

	it("reads a session's id as what follows the name's first underscore", () => {
		writeLog(folder, "2026-12-09T10-00-00-000Z_a_b.jsonl", [
			typed("e1", "gate"),
		]);
		const found = answer(asking(["a_b", "b"], ["gate"]));
		expect(found.recalled.map((one) => one.id)).toEqual(["a_b"]);
		expect(found.unread).toEqual(["b"]);
	});

	it("reads nothing of the session a fork was made from", () => {
		const parent = writeLog(folder, "2026-12-08T10-00-00-000Z_s0.jsonl", [
			typed("a1", "the gate before the fork"),
			typed("a2", "a gate the parent went on to"),
		]);
		writeFork(
			folder,
			"2026-12-09T10-00-00-000Z_s1.jsonl",
			[typed("a1", "the gate before the fork"), typed("b1", "the fork's gate")],
			parent,
		);
		const found = answer(asking(["s1"], ["gate"]));
		expect(texts(found)).toEqual([
			"the fork's gate",
			"the gate before the fork",
		]);
		expect(found.recalled[0]?.older).toBe(0);
	});

	it("reads back from the newest record where a log holds two", () => {
		const older = writeLog(folder, "2026-12-07T10-00-00-000Z_s0.jsonl", [
			typed("a1", "the oldest gate"),
		]);
		const newer = writeLog(folder, "2026-12-08T10-00-00-000Z_s1.jsonl", [
			typed("b1", "the older gate"),
		]);
		writeLog(
			folder,
			"2026-12-09T10-00-00-000Z_s2.jsonl",
			[rolledRecord(newer), typed("c1", "the gate")],
			older,
		);
		expect(texts(answer(asking(["s2"], ["gate"])))).toEqual([
			"the gate",
			"the older gate",
		]);
	});

	it("knows a rollover's record by the name rollover.ts writes it under", () => {
		expect(ROLLED_RECORD).toBe(ROLLOVER_RECORD);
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
		// Asked before s1's log and before its second line, then before
		// s2's log, where it is late.
		const found = answer(asking(["s1", "s2"], ["gate"]), {
			until: 3,
			now: ticking(),
		});
		expect(found.recalled.map((one) => one.id)).toEqual(["s1"]);
		expect(found.unread).toEqual(["s2"]);
	});

	it("leaves a session unread where the time runs out between its own log's lines", () => {
		writeLog(folder, "2026-12-09T10-00-00-000Z_s1.jsonl", [
			typed("e1", "gate one"),
			typed("e2", "gate two"),
			typed("e3", "gate three"),
		]);
		// Asked before the log, then before its second line, its third
		// and its fourth, where it is late.
		const found = answer(asking(["s1"], ["gate"]), {
			until: 4,
			now: ticking(),
		});
		expect(found).toEqual({ recalled: [], unread: ["s1"] });
	});

	it("joins a line that lies across the chunks a log is read in", () => {
		writeLog(folder, "2026-12-09T10-00-00-000Z_s1.jsonl", [
			typed("e1", "the first gate, said at some length"),
			replied("e2", "and the second gate"),
		]);
		const whole = answer(asking(["s1"], ["gate"]));
		expect(texts(whole)).toEqual([
			"and the second gate",
			"the first gate, said at some length",
		]);
		for (const chunkBytes of [1, 7, 64])
			expect(answer(asking(["s1"], ["gate"]), { chunkBytes })).toEqual(whole);
	});

	it.each([
		["read in one chunk", 1024 * 1024],
		["read across chunks", 32],
	])(
		"passes over a line past the longest, %s, and reads the next",
		(_how, chunkBytes) => {
			writeLog(folder, "2026-12-09T10-00-00-000Z_s1.jsonl", [
				typed("e1", "a short gate"),
				typed("e2", `a long gate ${"and on ".repeat(60)}`),
				typed("e3", "a last gate"),
			]);
			const found = answer(asking(["s1"], ["gate"]), {
				chunkBytes,
				longestLineBytes: 200,
			});
			expect(texts(found)).toEqual(["a last gate", "a short gate"]);
		},
	);

	it("reads an entry's text to a bound, and says more may hold the words past it", () => {
		writeLog(folder, "2026-12-09T10-00-00-000Z_s1.jsonl", [
			typed("e1", "gate one\ngate two\ngate three"),
		]);
		const found = answer(asking(["s1"], ["gate"]), { entryTextMost: 17 });
		expect(texts(found)).toEqual(["gate two", "gate one"]);
		expect(found.recalled[0]?.older).toBe("more");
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
		// Asked before s1's log and before its second and third lines,
		// then before the older log, where it is late.
		const found = answer(asking(["s1"], ["gate"]), {
			until: 4,
			now: ticking(),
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
		const found = answer(asking(["s1", "s2"], ["gate"]), { textMost: 20 });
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

	it("counts the text it may say in bytes, not characters", () => {
		writeLog(folder, "2026-12-09T10-00-00-000Z_s1.jsonl", [
			typed("e1", "gate \u00e9t\u00e9"),
			typed("e2", "gate \u00e9l\u00e8ve"),
		]);
		// Nineteen characters in the two, and twenty-three bytes.
		const found = answer(asking(["s1"], ["gate"]), { textMost: 20 });
		expect(texts(found)).toEqual(["gate \u00e9l\u00e8ve"]);
		expect(found.recalled[0]?.older).toBe("more");
	});

	it("answers nothing where the folder can't be listed", () => {
		expect(
			recalled(asking(["s1"], ["gate"]), {
				folder: join(folder, "none"),
				until: 1,
				now: () => 0,
			}),
		).toBeUndefined();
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
