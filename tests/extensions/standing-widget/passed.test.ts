/**
 * Work that has passed the Now line: how much it takes, how a turn's
 * work is counted, and what the session and the strip are told.
 */

import { describe, expect, it } from "vitest";
import {
	countedFrom,
	hasPassed,
	MOST_TURN_MS,
	PASSED_TURNS,
	PASSED_WORK_MS,
	type Passed,
	passedNote,
	passedSaid,
	runBegan,
	turnEnded,
} from "../../../extensions/standing-widget/passed.ts";

/** Half past two on a Friday afternoon, in the machine's own zone. */
const START = new Date(2026, 11, 4, 14, 30).getTime();
const MINUTE = 60_000;

/** `turns` turns ending one after another, each `ms` after the last. */
function worked(turns: number, ms: number, from = countedFrom(START)): Passed {
	let passed = from;
	for (let turn = 0; turn < turns; turn++) {
		passed = turnEnded(passed, passed.at + ms);
	}
	return passed;
}

describe("work that has passed the Now line", () => {
	it("takes thirty turns that worked twenty minutes between them, neither alone", () => {
		const each = PASSED_WORK_MS / PASSED_TURNS;

		expect(hasPassed(worked(PASSED_TURNS, each)), "both reached").toBe(true);
		expect(hasPassed(worked(PASSED_TURNS - 1, MINUTE)), "a turn short").toBe(
			false,
		);
		expect(
			hasPassed(worked(3 * PASSED_TURNS, 1_000)),
			"a burst of quick turns",
		).toBe(false);
	});

	it("counts no work in the wait before a run, however long the session sat", () => {
		const burst = worked(PASSED_TURNS, 1_000);

		const next = turnEnded(
			runBegan(burst, burst.at + 180 * MINUTE),
			burst.at + 181 * MINUTE,
		);

		expect(next.workedMs).toBe(PASSED_TURNS * 1_000 + MINUTE);
		expect(hasPassed(next), "a burst, three hours idle, then a turn").toBe(
			false,
		);
	});

	it("counts no more than five minutes for one turn, whatever the clock did", () => {
		const slept = turnEnded(countedFrom(START), START + 600 * MINUTE);

		expect(slept).toMatchObject({ turns: 1, workedMs: MOST_TURN_MS });
		expect(turnEnded(countedFrom(START), START - MINUTE).workedMs).toBe(0);
	});

	it("takes twice the work for each time the line was kept as it was, to eight times", () => {
		const each = PASSED_WORK_MS / PASSED_TURNS;
		const kept = (times: number) => countedFrom(START, times);

		expect(
			hasPassed(worked(2 * PASSED_TURNS - 1, each, kept(1))),
			"kept once, a turn short of sixty",
		).toBe(false);
		expect(hasPassed(worked(2 * PASSED_TURNS, each, kept(1))), "at sixty").toBe(
			true,
		);
		expect(
			hasPassed(worked(8 * PASSED_TURNS, each, kept(20))),
			"never past eight times",
		).toBe(true);
	});

	it("says on the strip how many turns ago the line was said", () => {
		expect(passedSaid(worked(31, MINUTE))).toBe("31 turns ago");
	});

	it("tells the session when the line was said, its words, and what to do", () => {
		const note = passedNote(
			{ text: 'the "fence" fix', at: START },
			worked(30, MINUTE),
			START + 45 * MINUTE,
		);

		expect(note).toContain(
			"The strip's Now line was said at 14:30 (\"the 'fence' fix\"), and 30 turns of your work have ended since.",
		);
		expect(note).toContain("say it again with standing so its time moves");
		expect(note).toContain("Nothing to do if you have said it since");
	});

	it("cuts a long line it quotes, and says the weekday of one from another day", () => {
		const note = passedNote(
			{ text: "word ".repeat(60).trim(), at: START },
			worked(30, MINUTE),
			START + 24 * 60 * MINUTE,
		);

		expect(note).toContain("was said at Fri 14:30");
		expect(
			note.indexOf('")') - note.indexOf('("'),
			"the quote's length",
		).toBeLessThan(130);
		expect(note, "the line is not said whole").not.toContain(
			"word ".repeat(40),
		);
	});
});
