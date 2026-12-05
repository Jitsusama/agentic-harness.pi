/**
 * A run judged once it settles against the strip: behind where it
 * ended by itself having worked enough or merged a change, and never
 * said its Now line; and the note such a run is sent back with.
 */

import { describe, expect, it } from "vitest";
import {
	ENDED_TURNS,
	ENDED_WORK_MS,
	endedAs,
	endedBehind,
	endedNote,
	mergedIn,
	type RunWork,
	runAt,
	sentBackIn,
	tendedIn,
	wentOn,
	workedTurn,
} from "../../../extensions/standing-widget/ended.ts";
import type { Standing } from "../../../extensions/standing-widget/standing.ts";

/** Half past two on a Friday afternoon, in the machine's own zone. */
const START = new Date(2026, 11, 4, 14, 30).getTime();
const MINUTE = 60_000;

/** A run begun at START whose `turns` turns each worked `each` ms, not yet ended. */
function working(turns: number, each = MINUTE): RunWork {
	let run = runAt(START);
	for (let turn = 1; turn <= turns; turn++) {
		run = workedTurn(run, START + turn * each);
	}
	return run;
}

/** Such a run, ended by itself. */
const worked = (turns: number, each = MINUTE): RunWork =>
	endedAs(working(turns, each), true);

/** A strip whose Now line was said `minutes` after START. */
const saidAt = (minutes: number): Standing => ({
	now: { text: "the fence fix", at: START + minutes * MINUTE },
});

describe("a run judged against the strip once it settles", () => {
	it("is behind once it worked five turns over five minutes and never said its Now line", () => {
		const turns = ENDED_WORK_MS / MINUTE;

		expect([
			endedBehind(worked(turns)),
			endedBehind(worked(turns - 1)),
			endedBehind(worked(ENDED_TURNS - 1, 2 * MINUTE)),
			endedBehind(worked(ENDED_TURNS, MINUTE - 1)),
		]).toEqual([true, false, false, false]);
	});

	it("is not behind where its Now line was said in it, or cleared", () => {
		expect([
			endedBehind(tendedIn(worked(8))),
			endedBehind(tendedIn(mergedIn(worked(1)))),
		]).toEqual([false, false]);
	});

	it("is behind after a merge however short", () => {
		expect([endedBehind(mergedIn(worked(1))), endedBehind(worked(1))]).toEqual([
			true,
			false,
		]);
	});

	it("is never behind where it read a send-back's note, so a strip left alone costs one turn", () => {
		expect([
			endedBehind(sentBackIn(worked(9))),
			endedBehind(sentBackIn(mergedIn(worked(1)))),
		]).toEqual([false, false]);
	});

	it("is not behind where the person stopped it or it failed, or while it has not ended", () => {
		expect([
			endedBehind(endedAs(working(9), false)),
			endedBehind(working(9)),
			endedBehind(mergedIn(endedAs(working(1), false))),
		]).toEqual([false, false, false]);
	});

	// A line said again as it was after a telling: the session is long on
	// one task, and is asked less and less.
	it("takes twice the work for each time the line was kept as it was, up to eight times", () => {
		expect([
			endedBehind(worked(9), 1),
			endedBehind(worked(10), 1),
			endedBehind(worked(39), 3),
			endedBehind(worked(40), 3),
			endedBehind(worked(40), 9),
		]).toEqual([false, true, false, true, true]);
	});

	// Ten turns, nine quick and one that sat an hour: an hour's wait is
	// five minutes of work, so it is short of the ten a kept line takes.
	it("counts a turn's work as no longer than five minutes", () => {
		let run = runAt(START);
		for (let turn = 1; turn <= 9; turn++) {
			run = workedTurn(run, START + turn * 1000);
		}
		run = endedAs(workedTurn(run, START + 60 * MINUTE), true);

		expect(run.work.workedMs).toBe(5 * MINUTE + 9000);
		expect(endedBehind(run, 1), "an hour's wait is no ten minutes").toBe(false);
		expect(endedBehind(run), "and is five").toBe(true);
	});

	it("counts no work for the wait between its ends, where it ended and went on", () => {
		const went = wentOn(worked(4), START + 34 * MINUTE);
		const ended = endedAs(workedTurn(went, START + 35 * MINUTE), true);

		expect(ended.work).toMatchObject({ turns: 5, workedMs: 5 * MINUTE });
		expect(endedBehind(ended), "five turns over five minutes").toBe(true);
	});
});

describe("the note a run is sent back with", () => {
	it("says what the run did, when the Now line was said and its words, and what to do", () => {
		const note = endedNote(worked(7), saidAt(-16), START + 8 * MINUTE);

		expect(note).toBe(
			`The run before this did 7 turns of work over 7 minutes, and the strip's Now line is as it was said at 14:14, before that run ("the fence fix"). The person reads the strip in place of asking where things are. Call standing now with the lines that changed: what you are doing, what last landed, what you wait on. If a line still says what is so, say it again so its time is new. This asks nothing more: if this run has other work, carry on with it; if it has none, end it as that run ended, with where things stand in a few lines and the same last line.`,
		);
	});

	it("says a merge, a run of under a minute, and that there is no Now line where there is none", () => {
		const note = endedNote(mergedIn(worked(1, 20_000)), {}, START + MINUTE);

		expect(note).toContain(
			"The run before this did 1 turn of work over under a minute, and merged a change, and the strip has no Now line.",
		);
	});

	it("quotes a long Now line cut, its quotes as single ones and a job's tag bare", () => {
		const long = `say "[j12] ${"word ".repeat(40)}"`;
		const note = endedNote(
			worked(5),
			{ now: { text: long, at: START - MINUTE } },
			START + 6 * MINUTE,
		);
		const quoted = /\("(.*)"\)\. The person/.exec(note)?.[1] ?? "";

		expect(quoted).toMatch(/^say 'j12 word word/);
		expect(quoted).not.toContain('"');
		expect(quoted.length).toBeLessThanOrEqual(123);
	});
});
