/**
 * The two notes a turn is told of the standing, as words: when a line
 * the person says is owed it, what that note hands the model, and when
 * the Landed line is behind what the session landed.
 */

import { describe, expect, it } from "vitest";
import type { Standing } from "../../../extensions/standing-widget/standing.ts";
import {
	landedBehind,
	lastLineOf,
	owedNote,
	owesStanding,
	PERSON_LINE_ENTRY,
	SAME_SITTING_MS,
	staleNote,
	UNATTENDED_MS,
} from "../../../extensions/standing-widget/told.ts";

/** Half past two on a Friday afternoon, in the machine's own zone. */
const NOW = new Date(2026, 11, 4, 14, 30).getTime();
const MINUTE = 60_000;

const STRIP: Standing = {
	landed: { text: "the fence fix", at: NOW - 200 * MINUTE },
	now: { text: "the strip", at: NOW - 95 * MINUTE },
};

describe("whether a line the person says is owed the standing", () => {
	it("is not, in a session nothing has run in", () => {
		expect(owesStanding({ ranAway: false }, NOW), "owed").toBe(false);
	});

	it("is, an hour after their last line here, and not a minute sooner", () => {
		const at = (ago: number) => ({ lastLineAt: NOW - ago, ranAway: false });

		expect(owesStanding(at(UNATTENDED_MS), NOW), "at the hour").toBe(true);
		expect(
			owesStanding(at(UNATTENDED_MS - MINUTE), NOW),
			"a minute short",
		).toBe(false);
	});

	it("is, ten minutes after their last line, when work ran while they were away", () => {
		const at = (ago: number) => ({ lastLineAt: NOW - ago, ranAway: true });

		expect(owesStanding(at(SAME_SITTING_MS), NOW), "at ten minutes").toBe(true);
		expect(
			owesStanding(at(SAME_SITTING_MS - MINUTE), NOW),
			"a second thought typed in the same sitting",
		).toBe(false);
	});

	it("is, when work ran while they were away in a session they never spoke in", () => {
		expect(owesStanding({ ranAway: true }, NOW), "owed").toBe(true);
	});

	it("is, for the first line in a session whose first run began an hour ago", () => {
		expect(
			owesStanding({ ranSince: NOW - UNATTENDED_MS, ranAway: false }, NOW),
			"an hour after its first run",
		).toBe(true);
		expect(
			owesStanding({ ranSince: NOW - 10 * MINUTE, ranAway: false }, NOW),
			"ten minutes after its first run",
		).toBe(false);
	});

	it("goes by their last line, not by a run since, once they have spoken", () => {
		const stretch = {
			lastLineAt: NOW - 10 * MINUTE,
			ranSince: NOW - 3 * UNATTENDED_MS,
			ranAway: false,
		};

		expect(owesStanding(stretch, NOW), "ten minutes after their line").toBe(
			false,
		);
	});
});

