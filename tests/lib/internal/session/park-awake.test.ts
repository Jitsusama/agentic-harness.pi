/**
 * Clearing the awake notes that outlived what wrote them: a note from
 * before the boot, or one whose process died without clearing it.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	awakePath,
	clearOutlivedAwake,
	pidSpace,
	writeAwake,
} from "../../../../lib/internal/session/park.ts";

const BOOT = Date.parse("2026-12-01T10:00:00Z");
const booted = () => BOOT;
const LIVE = 4242;
const DEAD = 4343;
const runs = (pid: number) => pid === LIVE;

let folder: string;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "awake-"));
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

/** Write a note for `session`, dated on disk `at`, naming `pid` if given. */
function note(session: string, at: number, pid?: number): string {
	writeAwake(
		{
			session,
			why: "not idle long enough",
			since: new Date(at).toISOString(),
			...(pid !== undefined ? { pid } : {}),
		},
		folder,
	);
	const path = awakePath(session, folder);
	utimesSync(path, at / 1000, at / 1000);
	return path;
}

describe("clearing awake notes that outlived what wrote them", () => {
	it("clears a note from before the boot, whatever process it names", () => {
		const old = note("old", BOOT - 60_000, LIVE);
		const unsigned = note("unsigned", BOOT - 60_000);

		expect(clearOutlivedAwake(folder, booted, runs)).toEqual([
			"old",
			"unsigned",
		]);
		expect(existsSync(old), "the old note cleared").toBe(false);
		expect(existsSync(unsigned), "the unsigned note cleared").toBe(false);
	});

	it("clears a note from this boot whose process is gone", () => {
		const dead = note("dead", BOOT + 60_000, DEAD);

		expect(clearOutlivedAwake(folder, booted, runs)).toEqual(["dead"]);
		expect(existsSync(dead), "the dead process's note cleared").toBe(false);
	});

	it("keeps a note from this boot whose process runs", () => {
		const live = note("live", BOOT + 60_000, LIVE);

		expect(clearOutlivedAwake(folder, booted, runs)).toEqual([]);
		expect(existsSync(live), "the live process's note kept").toBe(true);
	});

	it("keeps a note from this boot that names no process, as an older harness wrote", () => {
		const unsigned = note("unsigned", BOOT + 60_000);

		expect(clearOutlivedAwake(folder, booted, runs)).toEqual([]);
		expect(existsSync(unsigned), "the unsigned note kept").toBe(true);
	});

	it("keeps a half-written note from this boot, to judge at the next sweep", () => {
		mkdirSync(join(folder, "awake"), { recursive: true });
		const half = awakePath("half", folder);
		writeFileSync(half, '{"session":"half","pid":43');

		expect(clearOutlivedAwake(folder, booted, runs)).toEqual([]);
		expect(existsSync(half), "the half-written note kept").toBe(true);
	});

	it("judges no note by the boot where the machine won't say when it booted", () => {
		const old = note("old", BOOT - 60_000, LIVE);

		expect(clearOutlivedAwake(folder, () => undefined, runs)).toEqual([]);
		expect(existsSync(old), "the old note kept").toBe(true);
	});

	// Council 000097, E: under bubblewrap's --unshare-pid every pid
	// outside reads as dead, and one counted inside means nothing here.
	it("keeps a note whose pid was counted in another pid namespace, either way", () => {
		const here = pidSpace();
		const inside = note("inside", BOOT + 60_000, DEAD);
		if (here !== undefined) {
			expect(
				JSON.parse(readFileSync(inside, "utf8")),
				"a note says its pid's namespace",
			).toMatchObject({ pidSpace: here });
		}
		writeAwake(
			{
				session: "outside",
				why: "not idle long enough",
				since: new Date(BOOT + 60_000).toISOString(),
				pid: DEAD,
				pidSpace: "pid:[1]",
			},
			folder,
		);
		const outside = awakePath("outside", folder);
		utimesSync(outside, (BOOT + 60_000) / 1000, (BOOT + 60_000) / 1000);

		expect(
			clearOutlivedAwake(folder, booted, runs, "pid:[2]"),
			"a sweep in a fence's own namespace clears nothing",
		).toEqual([]);
		expect(existsSync(inside), "the note counted inside kept").toBe(true);
		expect(existsSync(outside), "the note counted outside kept").toBe(true);
	});

	it("finds nothing to clear where no note was ever written", () => {
		expect(clearOutlivedAwake(folder, booted, runs)).toEqual([]);
	});

	it("takes this machine's process table unless given one", () => {
		const own = note("own", Date.now(), process.pid);

		expect(clearOutlivedAwake(folder, () => 0)).toEqual([]);
		expect(existsSync(own), "this process's own note kept").toBe(true);
	});
});
