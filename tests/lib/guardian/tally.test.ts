import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	countedBy,
	forgetOld,
	type Tallied,
	tallied,
	tally,
} from "../../../lib/guardian/tally.ts";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.parse("2026-12-06T21:00:00Z");

let folder: string;

beforeEach(() => {
	folder = join(mkdtempSync(join(tmpdir(), "guard-tally-")), "tally");
});

afterEach(() => {
	rmSync(join(folder, ".."), { recursive: true, force: true });
});

const row = (over: Partial<Tallied> = {}): Tallied => ({
	at: new Date(NOW - HOUR).toISOString(),
	guard: "commit",
	kind: "refused",
	mode: "redirect",
	session: "session-a",
	...over,
});

describe("the machine's tally of guard reports", () => {
	it("keeps a report in its day's file and reads it back", async () => {
		await tally(folder, row());

		expect(readdirSync(folder)).toEqual(["2026-12-06.jsonl"]);
		expect(await tallied(folder, NOW)).toEqual([row()]);
	});

	it("reads the reports of every session, oldest day first", async () => {
		const earlier = row({
			at: new Date(NOW - 3 * DAY).toISOString(),
			session: "session-b",
			kind: "fixed",
			mode: "block",
		});
		await tally(folder, row());
		await tally(folder, earlier);

		expect(await tallied(folder, NOW)).toEqual([earlier, row()]);
	});

	it("reads nothing where no tally was ever kept", async () => {
		expect(await tallied(folder, NOW)).toEqual([]);
	});

	it("leaves out a report from more than seven days back, or after now", async () => {
		const old = row({ at: new Date(NOW - 7 * DAY - HOUR).toISOString() });
		const ahead = row({ at: new Date(NOW + HOUR).toISOString() });
		const inside = row({ at: new Date(NOW - 7 * DAY + HOUR).toISOString() });
		for (const one of [old, ahead, inside]) await tally(folder, one);

		expect(await tallied(folder, NOW)).toEqual([inside]);
	});

	it("takes a line that is no report as nothing", async () => {
		mkdirSync(folder, { recursive: true });
		writeFileSync(
			join(folder, "2026-12-06.jsonl"),
			[
				"not json",
				JSON.stringify("a string"),
				JSON.stringify({ ...row(), kind: "ignored" }),
				JSON.stringify({ ...row(), mode: "loud" }),
				JSON.stringify({ ...row(), at: "yesterday" }),
				JSON.stringify({ ...row(), guard: 7 }),
				JSON.stringify({ ...row(), session: undefined }),
				JSON.stringify(row()),
				"",
			].join("\n"),
		);

		expect(await tallied(folder, NOW)).toEqual([row()]);
	});

	it("keeps nothing of a report with no time, and refuses nothing", async () => {
		await tally(folder, row({ at: "no time" }));

		expect(await tallied(folder, NOW)).toEqual([]);
	});

	it("says nothing where its folder can't be made", async () => {
		mkdirSync(join(folder, ".."), { recursive: true });
		writeFileSync(folder, "a file where the folder would be");

		await expect(tally(folder, row())).resolves.toBeUndefined();
		expect(await tallied(folder, NOW)).toEqual([]);
	});
});

describe("guard reports counted", () => {
	it("counts each guard's kinds over the last day and the last week", () => {
		const at = (back: number) => new Date(NOW - back).toISOString();
		const counts = countedBy(
			[
				row({ at: at(2 * DAY) }),
				row({ at: at(25 * HOUR), kind: "fixed" }),
				row({ at: at(23 * HOUR) }),
				row({ at: at(HOUR) }),
				row({ at: at(HOUR), kind: "overridden" }),
				row({ at: at(HOUR), guard: "history", kind: "waved", mode: "off" }),
			],
			NOW,
		);

		expect([...counts]).toEqual([
			[
				"commit",
				{
					day: { refused: 2, overridden: 1 },
					week: { refused: 3, fixed: 1, overridden: 1 },
				},
			],
			["history", { day: { waved: 1 }, week: { waved: 1 } }],
		]);
	});

	it("counts nothing of no reports", () => {
		expect(countedBy([], NOW).size).toBe(0);
	});
});

describe("an old day of the tally", () => {
	it("goes after thirty days, and nothing else in the folder does", async () => {
		mkdirSync(folder, { recursive: true });
		for (const name of [
			"2026-11-05.jsonl",
			"2026-11-06.jsonl",
			"2026-12-06.jsonl",
			"notes.txt",
			"2020-01-01.json",
		]) {
			writeFileSync(join(folder, name), "");
		}

		await forgetOld(folder, NOW);

		expect(readdirSync(folder).sort()).toEqual([
			"2020-01-01.json",
			"2026-11-06.jsonl",
			"2026-12-06.jsonl",
			"notes.txt",
		]);
	});

	it("is nothing to forget where no tally was kept", async () => {
		await expect(forgetOld(folder, NOW)).resolves.toBeUndefined();
	});
});
