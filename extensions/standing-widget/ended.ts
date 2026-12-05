/**
 * A run that ended behind its strip.
 *
 * By 5 December Joel had asked three windows "where are we at?" 28 to
 * 34 times each in a fortnight. Their logs for that day show the strip
 * above his input 3 to 81 minutes old at each ask, half an hour at the
 * median, one window with no strip all day, and each writing a fresh
 * one within 40 s of being asked: the strip was written for him only
 * once he had to ask (WCJQSG [c6cc0728]).
 *
 * The note of work past the Now line (passed.ts) is said inside a long
 * run, and most runs end short of it. So a run's end is held to the
 * strip. A run that did enough work, or merged a change, and ends with
 * a Now line said before it began, or with none, is sent back once to
 * set it, through the door away mode sends a run back by: a job whose
 * result starts the next turn. The run that starts is never sent back
 * itself, so a session that leaves its strip as it was costs one turn
 * a run and no more. Nor is a run the person stopped or one that
 * failed, which ended on their word or on a fault, not on its work.
 */

import { cutWhole } from "../../lib/mesh/one-line.ts";
import { count } from "../../lib/ui/count.ts";
import {
	countedFrom,
	type Passed,
	turnEnded as passedTurnEnded,
} from "./passed.ts";
import type { Standing } from "./standing.ts";
import { timeOf } from "./strip.ts";

/** How many turns a run works before its end is held to the strip. */
export const ENDED_TURNS = 5;

/** How long those turns must also have worked, between them. */
export const ENDED_WORK_MS = 5 * 60_000;

/** The note a run is sent back with where no job host is loaded. */
export const ENDED_MESSAGE = "standing-ended";

/** The job a run is sent back by, as the job host names it. */
export const ENDED_JOB = "standing";

/** What the job says it is doing, while its result waits to go out. */
export const ENDED_LABEL = "set the strip to where the work stands";

/** The longest the Now line is quoted in the note, cut past it. */
const MOST_QUOTED = 120;

/** A run's own work, as far as its end is judged by. */
export interface RunWork {
	/** When the run began. */
	readonly began: number;
	/** Its turns and how long they worked, counted as passed.ts counts. */
	readonly work: Passed;
	/** Whether a change merged in it. */
	readonly merged: boolean;
	/** Whether it is the run a send-back started. */
	readonly sentBack: boolean;
}

/** A run beginning at `now`, `sentBack` where a send-back started it. */
export function runAt(now: number, sentBack = false): RunWork {
	return { began: now, work: countedFrom(now), merged: false, sentBack };
}

/** A turn of `run` ended at `now`. */
export function workedTurn(run: RunWork, now: number): RunWork {
	return { ...run, work: passedTurnEnded(run.work, now) };
}

/** A change merged in `run`. */
export function mergedIn(run: RunWork): RunWork {
	return { ...run, merged: true };
}

/**
 * Whether `run` ended behind the strip `standing`: it worked enough or
 * merged a change, no send-back started it, and the Now line was said
 * before it began or not at all.
 */
export function endedBehind(run: RunWork, standing: Standing): boolean {
	if (run.sentBack) return false;
	const worked =
		run.work.turns >= ENDED_TURNS && run.work.workedMs >= ENDED_WORK_MS;
	if (!worked && !run.merged) return false;
	return standing.now === undefined || standing.now.at < run.began;
}

/** What a run that ended behind its strip is sent back with. */
export function endedNote(
	run: RunWork,
	standing: Standing,
	now: number,
): string {
	const minutes = Math.round(run.work.workedMs / 60_000);
	const did = `${count(run.work.turns, "turn")} of work over ${count(minutes, "minute")}${run.merged ? ", and merged a change" : ""}`;
	const line = standing.now;
	const stands =
		line === undefined
			? `The run that just ended did ${did}, and the strip has no Now line.`
			: `The run that just ended did ${did}, and the strip's Now line is as it was said at ${timeOf(new Date(line.at), new Date(now))}, before the run began ("${cutWhole(line.text.replaceAll('"', "'"), MOST_QUOTED)}").`;
	return `${stands} The person reads the strip in place of asking where things are. Call standing now with the lines that changed: what you are doing, what last landed, what you wait on. If a line still says what is so, say it again so its time is new. Then end the run with the same last line it ended on.`;
}
