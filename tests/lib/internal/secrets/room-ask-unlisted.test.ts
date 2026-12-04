/**
 * What rooms asked to run and were refused for being on no list is
 * counted at home by the program's name, so the list grows from what
 * was asked for.
 */

import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	countUnlisted,
	UNLISTED_NAMED_MOST,
	unlistedAsked,
} from "../../../../lib/internal/secrets/room-ask-unlisted.ts";

let root: string;
let path: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "unlisted-"));
	path = join(root, "state", "room-asks-unlisted.json");
});
afterEach(() => {
	chmodSync(root, 0o755);
	rmSync(root, { recursive: true, force: true });
});

/** Counts one ask for `program` from `machine` at `minute` past nine. */
function count(program: string, machine = "room-8", minute = 0) {
	return countUnlisted({
		path,
		program,
		machine,
		now: () => new Date(Date.UTC(2026, 11, 4, 9, minute)),
	});
}

describe("the programs rooms asked for that are on no list", () => {
	it("are counted by name, with when each was last asked for and by which machine", async () => {
		expect(await count("npm", "room-8", 0), "it was counted").toBe(true);
		await count("cargo", "room-8", 1);
		await count("npm", "room-9", 2);

		expect(unlistedAsked(path)).toEqual({
			npm: { asked: 2, last: "2026-12-04T09:02:00.000Z", from: "room-9" },
			cargo: { asked: 1, last: "2026-12-04T09:01:00.000Z", from: "room-8" },
		});
	});

	it("lose none of the asks counted at once", async () => {
		await Promise.all(Array.from({ length: 8 }, () => count("npm")));

		expect(unlistedAsked(path).npm?.asked).toBe(8);
	});

	// The round on #2758, E: the case above passes with no lock, since
	// one process counts each ask in one go. Another process's count is
	// what the lock is for.
	it("wait for another process that is writing the count, and count on top of what it wrote", async () => {
		mkdirSync(join(root, "state"));
		writeFileSync(`${path}.lock`, String(process.ppid));

		const counting = count("npm", "room-8", 5);
		// A real pause is the point: the count must still be waiting when
		// the other writer ends, a few of the lock's 20 ms looks later.
		await new Promise((done) => setTimeout(done, 80));
		expect(existsSync(path), "it wrote while another held the lock").toBe(
			false,
		);
		writeFileSync(
			path,
			JSON.stringify({
				npm: { asked: 5, last: "2026-12-04T09:00:00.000Z", from: "room-9" },
			}),
		);
		rmSync(`${path}.lock`);

		expect(await counting, "it was counted").toBe(true);
		expect(unlistedAsked(path).npm).toEqual({
			asked: 6,
			last: "2026-12-04T09:05:00.000Z",
			from: "room-8",
		});
	});

	it("hold no more names than the most, the one asked for longest ago going first", async () => {
		mkdirSync(join(root, "state"));
		const held = Object.fromEntries(
			Array.from({ length: UNLISTED_NAMED_MOST }, (_, at) => [
				`tool-${at}`,
				{
					asked: 1,
					last: new Date(Date.UTC(2026, 11, 3, 0, at)).toISOString(),
					from: "room-8",
				},
			]),
		);
		writeFileSync(path, JSON.stringify(held));

		await count("npm");

		const names = Object.keys(unlistedAsked(path));
		expect(names).toHaveLength(UNLISTED_NAMED_MOST);
		expect(names).toContain("npm");
		expect(names, "the one asked for longest ago").not.toContain("tool-0");
		expect(names).toContain("tool-1");
	});

	it.each([
		["no file", undefined],
		["half a file", "{ half"],
		["a list", "[1]"],
	])("begin anew where there is %s", async (_what, content) => {
		mkdirSync(join(root, "state"));
		if (content !== undefined) writeFileSync(path, content);

		await count("npm");

		expect(unlistedAsked(path)).toEqual({
			npm: { asked: 1, last: "2026-12-04T09:00:00.000Z", from: "room-8" },
		});
	});

	it("keep the names that read as counted and drop what doesn't", async () => {
		mkdirSync(join(root, "state"));
		writeFileSync(
			path,
			JSON.stringify({
				cargo: { asked: 3, last: "2026-12-03T09:00:00.000Z", from: "room-8" },
				odd: "not a count",
				half: { asked: "many" },
				undated: { asked: 2, from: "room-8" },
			}),
		);

		await count("npm");

		expect(Object.keys(unlistedAsked(path)).sort()).toEqual(["cargo", "npm"]);
	});

	// Root writes whatever a folder's mode says, so the refusal this
	// needs can't be had as root; the builders and CI run it as a user.
	it.skipIf(process.getuid?.() === 0)(
		"answer that nothing was counted where the count can't be written, and fail nothing",
		async () => {
			chmodSync(root, 0o500);

			expect(await count("npm"), "it was counted").toBe(false);
		},
	);
});
