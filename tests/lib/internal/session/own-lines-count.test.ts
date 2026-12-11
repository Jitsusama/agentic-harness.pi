/**
 * The count of the person's lines in a span: how many, to which
 * sessions and when, where the record begins and ends, and never a
 * word of any line.
 */

import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	keepOwnLine,
	type OwnLine,
} from "../../../../lib/internal/session/own-lines.ts";
import { countOwnLines } from "../../../../lib/internal/session/own-lines-count.ts";

const ALPHA = "019a0000-0000-7000-8000-0000abcd1234";
const BRAVO = "019a0000-0000-7000-8000-0000dcba4321";
const SECRET = "the words nobody is read";

/** Noon on a Friday, UTC. */
const NOON = Date.UTC(2026, 11, 11, 12);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

let folder: string;
beforeEach(() => {
	folder = join(mkdtempSync(join(tmpdir(), "own-lines-count-")), "own-lines");
});
afterEach(() => {
	rmSync(join(folder, ".."), { recursive: true, force: true });
});

/** Keep a line said `at`, as the record's writer does. */
function said(at: number, given: Partial<OwnLine> = {}): void {
	const why = keepOwnLine(
		folder,
		{
			at,
			session: ALPHA,
			machine: "saturn",
			words: SECRET,
			how: "typed",
			...given,
		},
		"UTC",
	);
	expect(why, "the line was kept").toBeUndefined();
}

describe("the lines said in a span", () => {
	it("are counted by the session they were said to, the one said most first", () => {
		said(NOON, { quest: "QEST-20261204-ABC123" });
		said(NOON + MINUTE, { session: BRAVO });
		said(NOON + 2 * MINUTE, { session: BRAVO, how: "outside" });

		const counted = countOwnLines(folder, NOON - HOUR, NOON + HOUR);

		expect(counted.said).toBe(3);
		expect(counted.sessions.map((each) => [each.session, each.said])).toEqual([
			[BRAVO, 2],
			[ALPHA, 1],
		]);
		expect(counted.sessions[1]).toMatchObject({
			address: "ABCD1234",
			quest: "QEST-20261204-ABC123",
			machine: "saturn",
			first: new Date(NOON).toISOString(),
			last: new Date(NOON).toISOString(),
		});
		expect(counted.sessions[0]).toMatchObject({
			first: new Date(NOON + MINUTE).toISOString(),
			last: new Date(NOON + 2 * MINUTE).toISOString(),
		});
		expect(counted.sessions[0]).not.toHaveProperty("quest");
	});

	it("take in both ends of the span and nothing outside it", () => {
		said(NOON - 1);
		said(NOON);
		said(NOON + HOUR);
		said(NOON + HOUR + 1);

		expect(countOwnLines(folder, NOON, NOON + HOUR).said).toBe(2);
	});

	it("give back no word of any line", () => {
		said(NOON);

		const counted = countOwnLines(folder, NOON - HOUR, NOON + HOUR);

		expect(counted.said).toBe(1);
		expect(JSON.stringify(counted)).not.toContain(SECRET);
		expect(JSON.stringify(counted)).not.toContain("words");
	});

	it("count apart a line handed to pi as it started, which nobody typed", () => {
		said(NOON, { how: "start" });
		said(NOON + MINUTE, { how: "look" });
		said(NOON + 2 * MINUTE, { how: "skill" });

		const counted = countOwnLines(folder, NOON - HOUR, NOON + HOUR);

		expect(counted).toMatchObject({ said: 2, started: 1 });
		expect(counted.sessions).toHaveLength(1);
		expect(counted.sessions[0]).toMatchObject({ said: 2, started: 1 });
	});

	it("are found across midnight, in the day's file before and after", () => {
		const midnight = Date.UTC(2026, 11, 12);
		said(midnight - MINUTE);
		said(midnight + MINUTE, { session: BRAVO });

		const counted = countOwnLines(folder, midnight - HOUR, midnight + HOUR);

		expect(counted.said).toBe(2);
		expect(counted.sessions).toHaveLength(2);
	});

	it("are found in a file named for a day the person's zone put a day off", () => {
		// Said at 02:00 UTC on the twelfth, the eleventh where they are.
		const at = Date.UTC(2026, 11, 12, 2);
		const why = keepOwnLine(
			folder,
			{ at, session: ALPHA, machine: "saturn", words: SECRET, how: "typed" },
			"America/Toronto",
		);
		expect(why, "the line was kept").toBeUndefined();

		expect(countOwnLines(folder, at - MINUTE, at + MINUTE).said).toBe(1);
	});
});

