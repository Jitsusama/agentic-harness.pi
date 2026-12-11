/**
 * A session's record said as data: its log's lines unchanged, in the
 * order written, from the first or from after an entry the reader
 * holds, and then what lands, read from logs written for each test as
 * pi writes its own.
 */

import { appendFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	following,
	pageLine,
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
		// The x puts each é across an even byte, so a read of 64 ends inside one.
		const long = typed("a1", `x${"é".repeat(300)} done`);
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

	it("finds an entry asked after past the first read, and says what follows it from where it ended", () => {
		const entries = Array.from({ length: 9 }, (_, at) =>
			typed(`e${at}`, `${at}`.repeat(90)),
		);
		const log = writeLog(folder, "t_one.jsonl", entries);

		expect(more(following(() => log, "e5", { chunkBytes: 64 }))).toEqual([
			{ type: "header", header: HEADER },
			...entries.slice(6).map(entry),
			{ type: "caught-up", last: "e8" },
		]);
	});

	it("passes over a line past the longest that it reads in several reads", () => {
		const log = writeLog(folder, "t_one.jsonl", [
			typed("a1", "Hello"),
			typed("b2", "x".repeat(400)),
			replied("c3", "Hi"),
		]);
		const bounds = { chunkBytes: 64, longestLineBytes: 200 };

		expect(more(following(() => log, undefined, bounds))).toEqual([
			{ type: "header", header: HEADER },
			entry(typed("a1", "Hello")),
			entry(replied("c3", "Hi")),
			{ type: "caught-up", last: "c3" },
		]);
	});

	it("never takes the log's first line, which names its session, for the entry asked after", () => {
		const header = { type: "session", version: 3, id: "s1", cwd: "/src" };
		const log = join(folder, "t_s1.jsonl");
		writeFileSync(log, `${JSON.stringify(header)}\n`);
		addToLog(log, [typed("a1", "Hello")]);

		expect(more(following(() => log, "s1"))).toEqual([
			{ type: "header", header },
			entry(typed("a1", "Hello")),
			{ type: "caught-up", last: "a1", unheld: "s1" },
		]);
	});

	it("fails, and says nothing more, where a log it found can't be opened", () => {
		const entries = Array.from({ length: 12 }, (_, at) =>
			typed(`e${at}`, "x".repeat(80)),
		);
		const log = writeLog(folder, "t_one.jsonl", entries);
		const record = following(() => log, "e0", { atOnceBytes: 256 });
		const lines: RecordLine[] = [];
		expect(
			record.more((line) => lines.push(line)),
			"more of the log is left to read",
		).toBe(true);
		const said = lines.length;

		rmSync(log);

		expect(() => record.more((line) => lines.push(line))).toThrow(
			"can't be opened",
		);
		expect(lines).toHaveLength(said);
	});

	it("is caught up with nothing where no log is written yet, and says it once it is", () => {
		let log: string | undefined;
		const record = following(() => log);

		expect(more(record)).toEqual([{ type: "caught-up" }]);
		log = writeLog(folder, "t_later.jsonl", [typed("a1", "Hello")]);
		expect(more(record)).toEqual([
			{ type: "header", header: HEADER },
			entry(typed("a1", "Hello")),
		]);
	});
});

/** Five entries, `e1` to `e5`, a person's and a model's by turns. */
const FIVE = [
	typed("e1", "One"),
	replied("e2", "Two"),
	typed("e3", "Three"),
	replied("e4", "Four"),
	typed("e5", "Five"),
];

