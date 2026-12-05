/**
 * When its person last wrote to a session, which holds its park.
 *
 * On 4 December Joel typed to a background conversation at 23:53 and
 * found it parked by 23:58, three times in half an hour: a line he
 * wrote counted as any message does, and no window viewed it once he
 * looked away, so it parked five minutes idle and its next wake began
 * a process afresh. He asked "why do you keep getting put to sleep?".
 *
 * So a line the person wrote, typed in its window or sent from the
 * launcher, keeps the session from parking for an hour, by the same
 * reasoning that keeps one a window views: they may come back to it,
 * and would wait out its wake. It is kept in the session's log, so a
 * reload or a wake starts its watch knowing it.
 */

import { isRecord } from "../../lib/internal/record.ts";

/** How long a line its person wrote to a session keeps it from parking. */
export const PERSON_HOLDS_MS = 60 * 60 * 1000;

/** The log entry that says its person wrote to the session, and when. */
export const PERSON_SPOKE = "park-person-spoke";

/** What a {@link PERSON_SPOKE} entry holds: when, as an ISO time. */
export function spokeEntry(at: number): { readonly at: string } {
	return { at: new Date(at).toISOString() };
}

/**
 * When the session's log last says its person wrote to it, never after
 * `now`; nothing when it says none within the hour a line holds for,
 * which is as far back as the log is read.
 */
export function spokeAtIn(
	entries: readonly unknown[],
	now: number,
): number | undefined {
	for (let at = entries.length - 1; at >= 0; at -= 1) {
		const entry = entries[at];
		if (!isRecord(entry)) continue;
		const written =
			typeof entry.timestamp === "string"
				? Date.parse(entry.timestamp)
				: Number.NaN;
		if (now - written >= PERSON_HOLDS_MS) return undefined;
		if (entry.type !== "custom" || entry.customType !== PERSON_SPOKE) continue;
		if (!isRecord(entry.data) || typeof entry.data.at !== "string") continue;
		const spoke = Date.parse(entry.data.at);
		if (!Number.isNaN(spoke)) return Math.min(spoke, now);
	}
	return undefined;
}

/**
 * How long a session idle since `last` waits before it parks, given the
 * limit its rule sets and when its person last wrote to it: the rule's
 * own limit, or as long as takes it an hour past their line, whichever
 * is longer.
 */
export function heldForPerson(
	afterMs: number,
	last: number,
	spokeAt: number | undefined,
): number {
	if (spokeAt === undefined) return afterMs;
	return Math.max(afterMs, PERSON_HOLDS_MS - (last - spokeAt));
}
