/**
 * The count of the person's lines in a span: how many, to which
 * sessions and when, where the record begins and ends, and never a
 * word of any line.
 */

import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	truncateSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	keepOwnLine,
	type OwnLine,
} from "../../../../lib/internal/session/own-lines.ts";
import {
	countOwnLines,
	LISTED_MOST,
} from "../../../../lib/internal/session/own-lines-count.ts";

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

		expect(counted).toMatchObject({ said: 3, saidTo: 2 });
		expect(counted.sessions.map((each) => [each.session, each.said])).toEqual([
			[BRAVO, 2],
			[ALPHA, 1],
		]);
		expect(counted.sessions[1]).toMatchObject({
			address: "ABCD1234",
			quest: "QEST-20261204-ABC123",
			first: new Date(NOON).toISOString(),
			last: new Date(NOON).toISOString(),
		});
		expect(counted.sessions[0]).toMatchObject({
			first: new Date(NOON + MINUTE).toISOString(),
			last: new Date(NOON + 2 * MINUTE).toISOString(),
		});
		expect(counted.sessions[0]).not.toHaveProperty("quest");
		// A machine's name is words of whoever wrote the line.
		expect(JSON.stringify(counted)).not.toContain("saturn");
	});

	it("say the quest a session had at its last line, whatever order they were kept in", () => {
		said(NOON + 2 * MINUTE, { quest: "QEST-20261204-ABC123" });
		said(NOON, { quest: "QEST-20261101-XYZ789" });

		const counted = countOwnLines(folder, NOON - HOUR, NOON + HOUR);

		expect(counted.sessions).toEqual([
			expect.objectContaining({
				quest: "QEST-20261204-ABC123",
				first: new Date(NOON).toISOString(),
				last: new Date(NOON + 2 * MINUTE).toISOString(),
			}),
		]);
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

	it("count apart a line handed to pi as it started, and time a session by the lines said to it", () => {
		said(NOON, { how: "start" });
		said(NOON + MINUTE, { how: "look" });
		said(NOON + 2 * MINUTE, { how: "skill" });
		said(NOON + 3 * MINUTE, { how: "start" });

		const counted = countOwnLines(folder, NOON - HOUR, NOON + HOUR);

		expect(counted).toMatchObject({ said: 2, started: 2, startedIn: 1 });
		expect(counted.sessions).toEqual([
			expect.objectContaining({
				said: 2,
				started: 2,
				// Never the time of a line handed to it at a start.
				first: new Date(NOON + MINUTE).toISOString(),
				last: new Date(NOON + 2 * MINUTE).toISOString(),
			}),
		]);
	});

	it("count a session handed only a start's line, and list only the sessions said a line", () => {
		said(NOON);
		said(NOON + MINUTE, { session: BRAVO, how: "start" });

		const counted = countOwnLines(folder, NOON - HOUR, NOON + HOUR);

		expect(counted).toMatchObject({
			said: 1,
			saidTo: 1,
			started: 1,
			startedIn: 1,
		});
		expect(counted.sessions.map((each) => each.session)).toEqual([ALPHA]);
	});

	it("list the sessions said most and count the rest, so an answer is bounded whatever the span", () => {
		const many = LISTED_MOST + 2;
		for (let nth = 0; nth < many; nth += 1) {
			const session = `019a0000-0000-7000-8000-0000abcd${String(nth).padStart(4, "0")}`;
			said(NOON + nth * MINUTE, { session });
		}
		// The last two are said a second line each, so they are listed first.
		said(NOON + 30 * MINUTE, {
			session: `019a0000-0000-7000-8000-0000abcd${String(many - 1).padStart(4, "0")}`,
		});

		const counted = countOwnLines(folder, NOON - HOUR, NOON + HOUR);

		expect(counted).toMatchObject({ said: many + 1, saidTo: many });
		expect(counted.sessions).toHaveLength(LISTED_MOST);
		expect(counted.sessions[0]).toMatchObject({ said: 2 });
	});

	it("are found across midnight, in the day's file before and after", () => {
		const midnight = Date.UTC(2026, 11, 12);
		said(midnight - MINUTE);
		said(midnight + MINUTE, { session: BRAVO });

		const counted = countOwnLines(folder, midnight - HOUR, midnight + HOUR);

		expect(counted.said).toBe(2);
		expect(counted.sessions).toHaveLength(2);
	});

	it.each([
		// Said at 02:00 UTC on the twelfth, the eleventh where they are.
		["before", "America/Toronto", Date.UTC(2026, 11, 12, 2)],
		// Said at 22:00 UTC on the twelfth, the thirteenth where they are.
		["after", "Pacific/Kiritimati", Date.UTC(2026, 11, 12, 22)],
	])(
		"are found in a file named for the day %s, where the person's zone put it, between the record's ends",
		(_, zone, at) => {
			// The record's first and last days are read whatever the span.
			said(at - 96 * HOUR, { session: BRAVO });
			said(at + 96 * HOUR, { session: BRAVO });
			const why = keepOwnLine(
				folder,
				{ at, session: ALPHA, machine: "saturn", words: SECRET, how: "typed" },
				zone,
			);
			expect(why, "the line was kept").toBeUndefined();

			expect(countOwnLines(folder, at - MINUTE, at + MINUTE).said).toBe(1);
		},
	);

	it("are found up to an end as far off as a time can be said", () => {
		said(NOON - 96 * HOUR);
		said(NOON);
		said(NOON + 96 * HOUR);

		const counted = countOwnLines(
			folder,
			NOON - HOUR,
			Date.UTC(9999, 11, 31, 23, 59, 59),
		);

		expect(counted.said).toBe(2);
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
			saidTo: 0,
			started: 0,
			startedIn: 0,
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
	it("is counted, and nothing of it given back, where a line's session or quest is shaped as none", () => {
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

		// A machine is never said, so whatever a line names as one is
		// neither a reason to pass the line over nor a word given back.
		expect(counted).toMatchObject({ said: 4, unread: 2 });
		expect(JSON.stringify(counted)).not.toContain(SECRET);
		expect(JSON.stringify(counted)).not.toContain("mmmm");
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

	it("is passed over where a day's file is a folder, too large to read whole, or closed to its reader", () => {
		said(NOON);
		mkdirSync(join(folder, "2026-12-10-from-pluto.jsonl"));
		const large = join(folder, "2026-12-11-from-pluto.jsonl");
		writeFileSync(large, "");
		// Sparse: no byte of it is written.
		truncateSync(large, 64 * 1024 * 1024 + 1);
		const closed = join(folder, "2026-12-12-from-pluto.jsonl");
		writeFileSync(closed, "");
		chmodSync(closed, 0);
		// An account that opens anything is passed over nothing by a mode.
		const opens = process.getuid?.() === 0;

		const counted = countOwnLines(folder, NOON - HOUR, NOON + HOUR);

		expect(counted.said).toBe(1);
		expect(counted.passedOver).toEqual([
			"2026-12-10 is no plain file",
			"2026-12-11 is too large to read whole",
			...(opens ? [] : ["2026-12-12 can't be read (EACCES)"]),
		]);
	});

	it("names the files passed over up to a bound, and counts the rest", () => {
		said(NOON);
		const elsewhere = join(folder, "..", "elsewhere.jsonl");
		writeFileSync(elsewhere, "");
		for (let day = 1; day <= LISTED_MOST + 2; day += 1) {
			symlinkSync(
				elsewhere,
				join(
					folder,
					`2026-11-${String(day).padStart(2, "0")}-from-pluto.jsonl`,
				),
			);
		}

		const counted = countOwnLines(folder, Date.UTC(2026, 10, 1), NOON + HOUR);

		expect(counted.passedOver).toHaveLength(LISTED_MOST + 1);
		expect(counted.passedOver.at(-1)).toBe("2 more files");
	});

	it("says a folder that can't be listed is not read, rather than a record that holds no line", () => {
		mkdirSync(join(folder, ".."), { recursive: true });
		writeFileSync(folder, "");

		const counted = countOwnLines(folder, NOON - HOUR, NOON + HOUR);

		expect(counted).toMatchObject({
			said: 0,
			passedOver: ["the record's folder can't be listed (ENOTDIR)"],
		});
	});

	it("is left alone where a name in the folder is no day's file", () => {
		said(NOON);
		mkdirSync(join(folder, "2026-12-11-from-saturn.jsonl.d"));
		writeFileSync(join(folder, "notes.txt"), SECRET);

		const counted = countOwnLines(folder, NOON - HOUR, NOON + HOUR);

		expect(counted).toMatchObject({ said: 1, passedOver: [] });
	});
});
