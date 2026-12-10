/**
 * The sentence of its own a push road's entry may hold, said where a
 * push is turned toward the road: kept on one line and to a length,
 * and never a reason to leave the road itself out.
 */

import { describe, expect, it } from "vitest";
import { parseWorkPushRoads } from "../../../lib/core/work/push-road.ts";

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

	it("keeps the road where its sentence is no text, saying so", () => {
		const { roads, problems } = parsed(7);

		expect(roads[FOLDER]).toEqual({ run: "/opt/carry", seconds: 300 });
		expect(problems).toEqual([
			"work.pushRoads./w/.git/: says is not text, so the road says none.",
		]);
	});

	it("cuts a sentence past 300 characters, saying so", () => {
		const { roads, problems } = parsed("a".repeat(301));

		expect(roads[FOLDER]?.says).toBe("a".repeat(300));
		expect(problems).toEqual([
			"work.pushRoads./w/.git/: says is past 300 characters, so its first 300 are said.",
		]);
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
});
