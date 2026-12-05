/**
 * Work that has passed the Now line: how much it takes, what a branch
 * shows of it once a session starts again, and what the session and
 * the strip are told.
 */

import { describe, expect, it } from "vitest";
import {
	hasPassed,
	PASSED_MESSAGE,
	PASSED_MS,
	PASSED_TURNS,
	passedIn,
	passedNote,
	passedSaid,
} from "../../../extensions/standing-widget/passed.ts";

/** Half past two on a Friday afternoon, in the machine's own zone. */
const START = new Date(2026, 11, 4, 14, 30).getTime();
const MINUTE = 60_000;

/** An answer of the model's, as a branch keeps it, `minutes` after START. */
const answer = (minutes: number) => ({
	type: "message",
	timestamp: new Date(START + minutes * MINUTE).toISOString(),
	message: {
		role: "assistant",
		content: [],
		timestamp: START + minutes * MINUTE,
	},
});

/** The note, as a branch keeps it, `minutes` after START. */
const told = (minutes: number) => ({
	type: "custom_message",
	customType: PASSED_MESSAGE,
	timestamp: new Date(START + minutes * MINUTE).toISOString(),
});

describe("work that has passed the Now line", () => {
	it("takes both thirty turns and twenty minutes", () => {
		const since = START;
		const late = START + PASSED_MS;

		expect(
			hasPassed({ since, turns: PASSED_TURNS }, late),
			"thirty turns, twenty minutes on",
		).toBe(true);
		expect(
			hasPassed({ since, turns: PASSED_TURNS - 1 }, late),
			"a turn short",
		).toBe(false);
		expect(
			hasPassed({ since, turns: 500 }, late - 1),
			"a burst of quick turns",
		).toBe(false);
		expect(
			hasPassed({ turns: 500 }, late),
			"a session that has done no work yet",
		).toBe(false);
	});

	it("is counted from a branch's answers made since the line was said", () => {
		const entries = [answer(1), answer(2), answer(6), answer(7), told(8)];

		expect(
			passedIn(entries, { now: { text: "x", at: START + 5 * MINUTE } }),
		).toEqual({ passed: { since: START + 5 * MINUTE, turns: 2 }, told: true });
		expect(
			passedIn(entries, { now: { text: "x", at: START + 9 * MINUTE } }),
			"a line said after the note has not been told of",
		).toEqual({ passed: { since: START + 9 * MINUTE, turns: 0 }, told: false });
	});

	it("is counted from the first answer where no Now line was ever said", () => {
		expect(passedIn([answer(1), answer(2), answer(3)], {})).toEqual({
			passed: { since: START + MINUTE, turns: 2 },
			told: false,
		});
		expect(passedIn([], {}), "a session with nothing in it").toEqual({
			passed: { turns: 0 },
			told: false,
		});
		expect(
			passedIn([null, "words", { type: "message" }], {}),
			"entries that read as nothing",
		).toEqual({ passed: { turns: 0 }, told: false });
	});

	it("tells the session when the line was said, its words, and how to bring it up to date", () => {
		const note = passedNote(
			{ now: { text: 'the "fence" fix', at: START } },
			{ since: START, turns: 31 },
			START + 45 * MINUTE,
		);

		expect(note).toBe(
			"The strip's Now line was said at 14:30 (\"the 'fence' fix\"), and 31 turns of your work have ended since, which the strip now says beside it. If the line still says what you are doing, say it again with standing so its time moves; if not, say what you do now, and Landed or Waiting on where those changed.",
		);
	});

	it("tells a session with no Now line to say one", () => {
		expect(
			passedNote({}, { since: START, turns: 40 }, START + 45 * MINUTE),
		).toContain(
			"40 turns of your work have ended since 14:30 with no Now line",
		);
	});

	it("says on the strip how many turns have gone by", () => {
		expect(passedSaid({ since: START, turns: 31 })).toBe(
			"31 turns of work since",
		);
	});
});
