import { describe, expect, it } from "vitest";
import {
	entryStamp,
	journeyEntriesFrom,
	mergeJourneyBodies,
} from "../../../lib/internal/quest/documents/journey.ts";

const proseOf = (lines: readonly string[]) =>
	journeyEntriesFrom(lines).map((entry) => entry.prose);

describe("a Journey entry's stamp", () => {
	it("says the day, the minute and the offset from UTC where it was written", () => {
		const stamp = entryStamp(new Date("2026-12-04T23:12:40Z"));

		expect(stamp).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2} [+-]\d{2}:\d{2}$/);
		expect(
			Date.parse(stamp.replace(/^(\S+) (\S+) (\S+)$/, "$1T$2:00$3")),
			"it names the minute the entry was written in",
		).toBe(Date.parse("2026-12-04T23:12:00Z"));
	});

	it("is read with its entry, and a bare day still is", () => {
		const entries = journeyEntriesFrom([
			"- **2026-12-04 18:12 -05:00**: Stamped.",
			"  It runs on.",
			"- **2026-12-03**: Bare.",
		]);

		expect(entries).toEqual([
			{ date: "2026-12-04", prose: "Stamped.\nIt runs on." },
			{ date: "2026-12-03", prose: "Bare." },
		]);
	});
});

describe("two Journey bodies read as one", () => {
	it("interleaves two files of one day by when each entry was written", () => {
		const home = [
			"- **2026-12-04 18:30 -05:00**: Home, third.",
			"- **2026-12-04 18:10 -05:00**: Home, first.",
		];
		const room = ["- **2026-12-04 18:20 -05:00**: Room, second."];

		expect(proseOf(mergeJourneyBodies(home, room))).toEqual([
			"Home, third.",
			"Room, second.",
			"Home, first.",
		]);
	});

	// A room's clock runs in UTC and home's in Joel's zone, so the day a
	// stamp names is not the order two entries were written in.
	it("puts an entry stamped in another offset where its instant falls", () => {
		const home = ["- **2026-12-04 19:06 -05:00**: Home, a minute later."];
		const room = ["- **2026-12-05 00:05 +00:00**: Room, a minute earlier."];

		expect(proseOf(mergeJourneyBodies(room, home))).toEqual([
			"Home, a minute later.",
			"Room, a minute earlier.",
		]);
	});

	// A machine still on code from before the stamp writes bare days, and
	// its newest entry must not hide below a day's stamped ones.
	it("reads a bare day as the end of its day, ahead of that day's stamped entries", () => {
		// Noon, half a day clear of where any zone ends either bare day.
		const stamped = ["- **2026-12-04 12:00 +00:00**: Stamped that morning."];
		const bare = [
			"- **2026-12-05**: Bare, that day.",
			"- **2026-12-03**: Bare, the day before.",
		];

		expect(proseOf(mergeJourneyBodies(stamped, bare))).toEqual([
			"Bare, that day.",
			"Stamped that morning.",
			"Bare, the day before.",
		]);
	});

	// Two machines each swept one README's entry into a file of its own.
	it("says once an entry two bodies hold line for line", () => {
		const swept = ["- **2026-12-03**: Created.", "  And why."];
		const home = ["- **2026-12-04 18:06 -05:00**: Home.", ...swept];
		const room = ["- **2026-12-05 00:05 +00:00**: Room.", ...swept];

		expect(proseOf(mergeJourneyBodies(home, room))).toEqual([
			"Room.",
			"Home.",
			"Created.\nAnd why.",
		]);
	});

	it("keeps the first body's entry ahead where two were written in one minute", () => {
		const first = ["- **2026-12-04 18:12 -05:00**: First."];
		const second = ["- **2026-12-04 18:12 -05:00**: Second."];

		expect(proseOf(mergeJourneyBodies(first, second))).toEqual([
			"First.",
			"Second.",
		]);
	});
});
