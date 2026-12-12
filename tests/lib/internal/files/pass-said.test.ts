/**
 * What a journal is told of each store's last bounded pass: its
 * stamp's own numbers, and nothing a stamp's writer could slip in.
 */

import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { passesLine } from "../../../../lib/internal/files/pass-said.ts";

const MIB = 1024 * 1024;
const BEGAN = Date.UTC(2026, 11, 10, 13, 48, 40);

let folder = "";

beforeEach(() => {
	folder = fs.mkdtempSync(path.join(os.tmpdir(), "pass-said-"));
});

afterEach(() => {
	fs.rmSync(folder, { recursive: true, force: true });
});

/** The counts a pass over run folders writes, and the words for each. */
const RUNS = [["removed", "rounds removed"]] as const;

/** The counts a pass over stored results writes. */
const RESULTS = [
	["folders", "folders read"],
	["payloads", "payloads removed"],
] as const;

/** A stamp named `name` in the folder, holding `said` as it stands. */
function stamp(name: string, said: unknown): string {
	const at = path.join(folder, name);
	fs.writeFileSync(at, typeof said === "string" ? said : JSON.stringify(said));
	return at;
}

describe("passesLine", () => {
	it("says when a pass began, how long it took, what it took and that it stopped full", async () => {
		const rounds = stamp("rounds.json", {
			began: BEGAN,
			ended: BEGAN + 13_400,
			removed: 17,
			bytes: 102.5 * MIB,
			full: true,
		});

		expect(
			await passesLine([
				{ what: "review rounds", stamp: rounds, counts: RUNS },
			]),
		).toBe(
			"last bounded passes, as their stamps say: " +
				"review rounds: began 2026-12-10T13:48:40Z, ended 13 s on, " +
				"rounds removed 17, 102.5 MiB, stopped full",
		);
	});

	it("says a pass a hold stopped was stopped by it, and none of what the stamp names as the hold", async () => {
		const folders = stamp("folders.json", {
			began: BEGAN,
			ended: BEGAN + 2_000,
			removed: 1,
			heldBy: { file: "/state/a-hold; and a line of its own" },
		});

		expect(
			await passesLine([
				{ what: "engine folders", stamp: folders, counts: RUNS },
			]),
		).toBe(
			"last bounded passes, as their stamps say: " +
				"engine folders: began 2026-12-10T13:48:40Z, ended 2 s on, " +
				"rounds removed 1, stopped by a hold",
		);
	});

	it("says nothing of a hold where the stamp names none a pass could have written", async () => {
		const said: string[] = [];
		for (const heldBy of ["a file", true, 1, null, ["/state/a-hold"]]) {
			const folders = stamp("folders.json", { began: BEGAN, heldBy });
			said.push(
				await passesLine([
					{ what: "engine folders", stamp: folders, counts: RUNS },
				]),
			);
		}

		expect(said.filter((line) => line.includes("hold"))).toEqual([]);
	});

	it("says each store in the order given, each count under its store's own words", async () => {
		const results = stamp("results.json", {
			began: BEGAN,
			ended: BEGAN + 400,
			bytes: 0,
			payloads: 12,
			folders: 3,
		});

		expect(
			await passesLine([
				{ what: "tool results", stamp: results, counts: RESULTS },
				{
					what: "fleet runs",
					stamp: path.join(folder, "none.json"),
					counts: RUNS,
				},
			]),
		).toBe(
			"last bounded passes, as their stamps say: " +
				"tool results: began 2026-12-10T13:48:40Z, ended 0 s on, " +
				"folders read 3, payloads removed 12, 0.0 MiB; " +
				"fleet runs: no stamp",
		);
	});

	it("says a pass that has not said it ended, running or cut short", async () => {
		const cut = stamp("cut.json", { began: BEGAN });

		expect(
			await passesLine([{ what: "compiled code", stamp: cut, counts: RUNS }]),
		).toBe(
			"last bounded passes, as their stamps say: " +
				"compiled code: began 2026-12-10T13:48:40Z, has not said it ended",
		);
	});

	it("says as unread a stamp that is torn, of another shape, too long, far off or no plain file", async () => {
		const real = stamp("real.json", { began: BEGAN, ended: BEGAN });
		const link = path.join(folder, "link.json");
		fs.symlinkSync(real, link);
		const pipe = path.join(folder, "pipe.json");
		execFileSync("mkfifo", [pipe]);
		const unread = [
			stamp("torn.json", '{"began": 17'),
			stamp("list.json", [BEGAN]),
			stamp("word.json", { began: "today" }),
			stamp("far.json", { began: 1e300 }),
			// A year of five figures is said in a longer form no line cuts well.
			stamp("late.json", { began: Date.UTC(10_000, 0, 1) }),
			stamp("early.json", { began: -1 }),
			stamp("long.json", `{"began": ${BEGAN}, "pad": "${"x".repeat(4_062)}"}`),
			link,
			pipe,
			folder,
		];
		expect(fs.statSync(unread[6] ?? "").size, "one byte past the most").toBe(
			4_097,
		);

		const line = await passesLine(
			unread.map((at, index) => ({
				what: `s${index}`,
				stamp: at,
				counts: RUNS,
			})),
		);

		expect(line).toBe(
			`last bounded passes, as their stamps say: ${unread
				.map((_, index) => `s${index}: stamp unread`)
				.join("; ")}`,
		);
	});

	it("reads a stamp as long as the most a stamp may be", async () => {
		const most = stamp(
			"most.json",
			`{"began": ${BEGAN}, "pad": "${"x".repeat(4_061)}"}`,
		);
		expect(fs.statSync(most).size, "the most a stamp may be").toBe(4_096);

		expect(
			await passesLine([{ what: "at most", stamp: most, counts: RUNS }]),
		).toBe(
			"last bounded passes, as their stamps say: " +
				"at most: began 2026-12-10T13:48:40Z, has not said it ended",
		);
	});

	it("says no count but its store's own, whole and no larger than a count can be", async () => {
		const forged = stamp("forged.json", {
			began: BEGAN,
			ended: BEGAN - 5,
			"removed 9; held by a roster": 1,
			words: "all is well",
			nested: { removed: 4 },
			owned: 3,
			rosters: 2,
			payloads: -1,
			folders: 1.5,
			bytes: 2 ** 60,
			full: "yes",
		});
		const large = stamp("large.json", {
			began: BEGAN,
			ended: BEGAN,
			folders: 2 ** 53,
			payloads: "12",
			removed: 7,
		});

		expect(
			await passesLine([
				{ what: "forged", stamp: forged, counts: RESULTS },
				{ what: "large", stamp: large, counts: RESULTS },
			]),
		).toBe(
			"last bounded passes, as their stamps say: " +
				"forged: began 2026-12-10T13:48:40Z, has not said it ended; " +
				"large: began 2026-12-10T13:48:40Z, ended 0 s on",
		);
	});

	it("says there are none where no store is named", async () => {
		expect(await passesLine([])).toBe(
			"last bounded passes, as their stamps say: none named",
		);
	});
});