// Joel, 11 December, of his first far record: "loads from the top
// down which makes no sense. more recent first is what I would want".
describe("the newest of a session's record", () => {
	it("says the newest entries asked for in the order written, the earliest of them, and that more lies before", () => {
		const log = writeLog(folder, "t_one.jsonl", FIVE);

		expect(more(following(() => log, undefined, {}, { last: 2 }))).toEqual([
			{ type: "header", header: HEADER },
			entry(FIVE[3]),
			entry(FIVE[4]),
			{ type: "caught-up", last: "e5", first: "e4", earlier: true },
		]);
	});

	it("says the whole of a log shorter than what was asked for, and that nothing lies before", () => {
		const log = writeLog(folder, "t_one.jsonl", FIVE.slice(0, 3));

		expect(more(following(() => log, undefined, {}, { last: 10 }))).toEqual([
			{ type: "header", header: HEADER },
			...FIVE.slice(0, 3).map(entry),
			{ type: "caught-up", last: "e3", first: "e1", earlier: false },
		]);
	});

	it("says the entries written before one named, and names no entry the log ended at", () => {
		const log = writeLog(folder, "t_one.jsonl", FIVE);
		const ahead = (id: string, last: number) =>
			more(following(() => log, undefined, {}, { last, before: id }));

		expect(ahead("e4", 2)).toEqual([
			{ type: "header", header: HEADER },
			entry(FIVE[1]),
			entry(FIVE[2]),
			{ type: "caught-up", first: "e2", earlier: true },
		]);
		expect(ahead("e3", 10)).toEqual([
			{ type: "header", header: HEADER },
			entry(FIVE[0]),
			entry(FIVE[1]),
			{ type: "caught-up", first: "e1", earlier: false },
		]);
		expect(ahead("e1", 10)).toEqual([
			{ type: "header", header: HEADER },
			{ type: "caught-up", earlier: false },
		]);
	});

	it("says nothing of the log where it holds no entry named to read before, and says which", () => {
		const log = writeLog(folder, "t_one.jsonl", FIVE);

		expect(
			more(following(() => log, undefined, {}, { last: 3, before: "zz" })),
		).toEqual([{ type: "caught-up", unheld: "zz" }]);
	});

	it("says no more than the newest asked for of what was written after an entry the reader holds", () => {
		const log = writeLog(folder, "t_one.jsonl", FIVE);
		const past = (id: string) =>
			more(following(() => log, id, {}, { last: 2 }));

		expect(past("e1")).toEqual([
			{ type: "header", header: HEADER },
			entry(FIVE[3]),
			entry(FIVE[4]),
			{
				type: "caught-up",
				last: "e5",
				first: "e4",
				earlier: true,
				gap: true,
			},
		]);
		expect(past("e4")).toEqual([
			{ type: "header", header: HEADER },
			entry(FIVE[4]),
			{ type: "caught-up", last: "e5", first: "e5", earlier: true },
		]);
		expect(past("e5")).toEqual([
			{ type: "header", header: HEADER },
			{ type: "caught-up", last: "e5", earlier: true },
		]);
	});

	it("says an entry asked after is not held only where it read back to the log's first without it", () => {
		const log = writeLog(folder, "t_one.jsonl", FIVE);

		expect(more(following(() => log, "zz", {}, { last: 10 }))).toEqual([
			{ type: "header", header: HEADER },
			...FIVE.map(entry),
			{
				type: "caught-up",
				last: "e5",
				unheld: "zz",
				first: "e1",
				earlier: false,
			},
		]);
		expect(more(following(() => log, "zz", {}, { last: 2 })).at(-1)).toEqual({
			type: "caught-up",
			last: "e5",
			first: "e4",
			earlier: true,
			gap: true,
		});
	});

	it("goes on to say each entry as it lands after the newest", () => {
		const log = writeLog(folder, "t_one.jsonl", FIVE.slice(0, 4));
		const record = following(() => log, undefined, {}, { last: 1 });

		expect(more(record)).toEqual([
			{ type: "header", header: HEADER },
			entry(FIVE[3]),
			{ type: "caught-up", last: "e4", first: "e4", earlier: true },
		]);
		addToLog(log, [FIVE[4]]);
		expect(more(record)).toEqual([entry(FIVE[4])]);
	});

	it("counts no line still being written, and says it once it is whole", () => {
		const log = writeLog(folder, "t_one.jsonl", FIVE.slice(0, 2));
		const landing = JSON.stringify(FIVE[2]);
		appendFileSync(log, landing.slice(0, 20));
		const record = following(() => log, undefined, {}, { last: 1 });

		expect(more(record)).toEqual([
			{ type: "header", header: HEADER },
			entry(FIVE[1]),
			{ type: "caught-up", last: "e2", first: "e2", earlier: true },
		]);
		appendFileSync(log, `${landing.slice(20)}\n`);
		expect(more(record)).toEqual([entry(FIVE[2])]);
	});

	it("reads back through lines longer than what it reads at once, and text of several bytes a character", () => {
		const entries = [
			typed("e1", "é".repeat(40)),
			replied("e2", "日本語".repeat(30)),
			typed("e3", "x"),
			replied("e4", "ü".repeat(70)),
		];
		const log = writeLog(folder, "t_one.jsonl", entries);

		expect(
			more(following(() => log, undefined, { chunkBytes: 16 }, { last: 3 })),
		).toEqual([
			{ type: "header", header: HEADER },
			...entries.slice(1).map(entry),
			{ type: "caught-up", last: "e4", first: "e2", earlier: true },
		]);
	});

	it("counts no line that is no entry, nor one past the longest it reads", () => {
		const log = writeLog(folder, "t_one.jsonl", FIVE.slice(0, 2));
		appendFileSync(log, 'not json\n\n[1]\n{"no":"id"}\n');
		addToLog(log, [typed("big", "x".repeat(400)), FIVE[2]]);

		expect(
			more(
				following(
					() => log,
					undefined,
					{ chunkBytes: 32, longestLineBytes: 200 },
					{ last: 2 },
				),
			),
		).toEqual([
			{ type: "header", header: HEADER },
			entry(FIVE[1]),
			entry(FIVE[2]),
			{ type: "caught-up", last: "e3", first: "e2", earlier: true },
		]);
	});

	it("says a log that holds no entry is caught up with none before", () => {
		const log = writeLog(folder, "t_one.jsonl", []);

		expect(more(following(() => log, undefined, {}, { last: 5 }))).toEqual([
			{ type: "header", header: HEADER },
			{ type: "caught-up", earlier: false },
		]);
	});

	it("says each entry as the little a page shows of it where asked to", () => {
		const shown = {
			type: "message",
			id: "r1",
			parentId: "e1",
			timestamp: "2026-12-11T20:04:00.000Z",
			message: {
				role: "toolResult",
				toolName: "bash",
				isError: false,
				content: [{ type: "text", text: "x".repeat(5000) }],
			},
		};
		const log = writeLog(folder, "t_one.jsonl", [FIVE[0], shown]);

		expect(
			more(following(() => log, undefined, {}, { last: 1, lean: true })),
		).toEqual([
			{ type: "header", header: HEADER },
			{
				type: "entry",
				entry: {
					type: "message",
					id: "r1",
					parentId: "e1",
					message: { role: "toolResult", toolName: "bash", isError: false },
				},
			},
			{ type: "caught-up", last: "r1", first: "r1", earlier: true },
		]);
		expect(
			more(following(() => log, "e1", {}, { lean: true }))[1],
			"an ask for what follows an entry is said lean too",
		).toEqual({
			type: "entry",
			entry: {
				type: "message",
				id: "r1",
				parentId: "e1",
				message: { role: "toolResult", toolName: "bash", isError: false },
			},
		});
	});
});

