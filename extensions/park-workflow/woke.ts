/**
 * What a session says as it starts again after a park: that it was
 * parked, how, and how long it rested. Its log and its window had
 * nothing of it: on 7 December a seat its room's node had woken was
 * asked what woke it, and answered that nothing it was shown named a
 * park or a wake. The model reads the line too, so it knows time has
 * passed since its last turn.
 */

import type { Wake } from "../../lib/internal/session/park.ts";
import { count } from "../../lib/ui/count.ts";

/** The kind a wake's message is kept under in the session's log. */
export const PARK_WOKE = "park-woke";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** A length of time in the largest unit that says it, rounded. */
function lasting(ms: number): string {
	if (ms < MINUTE_MS) return "under a minute";
	if (ms < 90 * MINUTE_MS) return count(Math.round(ms / MINUTE_MS), "minute");
	if (ms < 2 * DAY_MS) return count(Math.round(ms / HOUR_MS), "hour");
	return count(Math.round(ms / DAY_MS), "day");
}

/** How it came to park: asked to, or after sitting idle its limit. */
function how(afterMs: number | undefined): string {
	if (afterMs === undefined) return "after sitting idle";
	return afterMs === 0
		? "as it was asked to"
		: `after ${lasting(afterMs)} idle`;
}

/** The message a session woken from `wake` says. */
export function wokeMessage(wake: Wake) {
	return {
		customType: PARK_WOKE,
		content: `This session was parked ${how(wake.afterMs)} and rested ${lasting(wake.restedMs)} before it was started again just now. Anything sent to it meanwhile follows.`,
		display: true,
		details: {
			parkedAt: wake.parkedAt,
			wokeAt: wake.wokeAt,
			restedMs: wake.restedMs,
		},
	};
}
