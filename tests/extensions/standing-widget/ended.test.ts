/**
 * A run judged at its end against the strip: behind where it worked
 * enough or merged a change with the Now line said before it began, or
 * with none; and the note such a run is sent back with.
 */

import { describe, expect, it } from "vitest";
import {
	ENDED_TURNS,
	ENDED_WORK_MS,
	endedBehind,
	endedNote,
	mergedIn,
	type RunWork,
	runAt,
	workedTurn,
} from "../../../extensions/standing-widget/ended.ts";
import type { Standing } from "../../../extensions/standing-widget/standing.ts";

/** Half past two on a Friday afternoon, in the machine's own zone. */
const START = new Date(2026, 11, 4, 14, 30).getTime();
const MINUTE = 60_000;

/** A run begun at START whose `turns` turns each worked `each` ms. */
function worked(turns: number, each = MINUTE, from = runAt(START)): RunWork {
	let run = from;
	for (let turn = 1; turn <= turns; turn++) {
		run = workedTurn(run, START + turn * each);
	}
	return run;
}

/** A strip whose Now line was said `minutes` after START. */
const saidAt = (minutes: number): Standing => ({
	now: { text: "the fence fix", at: START + minutes * MINUTE },
});

describe("a run judged at its end against the strip", () => {
	it("is behind once it worked five turns over five minutes on a Now line said before it began", () => {
		const turns = ENDED_WORK_MS / MINUTE;

		expect([
			endedBehind(worked(turns), saidAt(-1)),
			endedBehind(worked(turns - 1), saidAt(-1)),
			endedBehind(worked(ENDED_TURNS - 1, 2 * MINUTE), saidAt(-1)),
			endedBehind(worked(ENDED_TURNS, MINUTE - 1), saidAt(-1)),
		]).toEqual([true, false, false, false]);
	});

	// 16V6F4's reading of 5 December: one window wrote no strip all day.
	it("is behind with no Now line at all, as much as with an old one", () => {
		expect([
			endedBehind(worked(5), {}),
			endedBehind(worked(5), { landed: { text: "a fix", at: START } }),
			endedBehind(worked(4), {}),
		]).toEqual([true, true, false]);
	});

	it("is not behind where the Now line was said in it, at its start or after", () => {
		expect([
			endedBehind(worked(8), saidAt(0)),
			endedBehind(worked(8), saidAt(3)),
			endedBehind(worked(8), saidAt(-0.001)),
		]).toEqual([false, false, true]);
	});

	it("is behind after a merge however short, unless its Now line was said since", () => {
		expect([
			endedBehind(mergedIn(worked(1)), saidAt(-30)),
			endedBehind(mergedIn(worked(1)), saidAt(0.5)),
			endedBehind(worked(1), saidAt(-30)),
		]).toEqual([true, false, false]);
	});

	it("is never behind where a send-back started it, so a strip left alone costs one turn", () => {
		expect([
			endedBehind(worked(9, MINUTE, runAt(START, true)), saidAt(-30)),
			endedBehind(mergedIn(worked(1, MINUTE, runAt(START, true))), {}),
		]).toEqual([false, false]);
	});

	it("counts a turn's work as no longer than five minutes, so one long wait is no five turns", () => {
		const waited = worked(1, 60 * MINUTE);

		expect(waited.work.workedMs).toBe(5 * MINUTE);
		expect(endedBehind(waited, saidAt(-1)), "one turn is no five").toBe(false);
	});
});

describe("the note a run is sent back with", () => {
	it("says what the run did, when the Now line was said and its words, and what to do", () => {
		const note = endedNote(worked(7), saidAt(-16), START + 8 * MINUTE);

		expect(note).toBe(
			`The run that just ended did 7 turns of work over 7 minutes, and the strip's Now line is as it was said at 14:14, before the run began ("the fence fix"). The person reads the strip in place of asking where things are. Call standing now with the lines that changed: what you are doing, what last landed, what you wait on. If a line still says what is so, say it again so its time is new. Then end the run with the same last line it ended on.`,
		);
	});

	it("says a merge, and says there is no Now line where there is none", () => {
		const note = endedNote(mergedIn(worked(1)), {}, START + 2 * MINUTE);

		expect(note).toContain(
			"The run that just ended did 1 turn of work over 1 minute, and merged a change, and the strip has no Now line.",
		);
	});

	it("quotes a long Now line cut, and its quotes as single ones", () => {
		const long = `say "${"word ".repeat(40)}"`;
		const note = endedNote(
			worked(5),
			{ now: { text: long, at: START - MINUTE } },
			START + 6 * MINUTE,
		);
		const quoted = /\("(.*)"\)\. The person/.exec(note)?.[1] ?? "";

		expect(quoted).toMatch(/^say 'word word/);
		expect(quoted).not.toContain('"');
		expect(quoted.length).toBeLessThanOrEqual(123);
	});
});