// A reader that knows no `last` refuses the ask, but one between the
// asker and the reader may drop the word, and the whole log then comes
// oldest first with nothing to tell it from a page: so a page says so.
describe("the line that says an answer is a page", () => {
	it("says how many were asked for, and only the words the ask held", () => {
		expect(pageLine({ last: 300 })).toStrictEqual({ type: "page", last: 300 });
		expect(pageLine({ last: 2000, before: "e9", lean: true })).toStrictEqual({
			type: "page",
			last: 2000,
			before: "e9",
			lean: true,
		});
		expect(pageLine({ last: 1, lean: true })).toStrictEqual({
			type: "page",
			last: 1,
			lean: true,
		});
	});

	it("is never said by a log's own lines, which are said as entries or not at all", () => {
		const log = join(folder, "t_one.jsonl");
		writeFileSync(
			log,
			[
				{ type: "page", last: 3 },
				{ type: "page", last: 3, id: "p1" },
				typed("e1", "One"),
			]
				.map((line) => `${JSON.stringify(line)}\n`)
				.join(""),
		);

		const said = more(following(() => log, undefined, {}, { last: 5 }));

		expect(said.map((line) => line.type)).toEqual([
			"entry",
			"entry",
			"caught-up",
		]);
	});

	it("says nothing where no count was asked for, lean or not", () => {
		expect(pageLine({})).toBeUndefined();
		expect(pageLine({ lean: true })).toBeUndefined();
	});

	it("is made of what a checked ask holds", () => {
		const ask = recordAsk({ session: "s1", last: 5, before: "e3" });

		expect("refused" in ask ? undefined : pageLine(ask)).toEqual({
			type: "page",
			last: 5,
			before: "e3",
		});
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

	it("may ask for the newest entries, for those before one, and for each said lean", () => {
		expect(recordAsk({ session: "s1", last: 300, lean: true })).toEqual({
			session: "s1",
			follow: false,
			last: 300,
			lean: true,
		});
		expect(
			recordAsk({ session: "s1", last: 2000, before: "e1", lean: false }),
		).toEqual({ session: "s1", follow: false, last: 2000, before: "e1" });
		expect(
			recordAsk({ session: "s1", last: 1, after: "e1", follow: true }),
		).toEqual({ session: "s1", after: "e1", follow: true, last: 1 });
	});

	it("is refused where it asks for none or too many, or for those before an entry without a count, with what follows, or after another", () => {
		const refused = [
			recordAsk({ session: "one", last: 0 }),
			recordAsk({ session: "one", last: 2001 }),
			recordAsk({ session: "one", last: 1.5 }),
			recordAsk({ session: "one", last: "3" }),
			recordAsk({ session: "one", before: "e1" }),
			recordAsk({ session: "one", last: 3, before: "../e1" }),
			recordAsk({ session: "one", last: 3, before: "e1", follow: true }),
			recordAsk({ session: "one", last: 3, before: "e2", after: "e1" }),
			recordAsk({ session: "one", lean: "yes" }),
		];

		expect(refused.map((one) => "refused" in one)).toEqual(
			refused.map(() => true),
		);
	});

	it("is refused where it names no session, a path, or a word it does not know", () => {
		const refused = [
			recordAsk("one"),
			recordAsk({}),
			recordAsk({ session: "../other/log" }),
			recordAsk({ session: "a".repeat(200) }),
			recordAsk({ session: "one", after: 7 }),
			recordAsk({ session: "one", after: "../other" }),
			recordAsk({ session: "one", follow: "yes" }),
			recordAsk({ session: "one", whole: true }),
		];

		expect(refused.map((one) => "refused" in one)).toEqual(
			refused.map(() => true),
		);
	});
});

describe("the newest of a session's record, at its edges", () => {
	it("says a line still being written once it is whole, where the newest counted no entry", () => {
		const log = writeLog(folder, "t_one.jsonl", []);
		const landing = JSON.stringify(FIVE[0]);
		appendFileSync(log, landing.slice(0, 20));
		const record = following(() => log, undefined, {}, { last: 1 });

		expect(more(record)).toEqual([
			{ type: "header", header: HEADER },
			{ type: "caught-up", earlier: false },
		]);
		appendFileSync(log, `${landing.slice(20)}\n`);
		expect(more(record)).toEqual([entry(FIVE[0])]);
	});

	it("says a line still being written once it is whole, where the reader held the newest entry", () => {
		const log = writeLog(folder, "t_one.jsonl", FIVE.slice(0, 2));
		const landing = JSON.stringify(FIVE[2]);
		appendFileSync(log, landing.slice(0, 20));
		const record = following(() => log, "e2", {}, { last: 2 });

		expect(more(record)).toEqual([
			{ type: "header", header: HEADER },
			{ type: "caught-up", last: "e2", earlier: true },
		]);
		appendFileSync(log, `${landing.slice(20)}\n`);
		expect(more(record)).toEqual([entry(FIVE[2])]);
	});

	it("says no gap where the newest asked for reach the entry the reader holds", () => {
		const log = writeLog(folder, "t_one.jsonl", FIVE);
		const [caughtUp] = more(following(() => log, "e3", {}, { last: 2 })).slice(
			-1,
		);

		expect(caughtUp).toEqual({
			type: "caught-up",
			last: "e5",
			first: "e4",
			earlier: true,
		});
	});

	it("says nothing lies before where the log holds exactly as many as were asked for", () => {
		const log = writeLog(folder, "t_one.jsonl", FIVE.slice(0, 3));
		const newest = (last: number) =>
			more(following(() => log, undefined, {}, { last })).slice(-1);

		expect(newest(3)).toEqual([
			{ type: "caught-up", last: "e3", first: "e1", earlier: false },
		]);
		expect(newest(2)).toEqual([
			{ type: "caught-up", last: "e3", first: "e2", earlier: true },
		]);
	});

	it("never counts the log's first line as an entry, nor reads before it, though it holds an id", () => {
		const named = { ...HEADER, id: "s1" };
		const log = join(folder, "t_named.jsonl");
		writeFileSync(
			log,
			[named, ...FIVE.slice(0, 2)]
				.map((line) => `${JSON.stringify(line)}\n`)
				.join(""),
		);

		expect(more(following(() => log, undefined, {}, { last: 10 }))).toEqual([
			{ type: "header", header: named },
			entry(FIVE[0]),
			entry(FIVE[1]),
			{ type: "caught-up", last: "e2", first: "e1", earlier: false },
		]);
		expect(
			more(following(() => log, undefined, {}, { last: 10, before: "s1" })),
		).toEqual([{ type: "caught-up", unheld: "s1" }]);
	});

	it("says an entry to read before is not held where no log is written", () => {
		expect(
			more(
				following(() => undefined, undefined, {}, { last: 2, before: "e3" }),
			),
		).toEqual([{ type: "caught-up", unheld: "e3" }]);
	});

	it("finds a line's end that falls on the first byte of a read", () => {
		const log = writeLog(folder, "t_one.jsonl", FIVE);
		const whole = more(following(() => log, undefined, {}, { last: 5 }));

		for (const chunkBytes of [7, 8, 9, 10, 11, 12, 13]) {
			expect(
				more(following(() => log, undefined, { chunkBytes }, { last: 5 })),
				`read back ${chunkBytes} bytes at a time`,
			).toEqual(whole);
		}
	});
});
