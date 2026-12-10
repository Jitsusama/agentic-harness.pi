/**
 * What one sweep says of itself in a runner's journal, in one line.
 */
import { describe, expect, it } from "vitest";
import type { SweepOutcome } from "../../../../lib/core/work/sweep.ts";
import { sweepLine } from "../../../../lib/core/work/sweep-line.ts";

/** A sweep that took `taken` trees and kept `kept`, and whatever else. */
function outcome(
	taken: number,
	kept: number,
	more: Partial<SweepOutcome> = {},
): SweepOutcome {
	return {
		taken: Array.from({ length: taken }, (_, at) => ({
			path: `/t/${at}`,
			why: "every session its record named had ended",
		})),
		refused: [],
		kept: Array.from({ length: kept }, (_, at) => ({
			path: `/k/${at}`,
			why: "it has changes",
		})),
		dropped: [],
		branches: [],
		...more,
	};
}

describe("sweepLine", () => {
	it("says how it ended, in how long, and what it took, kept, was refused and left", () => {
		const swept = outcome(2, 3, {
			refused: [
				{ path: "/r/a", why: "git wouldn't remove it" },
				{ path: "/r/b", why: "git wouldn't remove it" },
			],
			idleLeft: 4,
			idleWorktreesLeft: 5,
			idleProvidedLeft: 6,
		});

		expect(
			sweepLine(swept, {
				end: "ran",
				ms: 4_812_000,
				keptMostFor: ["it has changes", 2],
			}),
		).toBe(
			"ran in 4812 s: took 2 trees, kept 3 (2 because it has changes), was refused 2, left 15 idle unjudged",
		);
	});

	it("leaves out what there was none of", () => {
		expect(sweepLine(outcome(0, 0), { end: "ran", ms: 0 })).toBe(
			"ran in 0 s: took 0 trees, kept 0",
		);
		expect(sweepLine(outcome(1, 0), { end: "partly", ms: 0 })).toBe(
			"partly in 0 s: took 1 tree, kept 0",
		);
	});

	it("says its time to the nearest second", () => {
		expect(sweepLine(outcome(0, 0), { end: "ran", ms: 90_600 })).toBe(
			"ran in 91 s: took 0 trees, kept 0",
		);
		expect(sweepLine(outcome(0, 0), { end: "ran", ms: 90_400 })).toBe(
			"ran in 90 s: took 0 trees, kept 0",
		);
	});

	// A run from inside a seat keeps every tree an older harness filed,
	// so its line says how many, apart from those it couldn't read for.
	it("says how many it left held on no word of their holders", () => {
		expect(
			sweepLine(outcome(1, 0, { heldUntold: 408 }), { end: "ran", ms: 0 }),
		).toBe(
			"ran in 0 s: took 1 tree, kept 0, left 408 held whose holder only a sweep in the machine's first pid namespace can end",
		);
		expect(
			sweepLine(outcome(1, 0, { heldUntold: 2, heldUnseen: 3 }), {
				end: "ran",
				ms: 0,
			}),
		).toBe(
			"ran in 0 s: took 1 tree, kept 0, left 2 held whose holder only a sweep in the machine's first pid namespace can end, left 3 held whose holder it couldn't tell ended",
		);
	});

	// The runs of 5 December were stopped at 80 minutes: a line that left
	// this out would read as a run that finished.
	it("says that its moment stopped it, and what that left for the next run", () => {
		expect(
			sweepLine(
				outcome(85, 0, { endedLeft: 4, othersLeft: 2, idlePast: true }),
				{ end: "ran", ms: 4_800_000 },
			),
		).toBe(
			"ran in 4800 s: took 85 trees, kept 0, stopped judging at its moment, leaving 4 ended trees, 2 folders of other providers' trees, its idle phase",
		);
		expect(
			sweepLine(outcome(1, 0, { idlePast: true }), { end: "ran", ms: 0 }),
		).toBe(
			"ran in 0 s: took 1 tree, kept 0, stopped judging at its moment, leaving its idle phase",
		);
		expect(
			sweepLine(outcome(1, 0, { endedLeft: 1 }), { end: "ran", ms: 0 }),
		).toBe(
			"ran in 0 s: took 1 tree, kept 0, stopped judging at its moment, leaving 1 ended tree",
		);
		expect(
			sweepLine(outcome(1, 0, { othersLeft: 1 }), { end: "ran", ms: 0 }),
		).toBe(
			"ran in 0 s: took 1 tree, kept 0, stopped judging at its moment, leaving 1 folder of other providers' trees",
		);
	});

	// A run that stood down for a switch ended early on purpose: its
	// line says for what, so it isn't read as the clock's stop.
	it("says what it stood down for, and what that left for the next run", () => {
		expect(
			sweepLine(
				outcome(1, 0, {
					endedLeft: 2,
					idlePast: true,
					stoodDownFor: "an armed switch (the day's fixes)",
				}),
				{ end: "ran", ms: 0 },
			),
		).toBe(
			"ran in 0 s: took 1 tree, kept 0, stood down for an armed switch (the day's fixes), leaving 2 ended trees, its idle phase",
		);
		expect(
			sweepLine(outcome(0, 0, { stoodDownFor: "an armed take" }), {
				end: "ran",
				ms: 0,
			}),
			"with nothing left",
		).toBe("ran in 0 s: took 0 trees, kept 0, stood down for an armed take");
	});

	// The outside runner waits up to half an hour for the lock, and its
	// own time leaves the wait out.
	it("says how long it waited its turn, beside the turn's own time", () => {
		expect(
			sweepLine(outcome(1, 0, { waitedMs: 1_200_000 }), {
				end: "ran",
				ms: 60_000,
			}),
		).toBe("ran in 60 s after waiting 1200 s: took 1 tree, kept 0");
		expect(
			sweepLine(
				{
					...outcome(0, 0),
					skipped: "another sweep holds the lock",
					waitedMs: 1_800_000,
				},
				{ end: "skipped", ms: 0 },
			),
		).toBe("skipped in 0 s after waiting 1800 s: another sweep holds the lock");
	});

	it("says why a sweep stood down, and none of its counts", () => {
		expect(
			sweepLine(
				{ ...outcome(0, 0), skipped: "another sweep holds the lock" },
				{ end: "skipped", ms: 0 },
			),
		).toBe("skipped in 0 s: another sweep holds the lock");
	});

	// A reason is git's words or a provider's, and a journal's entry is
	// one line.
	it("keeps another's reason to one line, cut where it runs long", () => {
		const long = `fatal: not a git repository\n  (or any parent)\t${"x".repeat(300)}`;

		const kept = sweepLine(outcome(0, 1), {
			end: "ran",
			ms: 0,
			keptMostFor: [long, 1],
		});
		const skipped = sweepLine(
			{ ...outcome(0, 0), skipped: "the lock\nis held" },
			{ end: "skipped", ms: 0 },
		);

		expect(kept).toBe(
			`ran in 0 s: took 0 trees, kept 1 (1 because fatal: not a git repository (or any parent) ${"x".repeat(116)}...)`,
		);
		expect(skipped).toBe("skipped in 0 s: the lock is held");
	});
});