describe("where the record begins and ends", () => {
	it("is said by its first and last lines, whatever the span", () => {
		said(NOON - 48 * HOUR);
		said(NOON);
		said(NOON + 30 * HOUR, { session: BRAVO });

		const counted = countOwnLines(folder, NOON - HOUR, NOON + HOUR);

		expect(counted.said).toBe(1);
		expect(counted.recordFirst).toBe(new Date(NOON - 48 * HOUR).toISOString());
		expect(counted.recordLast).toBe(new Date(NOON + 30 * HOUR).toISOString());
	});

	it("is nowhere for a folder that is missing, which counts nothing", () => {
		const counted = countOwnLines(folder, NOON - HOUR, NOON + HOUR);

		expect(counted).toEqual({
			said: 0,
			started: 0,
			sessions: [],
			unread: 0,
			passedOver: [],
		});
	});
});

describe("what can't be read", () => {
	it("is counted where a line names no time or no session, and the rest still read", () => {
		said(NOON);
		const file = join(folder, "2026-12-11-from-saturn.jsonl");
		writeFileSync(file, `not json\n{"at":"never","session":"${ALPHA}"}\n`, {
			flag: "a",
		});
		said(NOON + MINUTE);

		const counted = countOwnLines(folder, NOON - HOUR, NOON + HOUR);

		expect(counted).toMatchObject({ said: 2, unread: 2 });
	});

	// The record's writer puts ids there, but the folder is the account's:
	// a line laid in it by another hand would send its own text out
	// through a count that promises no word.
	it("is counted, and nothing of it given back, where a line's session, quest or machine is shaped as none", () => {
		said(NOON);
		const day = new Date(NOON).toISOString();
		const laid = [
			{ at: day, session: SECRET, machine: "saturn", how: "typed" },
			{ at: day, session: ALPHA, quest: SECRET, machine: "saturn" },
			{ at: day, session: ALPHA, machine: SECRET, how: "typed" },
			{ at: day, session: ALPHA, machine: "m".repeat(64), how: "typed" },
			{ at: day, session: ALPHA, how: "typed" },
		];
		writeFileSync(
			join(folder, "2026-12-11-from-saturn.jsonl"),
			laid.map((line) => `${JSON.stringify(line)}\n`).join(""),
			{ flag: "a" },
		);

		const counted = countOwnLines(folder, NOON - HOUR, NOON + HOUR);

		expect(counted).toMatchObject({ said: 1, unread: 5 });
		expect(JSON.stringify(counted)).not.toContain(SECRET);
	});

	it("is passed over and named by its day where a file is a link", () => {
		said(NOON);
		const elsewhere = join(folder, "..", "elsewhere.jsonl");
		writeFileSync(
			elsewhere,
			`${JSON.stringify({ at: new Date(NOON).toISOString(), session: BRAVO, address: "DCBA4321", quest: null, machine: "saturn", how: "typed", words: SECRET })}\n`,
		);
		symlinkSync(elsewhere, join(folder, "2026-12-11-from-pluto.jsonl"));

		const counted = countOwnLines(folder, NOON - HOUR, NOON + HOUR);

		expect(counted.said).toBe(1);
		expect(counted.passedOver).toHaveLength(1);
		// By its day alone: a file's name is whatever laid it there.
		expect(counted.passedOver).toEqual(["2026-12-11 is a link"]);
	});

	it("is left alone where a name in the folder is no day's file", () => {
		said(NOON);
		mkdirSync(join(folder, "2026-12-11-from-saturn.jsonl.d"));
		writeFileSync(join(folder, "notes.txt"), SECRET);

		const counted = countOwnLines(folder, NOON - HOUR, NOON + HOUR);

		expect(counted).toMatchObject({ said: 1, passedOver: [] });
	});
});
