/**
 * The sentence of its own a push road's entry may hold, said where a
 * push is turned toward the road: kept on one plain line and to a
 * length, joined to the entry it was written in, and never a reason
 * to leave the road itself out or to fault another checkout's push.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	configuredPushRoad,
	configuredPushRoads,
	parseWorkPushRoads,
} from "../../../lib/core/work/push-road.ts";

const FOLDER = "/w/.git";

/** What the section's one road is read as, and what was wrong. */
function parsed(says: unknown) {
	return parseWorkPushRoads({
		pushRoads: { "/w/.git/": { run: "/opt/carry", says } },
	});
}

describe("the sentence a push road's entry holds", () => {
	it("is kept with the road, on one line", () => {
		const { roads, problems } = parsed(
			"  What the work tool can't carry\n goes from a room.  ",
		);

		expect(roads[FOLDER]).toEqual({
			run: "/opt/carry",
			seconds: 300,
			says: "What the work tool can't carry goes from a room.",
		});
		expect(problems).toEqual([]);
	});

	it("leaves a road that holds none as it was", () => {
		expect(parsed(undefined).roads[FOLDER]).toEqual({
			run: "/opt/carry",
			seconds: 300,
		});
		expect(parsed("   ").roads[FOLDER]).toEqual({
			run: "/opt/carry",
			seconds: 300,
		});
	});

	it("says no control character, line break of any kind or turn of direction", () => {
		const { roads } = parsed("Tags\u0085go\u001bfrom\u202Ea\u2028room.");

		expect(roads[FOLDER]?.says).toBe("Tags go from a room.");
	});

	it("keeps the road where its sentence is no text, the fault kept with it", () => {
		const { roads, problems } = parsed(7);

		expect(roads[FOLDER]).toEqual({
			run: "/opt/carry",
			seconds: 300,
			saysWrong:
				"work.pushRoads./w/.git/: says is not text, so the road says none.",
		});
		expect(problems).toEqual([]);
	});

	it("keeps a sentence of 300 characters whole, counted once it is one line", () => {
		const whole = parsed("a".repeat(300));
		const spaced = parsed(`${"a".repeat(290)}${" ".repeat(20)}\n  go by it`);

		expect(whole.roads[FOLDER]?.says).toBe("a".repeat(300));
		expect(whole.roads[FOLDER]?.saysWrong).toBe(undefined);
		expect(spaced.roads[FOLDER]?.says).toBe(`${"a".repeat(290)} go by it`);
		expect(spaced.roads[FOLDER]?.saysWrong).toBe(undefined);
	});

	it("cuts a sentence past 300 characters, the fault kept with the road", () => {
		const { roads, problems } = parsed("a".repeat(301));

		expect(roads[FOLDER]?.says).toBe("a".repeat(300));
		expect(roads[FOLDER]?.saysWrong).toBe(
			"work.pushRoads./w/.git/: says is past 300 characters, so its first 300 are said.",
		);
		expect(problems).toEqual([]);
	});

	it("never cuts a character in half, nor says half of one written so", () => {
		const cut = parsed(`${"a".repeat(299)}\u{1F600}b`);
		const lone = parsed("Go by \uD83D a room.");

		expect(cut.roads[FOLDER]?.says).toBe("a".repeat(299));
		expect(lone.roads[FOLDER]?.says).toBe("Go by a room.");
	});

	it("reads no sentence for an entry that isn't a road", () => {
		const { roads, problems } = parseWorkPushRoads({
			pushRoads: { "/w/.git": { seconds: 60, says: "Go by a room." } },
		});

		expect(roads).toEqual({});
		expect(problems).toEqual([
			"work.pushRoads./w/.git: run is not shell text.",
		]);
	});

	it("joins a sentence only to the entry it was written in", () => {
		const beside = parseWorkPushRoads({
			pushRoads: {
				"/w/.git": { seconds: 60, says: "Go by a room." },
				"/w/.git/": { run: "/opt/carry" },
			},
		});
		const over = parseWorkPushRoads({
			pushRoads: {
				"/w/.git": { run: "/opt/old", says: "Tags go from A." },
				"/w/.git/": { run: "/opt/new" },
			},
		});

		expect(beside.roads[FOLDER]).toEqual({ run: "/opt/carry", seconds: 300 });
		expect(over.roads[FOLDER]).toEqual({ run: "/opt/new", seconds: 300 });
	});
});

describe("a road's sentence, read from the config's file", () => {
	let dir: string;
	let config: string;

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "road-says-"));
		config = join(dir, "config.json");
	});

	afterEach(() => {
		rmSync(dir, { recursive: true, force: true });
	});

	/** Write a config whose one road, for /w/.git, holds `says`. */
	function write(says: unknown): void {
		writeFileSync(
			config,
			JSON.stringify({
				sections: {
					work: { pushRoads: { [FOLDER]: { run: "/opt/carry", says } } },
				},
			}),
		);
	}

	it("reaches whoever reads every road", async () => {
		write("Go by a room.");

		expect(await configuredPushRoads(config)).toEqual({
			[FOLDER]: { run: "/opt/carry", seconds: 300, says: "Go by a room." },
		});
	});

	it("faults no push of a checkout with no road when written wrong", async () => {
		write(7);

		expect(await configuredPushRoad("/repos/none/.git", config)).toBe(
			undefined,
		);
	});
});
