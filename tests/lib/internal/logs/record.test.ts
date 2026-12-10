/**
 * A session's record said as data: its log's lines unchanged, in the
 * order written, from the first or from after an entry the reader
 * holds, and then what lands, read from logs written for each test as
 * pi writes its own.
 */

import { appendFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	following,
	type RecordLine,
	recordAsk,
} from "../../../../lib/internal/logs/record.ts";
import {
	addToLog,
	logsFolder,
	replied,
	typed,
	writeLog,
} from "../../../support/written-logs.ts";

let folder: string;

beforeEach(() => {
	folder = logsFolder("record");
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

const HEADER = { type: "session", version: 3, cwd: "/src" };

/** What one call for more says. */
function more(of: ReturnType<typeof following>): RecordLine[] {
	const lines: RecordLine[] = [];
	of.more((line) => lines.push(line));
	return lines;
}

const entry = (one: unknown): RecordLine => ({
	type: "entry",
	entry: one as Record<string, unknown>,
});

describe("a session's record as data", () => {
	it("says the header, then every entry unchanged in the order written, then that the reader is caught up", () => {
		const entries = [
			typed("a1", "Hello"),
			replied("b2", "Hi"),
			typed("c3", "?"),
		];
		const log = writeLog(folder, "t_one.jsonl", entries);

		expect(more(following(() => log))).toEqual([
			{ type: "header", header: HEADER },
			...entries.map(entry),
			{ type: "caught-up", last: "c3" },
		]);
	});

	it("says only what was written after an entry the reader holds", () => {
		const entries = [
			typed("a1", "Hello"),
			replied("b2", "Hi"),
			typed("c3", "?"),
		];
		const log = writeLog(folder, "t_one.jsonl", entries);

		expect(more(following(() => log, "a1"))).toEqual([
			{ type: "header", header: HEADER },
			entry(entries[1]),
			entry(entries[2]),
			{ type: "caught-up", last: "c3" },
		]);
		expect(more(following(() => log, "c3"))).toEqual([
			{ type: "header", header: HEADER },
			{ type: "caught-up", last: "c3" },
		]);
	});

	it("answers from the first, and says so, where the log holds no such entry", () => {
		const entries = [typed("a1", "Hello"), replied("b2", "Hi")];
		const log = writeLog(folder, "t_one.jsonl", entries);

		expect(more(following(() => log, "zz"))).toEqual([
			{ type: "header", header: HEADER },
			...entries.map(entry),
			{ type: "caught-up", last: "b2", unheld: "zz" },
		]);
	});

	it("says each new entry as it lands, and that it is caught up only once", () => {
		const log = writeLog(folder, "t_one.jsonl", [typed("a1", "Hello")]);
		const record = following(() => log);
		more(record);

		expect(more(record)).toEqual([]);
		const landed = [replied("b2", "Hi"), typed("c3", "?")];
		addToLog(log, landed);
		expect(more(record)).toEqual(landed.map(entry));
	});

	it("says a long log a part at a call, and is caught up only at its end", () => {
		const entries = Array.from({ length: 12 }, (_, at) =>
			typed(`e${at}`, "x".repeat(80)),
		);
		const log = writeLog(folder, "t_one.jsonl", entries);
		const record = following(() => log, undefined, { atOnceBytes: 256 });
		const lines: RecordLine[] = [];
		let calls = 1;

		while (record.more((line) => lines.push(line))) calls += 1;

		expect(calls).toBeGreaterThan(3);
		expect(lines).toEqual([
			{ type: "header", header: HEADER },
			...entries.map(entry),
			{ type: "caught-up", last: "e11" },
		]);
	});

	it("reads a log found only later from its first, having said the entry asked after is not held", () => {
		let log: string | undefined;
		const record = following(() => log, "a1");

		expect(more(record)).toEqual([{ type: "caught-up", unheld: "a1" }]);
		log = writeLog(folder, "t_later.jsonl", [typed("a1", "Hello")]);
		expect(more(record)).toEqual([
			{ type: "header", header: HEADER },
			entry(typed("a1", "Hello")),
		]);
	});

	it("holds a line still being written until it is whole", () => {
		const log = writeLog(folder, "t_one.jsonl", [typed("a1", "Hello")]);
		const record = following(() => log);
		more(record);
		const line = JSON.stringify(replied("b2", "Hi, with more to say"));

		appendFileSync(log, line.slice(0, 20));
		expect(more(record)).toEqual([]);
		appendFileSync(log, `${line.slice(20)}\n`);
		expect(more(record)).toEqual([
			entry(replied("b2", "Hi, with more to say")),
		]);
	});

	it("reads a line longer than what it reads at once, and text of several bytes a character", () => {
		const long = typed("a1", `${"é".repeat(300)} done`);
		const log = writeLog(folder, "t_one.jsonl", [long, replied("b2", "Hi")]);

		expect(more(following(() => log, undefined, { chunkBytes: 64 }))).toEqual([
			{ type: "header", header: HEADER },
			entry(long),
			entry(replied("b2", "Hi")),
			{ type: "caught-up", last: "b2" },
		]);
	});

	it("passes over a line that is no entry, and one past the longest it reads", () => {
		const log = writeLog(folder, "t_one.jsonl", [typed("a1", "Hello")]);
		appendFileSync(log, 'not json\n[1,2]\n{"type":"message"}\n');
		addToLog(log, [typed("b2", "x".repeat(400)), replied("c3", "Hi")]);

		expect(
			more(following(() => log, undefined, { longestLineBytes: 200 })),
		).toEqual([
			{ type: "header", header: HEADER },
			entry(typed("a1", "Hello")),
			entry(replied("c3", "Hi")),
			{ type: "caught-up", last: "c3" },
		]);
	});

	it("is caught up with nothing where no log is written yet, and says it once it is", () => {
		const log = join(folder, "t_later.jsonl");
		const record = following(() => log);

		expect(more(record)).toEqual([{ type: "caught-up" }]);
		writeLog(folder, "t_later.jsonl", [typed("a1", "Hello")]);
		expect(more(record)).toEqual([
			{ type: "header", header: HEADER },
			entry(typed("a1", "Hello")),
		]);
	});
});

describe("an ask for a session's record", () => {
	it("names a session, and may name the entry to read after and that it follows", () => {
		expect(recordAsk({ session: "0195-ab_c" })).toEqual({
			session: "0195-ab_c",
			follow: false,
		});
		expect(
			recordAsk({ session: "0195-ab_c", after: "a1b2c3d4", follow: true }),
		).toEqual({ session: "0195-ab_c", after: "a1b2c3d4", follow: true });
	});

	it("is refused where it names no session, a path, or a word it does not know", () => {
		const refused = [
			recordAsk("one"),
			recordAsk({}),
			recordAsk({ session: "../other/log" }),
			recordAsk({ session: "a".repeat(200) }),
			recordAsk({ session: "one", after: 7 }),
			recordAsk({ session: "one", follow: "yes" }),
			recordAsk({ session: "one", lean: true }),
		];

		expect(refused.map((one) => "refused" in one)).toEqual(
			refused.map(() => true),
		);
	});
});
