/**
 * Evidence that the person is back, read from the lines they type
 * while the machine's word says they are away.
 */

import {
	existsSync,
	mkdtempSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	AT_DESK_FOR_MS,
	atTheDesk,
	backOn,
	deskMark,
	noteTyped,
	type TypedLines,
} from "../../../../lib/internal/away/evidence.ts";

const SINCE = "2026-12-04T06:27:46.000Z";
const AT = new Date("2026-12-04T14:00:00.000Z");
const later = (ms: number) => new Date(AT.getTime() + ms);

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "away-typed-"));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

describe("the lines typed during an absence", () => {
	it("keeps a session's first and latest, and counts no other session yet", () => {
		const first = noteTyped("a", SINCE, AT, dir);
		const again = noteTyped("a", SINCE, later(60_000), dir);

		expect(first).toEqual({
			own: { since: SINCE, first: AT.toISOString(), last: AT.toISOString() },
			others: 0,
		});
		expect(again).toEqual({
			own: {
				since: SINCE,
				first: AT.toISOString(),
				last: later(60_000).toISOString(),
			},
			others: 0,
		});
	});

	it("counts each other session with a line in the same absence", () => {
		noteTyped("a", SINCE, AT, dir);
		noteTyped("b", SINCE, later(1000), dir);

		expect(noteTyped("c", SINCE, later(2000), dir).others).toBe(2);
		expect(noteTyped("a", SINCE, later(3000), dir).others).toBe(2);
	});

	it("counts nothing typed in an earlier absence, the session's own first line among it", () => {
		const next = "2026-12-05T03:00:00.000Z";
		noteTyped("a", SINCE, AT, dir);
		noteTyped("b", SINCE, AT, dir);

		const lines = noteTyped("a", next, later(60 * 60_000), dir);

		expect(lines.others, "b's line was in the absence before").toBe(0);
		expect(lines.own.first, "its own starts again").toBe(
			later(60 * 60_000).toISOString(),
		);
	});

	it("reads past a file that is no record, and removes one a day old of another absence", () => {
		writeFileSync(join(dir, "cut.json"), '{"since":"2026-12-0');
		writeFileSync(
			join(dir, "odd.json"),
			JSON.stringify({ since: SINCE, first: "no time", last: 3 }),
		);
		noteTyped("old", "2026-12-01T00:00:00.000Z", AT, dir);
		const then = (AT.getTime() - 25 * 60 * 60_000) / 1000;
		utimesSync(join(dir, "old.json"), then, then);
		noteTyped("recent", "2026-12-01T00:00:00.000Z", AT, dir);
		writeFileSync(join(dir, "notes.txt"), "kept");

		expect(noteTyped("a", SINCE, AT, dir).others).toBe(0);
		expect(existsSync(join(dir, "old.json")), "the day-old record").toBe(false);
		expect(existsSync(join(dir, "recent.json")), "one written today").toBe(
			true,
		);
		expect(existsSync(join(dir, "notes.txt")), "no record of ours").toBe(true);
	});

	it("names its file by the session's id alone, whatever the id holds", () => {
		noteTyped("../../elsewhere", SINCE, AT, dir);

		expect(existsSync(join(dir, ".._.._elsewhere.json")), "in the folder").toBe(
			true,
		);
	});
});

describe("what the lines prove", () => {
	const lines = (others: number, first = AT): TypedLines => ({
		own: { since: SINCE, first: first.toISOString(), last: AT.toISOString() },
		others,
	});

	it("is nothing for one session's line, at the desk or not", () => {
		expect(backOn(lines(0), AT, true)).toBeUndefined();
		expect(backOn(lines(0), later(AT_DESK_FOR_MS - 1), true)).toBeUndefined();
		expect(
			backOn(lines(0), later(9 * 60 * 60_000), false),
			"hours on, from elsewhere",
		).toBeUndefined();
	});

	it("is the person back once a second session has a line", () => {
		expect(backOn(lines(1), AT, false)).toBe(
			"typed in two sessions since leaving",
		);
	});

	it("is the person back on a line at the desk ten minutes after the first", () => {
		expect(backOn(lines(0), later(AT_DESK_FOR_MS), true)).toBe(
			"typed at the desk ten minutes after your first line",
		);
	});
});

describe("the desktop's mark", () => {
	it("is in the login's runtime folder, and nowhere on a machine with none", () => {
		expect(deskMark({ XDG_RUNTIME_DIR: "/run/user/1000" })).toBe(
			"/run/user/1000/someone-at-the-machine",
		);
		expect(deskMark({})).toBeUndefined();
	});

	it("says someone is at the desk only while it stands", () => {
		const mark = join(dir, "someone-at-the-machine");

		expect(atTheDesk(mark), "no mark").toBe(false);
		expect(atTheDesk(undefined), "no folder for one").toBe(false);
		writeFileSync(mark, "");
		expect(atTheDesk(mark), "the mark").toBe(true);
	});
});
