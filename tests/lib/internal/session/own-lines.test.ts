/**
 * The one record of the person's own lines: where a line goes, what it
 * says, and that it is the account's alone.
 */

import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	keepOwnLine,
	type OwnLine,
	ownLinesFile,
} from "../../../../lib/internal/session/own-lines.ts";

/** Half past two on a Friday afternoon, in the machine's own zone. */
const AT = new Date(2026, 11, 4, 14, 30).getTime();

const LINE: OwnLine = {
	at: AT,
	session: "019a0000-0000-7000-8000-0000abcd1234",
	quest: "QEST-20261204-ABC123",
	machine: "saturn",
	words: "where are we at?",
};

let base: string;
let folder: string;

beforeEach(() => {
	base = mkdtempSync(join(tmpdir(), "own-lines-"));
	folder = join(base, "own-lines");
});

afterEach(() => {
	rmSync(base, { recursive: true, force: true });
});

/** The record's lines for the day of `at`, parsed. */
const kept = (at = AT, machine = "saturn") =>
	readFileSync(ownLinesFile(folder, machine, at), "utf8")
		.split("\n")
		.filter((line) => line !== "")
		.map((line) => JSON.parse(line) as unknown);

describe("where a line is kept", () => {
	it("is a file for each day, as the machine's own clock reads it, and machine", () => {
		expect(ownLinesFile(folder, "saturn", AT)).toBe(
			join(folder, "2026-12-04-from-saturn.jsonl"),
		);
		expect(
			ownLinesFile(folder, "saturn", new Date(2026, 11, 5, 0, 1).getTime()),
			"a minute past midnight is the next day's",
		).toBe(join(folder, "2026-12-05-from-saturn.jsonl"));
	});

	it("names a machine in letters, digits, dots and dashes alone", () => {
		expect(ownLinesFile(folder, "../a room/one", AT)).toBe(
			join(folder, "2026-12-04-from-..-a-room-one.jsonl"),
		);
		expect(ownLinesFile(folder, "", AT), "one with no name").toBe(
			join(folder, "2026-12-04-from-machine.jsonl"),
		);
	});
});

describe("a line kept", () => {
	it("says when, the session and its address, the quest, the machine and the words whole", () => {
		expect(keepOwnLine(folder, LINE), "written").toBe(true);

		expect(kept()).toEqual([
			{
				at: new Date(AT).toISOString(),
				session: "019a0000-0000-7000-8000-0000abcd1234",
				address: "ABCD1234",
				quest: "QEST-20261204-ABC123",
				machine: "saturn",
				words: "where are we at?",
			},
		]);
	});

	it("says no quest as null, so every line has the same keys", () => {
		const { quest: _none, ...bare } = LINE;

		keepOwnLine(folder, bare);

		expect(kept()).toEqual([expect.objectContaining({ quest: null })]);
	});

	it("keeps words of several lines, and long ones, whole on one line of the file", () => {
		const words = `first\nsecond "quoted"\n${"long ".repeat(4000)}`;

		keepOwnLine(folder, { ...LINE, words });

		const file = readFileSync(ownLinesFile(folder, "saturn", AT), "utf8");
		expect(file.endsWith("\n"), "ended").toBe(true);
		expect(file.trimEnd().includes("\n"), "one line").toBe(false);
		expect(kept()).toEqual([expect.objectContaining({ words })]);
	});

	it("goes after the lines before it, each session's in the order said", () => {
		keepOwnLine(folder, LINE);
		keepOwnLine(folder, { ...LINE, at: AT + 60_000, words: "and now?" });
		keepOwnLine(folder, {
			...LINE,
			at: new Date(2026, 11, 5, 9, 0).getTime(),
			words: "good morning",
		});

		expect(kept().map((line) => (line as { words: string }).words)).toEqual([
			"where are we at?",
			"and now?",
		]);
		expect(readdirSync(folder).sort(), "the next day has its own").toEqual([
			"2026-12-04-from-saturn.jsonl",
			"2026-12-05-from-saturn.jsonl",
		]);
	});
});

describe("the record is the account's alone", () => {
	it("makes its folder and file for the account only", () => {
		keepOwnLine(folder, LINE);

		expect(statSync(folder).mode & 0o777, "the folder").toBe(0o700);
		expect(
			statSync(ownLinesFile(folder, "saturn", AT)).mode & 0o777,
			"the file",
		).toBe(0o600);
	});

	it("writes through no link where its file should be, and says so", () => {
		const elsewhere = join(base, "elsewhere.txt");
		writeFileSync(elsewhere, "");
		mkdirSync(folder, { mode: 0o700 });
		symlinkSync(elsewhere, ownLinesFile(folder, "saturn", AT));

		expect(keepOwnLine(folder, LINE), "not written").toBe(false);
		expect(readFileSync(elsewhere, "utf8"), "what the link names").toBe("");
	});

	it("drops a line it can't write, and throws nothing", () => {
		writeFileSync(folder, "a file where the folder should be");

		expect(keepOwnLine(folder, LINE), "not written").toBe(false);
	});
});