describe("the note that the person is owed the standing", () => {
	it("says how long ago they last spoke, to open with the standing, and the strip with each line's time", () => {
		const note = owedNote(
			{ lastLineAt: NOW - 3 * UNATTENDED_MS, ranAway: false },
			STRIP,
			NOW,
		);

		expect(note.split("\n")).toEqual([
			"The person last said a line here 3 hours ago. Open your reply with where things stand, in three or four plain lines they can read cold: what landed since, what you are doing now, and what waits on them or on anyone else. Then deal with what they said.",
			"The strip above the input reads:",
			"Landed: the fence fix (said 11:10)",
			"Now: the strip (said 12:55)",
			"Say things as they are now, and where the strip is behind, set it right with standing.",
		]);
	});

	it.each([
		[61 * MINUTE, "61 minutes"],
		[89 * MINUTE, "89 minutes"],
		[90 * MINUTE, "2 hours"],
		[47 * 60 * MINUTE, "47 hours"],
		[72 * 60 * MINUTE, "3 days"],
	])("says %i ms as %s", (ago, said) => {
		const note = owedNote(
			{ lastLineAt: NOW - ago, ranAway: false },
			STRIP,
			NOW,
		);

		expect(note).toContain(`last said a line here ${said} ago.`);
	});

	it("says work ran while they were away, when it did", () => {
		const note = owedNote(
			{ lastLineAt: NOW - 5 * MINUTE, ranAway: true },
			STRIP,
			NOW,
		);

		expect(note).toContain(
			"5 minutes ago, and work ran here while they were away. Open your reply",
		);
	});

	it("says they never spoke here, in a session nobody typed in", () => {
		const note = owedNote(
			{ ranSince: NOW - 2 * UNATTENDED_MS, ranAway: false },
			STRIP,
			NOW,
		);

		expect(note).toMatch(/^The person has said nothing here until now\. /);
	});

	it("asks for the strip to be set where it says nothing", () => {
		const note = owedNote(
			{ lastLineAt: NOW - UNATTENDED_MS, ranAway: false },
			{},
			NOW,
		);

		expect(note.split("\n")[1]).toBe(
			"The strip above the input says nothing yet; set it with standing as you answer.",
		);
		expect(note).not.toContain("reads:");
	});

	it("says a line from another day with its weekday", () => {
		const note = owedNote(
			{ lastLineAt: NOW - UNATTENDED_MS, ranAway: false },
			{ landed: { text: "the fence fix", at: NOW - 24 * 60 * MINUTE } },
			NOW,
		);

		expect(note).toContain("Landed: the fence fix (said Thu 14:30)");
	});
});

describe("the person's last line, read back from a session's entries", () => {
	const line = (at: unknown) => ({
		type: "custom",
		customType: PERSON_LINE_ENTRY,
		data: { at },
	});

	it("is the newest kept", () => {
		expect(
			lastLineOf([
				line(NOW - 5 * MINUTE),
				{ type: "custom", customType: "standing", data: {} },
				line(NOW),
				// Another extension's entry, newer, that happens to hold a time.
				{ type: "custom", customType: "done-chime", data: { at: NOW + 1 } },
				{ type: "message" },
			]),
		).toBe(NOW);
	});

	it("is none where none was kept, or the newest doesn't read as a time", () => {
		expect(lastLineOf([])).toBeUndefined();
		expect(lastLineOf([line(NOW), line("yesterday")])).toBe(NOW);
		expect(lastLineOf([line(Number.NaN)])).toBeUndefined();
	});
});

describe("whether the Landed line is behind a landing", () => {
	const landing = {
		at: new Date(NOW - 10 * MINUTE).toISOString(),
		ref: "agentic-harness.pi#2814",
		what: "Start a Review Round When It Is Asked",
		url: "https://github.com/Jitsusama/agentic-harness.pi/pull/2814",
	};

	it("is, when the line was last said before it landed, or never", () => {
		expect(landedBehind(STRIP, landing)).toBe(landing);
		expect(landedBehind({}, landing)).toBe(landing);
	});

	it("is not, once the line was said after it landed", () => {
		expect(
			landedBehind({ landed: { text: "no-wait rounds", at: NOW } }, landing),
		).toBeUndefined();
	});

	it("is not, with nothing landed, or a landing whose time doesn't read", () => {
		expect(landedBehind(STRIP, undefined)).toBeUndefined();
		expect(landedBehind(STRIP, { ...landing, at: "lately" })).toBeUndefined();
		expect(landedBehind({}, { ...landing, at: "lately" })).toBeUndefined();
	});

	it("is said with what landed, when, and what the line still reads", () => {
		expect(staleNote(STRIP, landing, NOW)).toBe(
			'agentic-harness.pi#2814 landed at 14:20 (Start a Review Round When It Is Asked), and the strip\'s Landed line was last said at 11:10 ("the fence fix"). Set it with standing, in a few plain words the person reads at a glance.',
		);
	});

	it("is said of a strip whose Landed line says nothing", () => {
		expect(staleNote({}, landing, NOW)).toContain(
			"and the strip's Landed line says nothing. Set it",
		);
	});
});
