/**
 * Work that has passed the strip's Now line.
 *
 * The strip is only as true as its last call. By 4 December Joel had
 * asked a session "where are we at?" 28 times in a fortnight. A line
 * can't know it is behind, but the harness can count the turns of the
 * session's own work that end after the line is said. Past
 * {@link PASSED_TURNS} of them that worked {@link PASSED_WORK_MS}
 * between them, the session is told once, in the run under way, and
 * the strip itself says how many turns ago the line was said, so a
 * person reading it knows how far to trust it.
 *
 * Both measures, since neither alone says the line is behind: a burst
 * of quick turns on one task leaves it true, and so does time in which
 * the session did nothing. The time is the work's own, each turn
 * counted from the later of the turn before it and the start of its
 * run, so a wait between runs adds none. Whether what the session does
 * has changed is its own to say. Saying the same words again after it
 * was told doubles what the next telling takes, so a session long on
 * one task is asked less and less.
 *
 * The count lives with the running session and starts again when the
 * session does, or moves in its tree: a log that rolled over keeps too
 * few of its answers to count from, and a count read from one told a
 * session twice (council 000030).
 */

import { cutWhole } from "../../lib/mesh/one-line.ts";
import { count } from "../../lib/ui/count.ts";
import type { StandingLine } from "./standing.ts";
import { timeOf } from "./strip.ts";

/** How many turns of work end before the Now line may be behind them. */
export const PASSED_TURNS = 30;

/** How long those turns must also have worked, between them. */
export const PASSED_WORK_MS = 20 * 60_000;

/**
 * The most one turn adds to the work counted: a machine that slept, or
 * a host that held the session, did none.
 */
export const MOST_TURN_MS = 5 * 60_000;

/** The most doublings a line kept as it was adds to what a telling takes. */
export const MOST_DOUBLINGS = 3;

/** The longest the Now line is quoted in the note, cut past it. */
const MOST_QUOTED = 120;

/** The note that work has passed the Now line. */
export const PASSED_MESSAGE = "standing-passed";

/** The session's own work since its Now line was said. */
export interface Passed {
	/** How many turns have ended since. */
	readonly turns: number;
	/** How long those turns worked, each no longer than {@link MOST_TURN_MS}. */
	readonly workedMs: number;
	/** When the count began, the last turn ended or the run under way began. */
	readonly at: number;
	/**
	 * How many times running the session was told and said the line
	 * again in the same words.
	 */
	readonly kept: number;
}

/** No work yet, counted from `at`, for a line kept as it was `kept` times. */
export function countedFrom(at: number, kept = 0): Passed {
	return { turns: 0, workedMs: 0, at, kept };
}

/** A run began at `now`: the wait before it was no work. */
export function runBegan(passed: Passed, now: number): Passed {
	return { ...passed, at: now };
}

/** A turn ended at `now`. */
export function turnEnded(passed: Passed, now: number): Passed {
	const took = Math.min(Math.max(0, now - passed.at), MOST_TURN_MS);
	return {
		...passed,
		turns: passed.turns + 1,
		workedMs: passed.workedMs + took,
		at: now,
	};
}

/** Whether enough work, over long enough, has passed the Now line. */
export function hasPassed(passed: Passed): boolean {
	const times = 2 ** Math.min(passed.kept, MOST_DOUBLINGS);
	return (
		passed.turns >= PASSED_TURNS * times &&
		passed.workedMs >= PASSED_WORK_MS * times
	);
}

/** What the strip says of work that has passed the Now line. */
export function passedSaid(passed: Passed): string {
	return `${count(passed.turns, "turn")} ago`;
}

/** What the session is told once work has passed its Now `line`. */
export function passedNote(
	line: StandingLine,
	passed: Passed,
	now: number,
): string {
	const said = timeOf(new Date(line.at), new Date(now));
	const words = cutWhole(line.text.replaceAll('"', "'"), MOST_QUOTED);
	return `The strip's Now line was said at ${said} ("${words}"), and ${count(passed.turns, "turn")} of your work have ended since. If it still says what you are doing, say it again with standing so its time moves; if not, say what you do now, and Landed or Waiting on where those changed. Nothing to do if you have said it since this was written.`;
}
