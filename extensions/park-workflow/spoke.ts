/**
 * When its person last wrote to a session, which keeps a background
 * conversation from parking at five minutes.
 *
 * On 4 December Joel typed to a background conversation at 23:53 and
 * found it parked by 23:58, three times in half an hour: a line he
 * wrote counted as any message does, and no window viewed it once he
 * looked away, so it parked five minutes idle and its next wake began
 * a process afresh. He asked "why do you keep getting put to sleep?".
 *
 * So for an hour after a line the person wrote, typed to it or sent
 * from the launcher, a background conversation waits as one a window
 * views does, its usual half hour idle, by the same reasoning: they
 * may come back to it, and would wait out its wake. No session waits
 * longer than the usual limit for it, so a plain pi and an attended
 * host are as they were, and keep nothing of it. The time is kept in
 * the conversation's log, so a reload starts its watch knowing it. A park ends it, since a park the
 * person asked for, an ask to ease or the idle rule itself has then
 * judged it, and the log says that too, so no later reload, drain or
 * roll brings it back. Only a park its host's drain or roll made, which
 * judged nothing, leaves it standing, as does a process that ended
 * with no park at all.
 */

import { isRecord } from "../../lib/internal/record.ts";

/** How long after its person's line a background conversation waits as a viewed one does. */
export const PERSON_HOLDS_MS = 60 * 60 * 1000;

/**
 * How far a line must be past the last one logged to be logged itself:
 * a person typing for an hour leaves a dozen entries, not one a line,
 * since a roll carries every one into the fresh log. A watch started
 * from the log may so read their last line up to this much early.
 */
export const SPOKE_LOGGED_EVERY_MS = 5 * 60 * 1000;

/** The log entry that says its person wrote to the session, and when. */
export const PERSON_SPOKE = "park-person-spoke";

/** What a {@link PERSON_SPOKE} entry holds for a line: when, as an ISO time. */
export function spokeEntry(at: number): { readonly at: string } {
	return { at: new Date(at).toISOString() };
}

/**
 * What a {@link PERSON_SPOKE} entry holds once a park has judged the
 * lines before it, at `at`: they keep the session awake no longer.
 */
export function judgedEntry(at: number): { readonly ended: string } {
	return { ended: new Date(at).toISOString() };
}

/**
 * When the session's log last says its person wrote to it: the latest
 * time among its entries of the last hour that no park has judged
 * since, none later than when its entry was logged or than `now`;
 * nothing when it says none. An entry whose own time can't be read
 * says nothing, since nothing bounds how old it is.
 */
export function spokeAtIn(
	entries: readonly unknown[],
	now: number,
): number | undefined {
	let latest: number | undefined;
	for (let at = entries.length - 1; at >= 0; at -= 1) {
		const entry = entries[at];
		if (!isRecord(entry)) continue;
		const logged =
			typeof entry.timestamp === "string"
				? Date.parse(entry.timestamp)
				: Number.NaN;
		if (Number.isNaN(logged)) continue;
		if (now - logged >= PERSON_HOLDS_MS) break;
		if (entry.type !== "custom" || entry.customType !== PERSON_SPOKE) continue;
		if (!isRecord(entry.data)) continue;
		// A park judged every line before this entry.
		if (typeof entry.data.ended === "string") break;
		if (typeof entry.data.at !== "string") continue;
		const spoke = Date.parse(entry.data.at);
		if (Number.isNaN(spoke)) continue;
		const said = Math.min(spoke, logged, now);
		latest = Math.max(latest ?? said, said);
	}
	return latest;
}

/** Whether its person wrote to it within the hour their line counts for. */
export function wroteLately(spokeAt: number | undefined, now: number): boolean {
	return spokeAt !== undefined && now - spokeAt < PERSON_HOLDS_MS;
}
