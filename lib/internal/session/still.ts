/**
 * The still moment a compaction makes at its own end, offered on the
 * bus before the run it cut is resumed.
 *
 * What replaces a session's runtime (a rollover into a fresh log, a
 * reload onto new code) waits for a moment when nothing would be lost
 * by it, which has been the end of a run. A session that works with
 * nobody at it never ends a run by itself: on 7 December one had ended
 * none in 29 hours and compacted 32 times in a day, each compaction
 * resumed inside a second, so it neither rolled nor reloaded. pi stops
 * the run before it compacts, so a compaction's end is that moment,
 * and the only one such a session has.
 *
 * The compaction workflow says {@link STILL_MOMENT} once its compaction
 * has landed, when it owes the run a resume and no message waits to go.
 * A listener that will replace the runtime now writes what it is into
 * `taken` before `emit` returns, and the workflow then sends no resume
 * and settles nothing: the log still says the run is owed, and
 * whichever runtime comes next reads that and resumes it. One that
 * took the moment and then replaced nothing says
 * {@link STILL_RETURNED}, and the workflow resumes the run after all,
 * as it does when {@link STILL_HELD_MS} passes with neither. Either
 * way it reads the log first, and sends nothing a run has answered.
 *
 * A listener hears both words for as long as its runtime lives and
 * no longer: pi's bus outlives a reload, so each takes itself off at
 * its runtime's shutdown.
 *
 * Both payloads are data, and the moment's answer is a field written
 * in place, as a park's asks are answered; neither carries a callback.
 */

import { isRecord } from "../record.ts";

/** Said at a compaction's end, before the run it cut is resumed. */
export const STILL_MOMENT = "session:still-moment:v1";

/** What {@link STILL_MOMENT} carries. */
export interface StillMoment {
	readonly session: string;
	/**
	 * What took the moment, in a few words, written by the first
	 * listener that will replace the session's runtime now. One taken
	 * is left alone by every other listener.
	 */
	taken?: string;
}

/** Whether a payload is a {@link StillMoment}. */
export function isStillMoment(data: unknown): data is StillMoment {
	if (!isRecord(data)) return false;
	if (typeof data.session !== "string" || data.session === "") return false;
	return data.taken === undefined || typeof data.taken === "string";
}

/**
 * Said by what took a session's still moment and then left its runtime
 * as it was: the run the compaction cut is resumed in this one.
 */
export const STILL_RETURNED = "session:still-returned:v1";

/** What {@link STILL_RETURNED} carries. */
export interface StillReturned {
	readonly session: string;
}

/**
 * How long a taken moment is waited on, in milliseconds. What took it
 * replaces the runtime or gives the moment back well inside this; past
 * it the run is resumed where it was, since nothing else would.
 */
export const STILL_HELD_MS = 120_000;

/** Whether a payload is a {@link StillReturned}. */
export function isStillReturned(data: unknown): data is StillReturned {
	return (
		isRecord(data) && typeof data.session === "string" && data.session !== ""
	);
}
