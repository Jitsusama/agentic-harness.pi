/**
 * Whether the window showing a session has its person's focus, as its
 * presence holds it.
 *
 * A machine's node reads it to tell a session its person has on screen
 * from one they left: it puts to sleep and carries only what they are
 * not looking at. A session says it only where it is known, from its
 * terminal's focus reports or from what a park learned of its window,
 * and one that says nothing is one whose window can't be told.
 */

import { isRecord } from "../internal/record.ts";
import { zonedTimeOf } from "./zoned-time.ts";

/** Whether a session's window has focus, and since when. */
export interface ScreenFocus {
	/** Whether the window showing it has its person's focus. */
	readonly focused: boolean;
	/** When focus last changed, as an ISO time in UTC. */
	readonly since: string;
}

/** The furthest time from 1970, either way, that is a date at all. */
const TIME_MOST_MS = 8.64e15;

/** What a presence says of a window `focused` or not since `at`, or nothing when that is no time. */
export function screenToSay(
	focused: boolean,
	at: number,
): ScreenFocus | undefined {
	if (!(Math.abs(at) <= TIME_MOST_MS)) return undefined;
	const since = zonedTimeOf(new Date(at).toISOString());
	return since === undefined ? undefined : { focused, since };
}

/** What a presence read from disk says of its window, held to its shape. */
export function screenSaid(value: unknown): { screen?: ScreenFocus } {
	if (!isRecord(value) || typeof value.focused !== "boolean") return {};
	const since = zonedTimeOf(value.since);
	return since === undefined
		? {}
		: { screen: { focused: value.focused, since } };
}
