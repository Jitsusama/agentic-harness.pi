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
 * strip. A run that did enough work, or merged a change, and never
 * said its Now line is sent back once to set it, through the door away
 * mode sends a run back by: a job whose result starts the next turn.
 * It is judged once it settles, as away mode judges one, since a run
 * can end more than once before it does (a retry, a queued follow-up),
 * and what it did is gathered until then.
 *
 * The run that reads the note is never sent back itself, so a session
 * that leaves its strip as it was costs one turn a run and no more;
 * and a Now line said again in the same words after a send-back makes
 * the next one take twice the work, as the note of work past the line
 * does (passed.ts), so a session long on one task is asked less and
 * less. Nor is a run the person stopped or one that failed sent back,
 * which ended on their word or on a fault, not on its work.
 */

import { cutWhole } from "../../lib/mesh/one-line.ts";
import { count } from "../../lib/ui/count.ts";
import {
	countedFrom,
	MOST_DOUBLINGS,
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
	/** Its turns and how long they worked, counted as passed.ts counts. */
	readonly work: Passed;
	/** Whether a change merged in it. */
	readonly merged: boolean;
	/** Whether its Now line was said in it, or cleared. */
	readonly tended: boolean;
	/** Whether it is the run that read a send-back's note. */
	readonly sentBack: boolean;
	/** Whether it last ended by itself, not stopped and not failed. */
	readonly completed: boolean;
}

/** A run beginning at `now`. */
export function runAt(now: number): RunWork {
	return {
		work: countedFrom(now),
		merged: false,
		tended: false,
		sentBack: false,
		completed: false,
	};
}

/**
 * `run` going on at `now` after it ended once: the wait between is no
 * work of its own.
 */
export function wentOn(run: RunWork, now: number): RunWork {
	return { ...run, work: { ...run.work, at: now } };
}

/** A turn of `run` ended at `now`. */
export function workedTurn(run: RunWork, now: number): RunWork {
	return { ...run, work: passedTurnEnded(run.work, now) };
}

/** `run` ended, `completed` where neither the person nor a fault ended it. */
export function endedAs(run: RunWork, completed: boolean): RunWork {
	return { ...run, completed };
}

/** A change merged in `run`. */
export function mergedIn(run: RunWork): RunWork {
	return { ...run, merged: true };
}

/** The Now line was said in `run`, or cleared. */
export function tendedIn(run: RunWork): RunWork {
	return { ...run, tended: true };
}

/** `run` read a send-back's note. */
export function sentBackIn(run: RunWork): RunWork {
	return { ...run, sentBack: true };
}

/**
 * Whether `run` settled behind its strip: it ended by itself, read no
 * send-back's note, never said its Now line, and worked enough or
 * merged a change. Enough doubles with each time the line was `kept`
 * as it was after a telling, as the note of work past it does.
 */
export function endedBehind(run: RunWork, kept = 0): boolean {
	if (!run.completed || run.sentBack || run.tended) return false;
	const times = 2 ** Math.min(kept, MOST_DOUBLINGS);
	const worked =
		run.work.turns >= ENDED_TURNS * times &&
		run.work.workedMs >= ENDED_WORK_MS * times;
	return worked || run.merged;
}

/** How long `run` worked, in words. */
function workedFor(run: RunWork): string {
	const minutes = Math.round(run.work.workedMs / 60_000);
	return minutes === 0 ? "under a minute" : count(minutes, "minute");
}

/**
 * `text` as the note quotes it: cut, its double quotes single, and a
 * job's tag (`[j3]`) bare, since the outbox reads one as its own.
 */
function quoted(text: string): string {
	return cutWhole(
		text.replaceAll('"', "'").replace(/\[(j\d+)\]/gi, "$1"),
		MOST_QUOTED,
	);
}

/**
 * What a run that settled behind its strip is sent back with. It is
 * read at the start of a run of its own, or inside one something else
 * started, so it asks for the strip and leaves the rest of that run be.
 */
export function endedNote(
	run: RunWork,
	standing: Standing,
	now: number,
): string {
	const did = `${count(run.work.turns, "turn")} of work over ${workedFor(run)}${run.merged ? ", and merged a change" : ""}`;
	const line = standing.now;
	const stands =
		line === undefined
			? `The run before this did ${did}, and the strip has no Now line.`
			: `The run before this did ${did}, and the strip's Now line is as it was said at ${timeOf(new Date(line.at), new Date(now))}, before that run ("${quoted(line.text)}").`;
	return `${stands} The person reads the strip in place of asking where things are. Call standing now with the lines that changed: what you are doing, what last landed, what you wait on. If a line still says what is so, say it again so its time is new. This asks nothing more: if this run has other work, carry on with it; if it has none, end it as that run ended, with where things stand in a few lines and the same last line.`;
}
