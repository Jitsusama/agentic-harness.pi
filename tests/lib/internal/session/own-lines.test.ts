/**
 * The one record of the person's own lines: where a line goes, what it
 * says, and that it is the account's alone.
 */

import { execFileSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	linkSync,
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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	keepOwnLine,
	type OwnLine,
	ownLineOf,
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
	how: "typed",
};

let base: string;
let folder: string;

beforeEach(() => {
	base = mkdtempSync(join(tmpdir(), "own-lines-"));
	folder = join(base, "own-lines");
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(base, { recursive: true, force: true });
});

/** The day's file for the line the cases keep. */
const file = () => ownLinesFile(folder, "saturn", AT);

/** The record's lines for the day of `at`, parsed. */
const kept = (at = AT, machine = "saturn") =>
	readFileSync(ownLinesFile(folder, machine, at), "utf8")
		.split("\n")
		.filter((line) => line !== "")
		.map((line) => JSON.parse(line) as unknown);

describe("where a line is kept", () => {
	it("is a file for each day and machine", () => {
		expect(ownLinesFile(folder, "saturn", AT)).toBe(
			join(folder, "2026-12-04-from-saturn.jsonl"),
		);
		expect(
			ownLinesFile(folder, "saturn", new Date(2026, 11, 5, 0, 1).getTime()),
			"a minute past midnight is the next day's",
		).toBe(join(folder, "2026-12-05-from-saturn.jsonl"));
	});

	// Council 000066: read by local getters and built by local makers, the
	// day passed on a machine in UTC whichever clock named it.
	it("reads the day on the machine's clock where no zone is named, not UTC's", () => {
		vi.stubEnv("TZ", "Etc/GMT+5");
		// Half past ten at night on the 4th there; the 5th in UTC.
		const late = Date.UTC(2026, 11, 5, 3, 30);

		expect(ownLinesFile(folder, "saturn", late)).toBe(
			join(folder, "2026-12-04-from-saturn.jsonl"),
		);
	});

	// A cloud room's clock runs in UTC, and its start names the person's
	// zone: his evening there is the same day as his evening at home.
	it("reads the day in the zone named, whatever the machine's clock", () => {
		vi.stubEnv("TZ", "UTC");
		const late = Date.UTC(2026, 11, 5, 1, 30);

		expect(ownLinesFile(folder, "saturn", late, "America/Toronto")).toBe(
			join(folder, "2026-12-04-from-saturn.jsonl"),
		);
		expect(
			ownLinesFile(folder, "saturn", late, "Pacific/Kiritimati"),
			"a zone ahead of UTC",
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
	it("says when, the session and its address, the quest, the machine, how it came and the words", () => {
		expect(keepOwnLine(folder, LINE), "written").toBeUndefined();

		expect(kept()).toEqual([
			{
				at: new Date(AT).toISOString(),
				session: "019a0000-0000-7000-8000-0000abcd1234",
				address: "ABCD1234",
				quest: "QEST-20261204-ABC123",
				machine: "saturn",
				how: "typed",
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

		const text = readFileSync(file(), "utf8");
		expect(text.endsWith("\n"), "ended").toBe(true);
		expect(text.trimEnd().includes("\n"), "one line").toBe(false);
		expect(kept()).toEqual([expect.objectContaining({ words })]);
	});

	it("goes after the lines before it, and the next day's in a file of its own", () => {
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

	it("goes to the day's file in the zone named", () => {
		vi.stubEnv("TZ", "UTC");
		const late = Date.UTC(2026, 11, 5, 1, 30);

		keepOwnLine(folder, { ...LINE, at: late }, "America/Toronto");

		expect(readdirSync(folder)).toEqual(["2026-12-04-from-saturn.jsonl"]);
	});

	// Council 000066: a write that stopped part way left half a line, and
	// the next line said was glued to it and lost with it.
	it("starts on a line of its own where the file's last line never ended", () => {
		mkdirSync(folder, { mode: 0o700 });
		writeFileSync(file(), '{"at":"torn', { mode: 0o600 });

		expect(keepOwnLine(folder, LINE), "written").toBeUndefined();

		const lines = readFileSync(file(), "utf8").split("\n");
		expect(lines[0], "what was torn stands alone").toBe('{"at":"torn');
		expect(JSON.parse(lines[1] ?? ""), "and the line after it reads").toEqual(
			expect.objectContaining({ words: "where are we at?" }),
		);
	});
});

describe("a line that can't be kept", () => {
	it("says why, and throws nothing", () => {
		writeFileSync(folder, "a file where the folder should be");

		const why = keepOwnLine(folder, LINE);

		expect(typeof why, "a reason").toBe("string");
		expect(why, "naming what failed").toMatch(/own-lines/);
	});

	// The file was made before the line was, so a time no date holds left
	// an empty file named for no day.
	it("leaves no file for a time that is no date", () => {
		const why = keepOwnLine(folder, { ...LINE, at: Number.NaN });

		expect(why, "a reason").toMatch(/no date/);
		expect(
			existsSync(folder) ? readdirSync(folder) : [],
			"nothing made",
		).toEqual([]);
	});
});

describe("the record is the account's alone", () => {
	it("makes its folder and file for the account only", () => {
		keepOwnLine(folder, LINE);

		expect(statSync(folder).mode & 0o777, "the folder").toBe(0o700);
		expect(statSync(file()).mode & 0o777, "the file").toBe(0o600);
	});

	// Modes given at a making hold only for what is made.
	it("narrows a folder and a file that stood wider", () => {
		mkdirSync(folder, { mode: 0o755 });
		chmodSync(folder, 0o755);
		writeFileSync(file(), "");
		chmodSync(file(), 0o644);

		expect(keepOwnLine(folder, LINE), "written").toBeUndefined();

		expect(statSync(folder).mode & 0o777, "the folder").toBe(0o700);
		expect(statSync(file()).mode & 0o777, "the file").toBe(0o600);
	});

	it("writes through no link where its file should be, and says so", () => {
		const elsewhere = join(base, "elsewhere.txt");
		writeFileSync(elsewhere, "");
		mkdirSync(folder, { mode: 0o700 });
		symlinkSync(elsewhere, file());

		expect(typeof keepOwnLine(folder, LINE), "not written").toBe("string");
		expect(readFileSync(elsewhere, "utf8"), "what the link names").toBe("");
	});

	it("writes through no link where its folder should be", () => {
		const elsewhere = join(base, "elsewhere");
		mkdirSync(elsewhere);
		symlinkSync(elsewhere, folder);

		expect(typeof keepOwnLine(folder, LINE), "not written").toBe("string");
		expect(readdirSync(elsewhere), "where the link leads").toEqual([]);
	});

	it("writes to no file that goes by another name too", () => {
		const other = join(base, "another-name.txt");
		writeFileSync(other, "");
		mkdirSync(folder, { mode: 0o700 });
		linkSync(other, file());

		expect(typeof keepOwnLine(folder, LINE), "not written").toBe("string");
		expect(readFileSync(other, "utf8"), "the other name's file").toBe("");
	});

	// Opened to write and waited on, a pipe nobody reads held pi's thread,
	// and every conversation of a host with it, at the person's next line.
	it("waits on no pipe where its file should be", () => {
		mkdirSync(folder, { mode: 0o700 });
		execFileSync("mkfifo", [file()]);

		expect(typeof keepOwnLine(folder, LINE), "not written").toBe("string");
	});
});

describe("how a line came, and the words kept of it", () => {
	const none: readonly string[] = [];

	it("is typed where nothing says otherwise, its words whole", () => {
		expect(ownLineOf("merge it\nonce the gate passes", none)).toEqual({
			how: "typed",
			words: "merge it\nonce the gate passes",
		});
	});

	it("is from outside in the launcher's frame, which is kept with it", () => {
		const framed =
			"[The person is asking from outside this window: answer first.]\n\nhi";

		expect(ownLineOf(framed, none)).toEqual({ how: "outside", words: framed });
	});

	// Its title and ask are the session's own words, and only the pick is
	// the person's: a reader must be able to tell it from a typed line.
	it("is a look's answer in the harness's sentence about it", () => {
		const answer =
			'[The person answered from outside this window what this session put on their look list, "Keep the bar?". They picked: Keep It. Act on it, and take nothing back: the look is already off their list.]';

		expect(ownLineOf(answer, none)).toEqual({ how: "look", words: answer });
	});

	// pi puts a skill's whole text where its name was typed.
	it("is a skill asked for by name, kept as it was typed", () => {
		const body = "References are relative to /skills/tidy.\n\nTidy the tree.";
		const block = `<skill name="tidy" location="/skills/tidy/SKILL.md">\n${body}\n</skill>`;

		expect(ownLineOf(`${block}\n\nthe west wing`, none)).toEqual({
			how: "skill",
			words: "/skill:tidy the west wing",
		});
		expect(ownLineOf(block, none), "with nothing after it").toEqual({
			how: "skill",
			words: "/skill:tidy",
		});
	});

	// A room's brief and a script's prompt come as typed lines too, and
	// nobody at the machine typed them.
	it("is a start's where pi's command line gave it", () => {
		expect(ownLineOf("do the thing", ["do the thing"])).toEqual({
			how: "start",
			words: "do the thing",
		});
		expect(
			ownLineOf("a file's text\ndo the thing", ["@notes.md", "do the thing"]),
			"behind a file's text",
		).toMatchObject({ how: "start" });
		expect(
			ownLineOf("and then this", ["do the thing", "and then this"]),
			"a later message",
		).toMatchObject({ how: "start" });
		expect(
			ownLineOf("something else", ["do the thing"]),
			"a line typed since",
		).toMatchObject({ how: "typed" });
	});
});
