/**
 * The person's word a presence holds: whether they said, in this
 * session, that they left or are back, since when and what for.
 *
 * A machine's word about its person is a file on that machine, which
 * no other machine reads. A presence crosses machines, so a seat the
 * person spoke in says the word here, and the machine they sit at
 * reads it from the seat's presence. It is a dated state and no
 * event: said once, it stands until they say otherwise there, through
 * a start, so a reader that comes late still reads it and one that
 * reads it twice learns nothing new.
 *
 * A presence is read by every peer and is whatever its session's
 * machine wrote, so the word is held to its shape as it is said and
 * again as it is read: a side that is one of two, a time with its
 * zone said as UTC, and a goal on one line of bounded length with any
 * credential it quoted out of sight.
 */

import type { SeatWord } from "../internal/away/from-seats.ts";
import { isRecord } from "../internal/record.ts";
import { scrubSecrets } from "../internal/secrets/secrets.ts";
import type { PersonWord } from "../internal/session/person-word.ts";
import { cutWhole, oneLine } from "./one-line.ts";
import { zonedTimeOf } from "./zoned-time.ts";

/** The most characters of a goal a presence holds, the mark of a cut too. */
export const GOAL_CHARS = 200;

/** A goal on one line, its secrets out of sight, cut to what is held. */
function held(goal: string): string {
	return cutWhole(oneLine(scrubSecrets(goal).text), GOAL_CHARS - 3);
}

/** The word a presence says for `said`, or nothing when it is none. */
export function personToSay(said: unknown): PersonWord | undefined {
	if (!isRecord(said)) return undefined;
	const { mark, goal } = said;
	if (mark !== "away" && mark !== "here") return undefined;
	const since = zonedTimeOf(said.since);
	if (since === undefined) return undefined;
	const words = typeof goal === "string" ? held(goal) : "";
	return { mark, since, ...(words !== "" ? { goal: words } : {}) };
}

/** The word a presence read from disk says, held to its shape. */
export function personSaid(value: unknown): { person?: PersonWord } {
	const person = personToSay(value);
	return person ? { person } : {};
}

/** What of a presence says where its session lives and what was said. */
interface SeatPresence {
	readonly session: string;
	readonly machine?: string;
	readonly relayedFrom?: string;
	readonly person?: PersonWord;
}

/**
 * The seats on other machines that say the person's word: each
 * presence a node wrote here that holds one, by the machine it lives
 * on. This machine's own sessions are none of them, since what the
 * person says in one is written as the machine's word at once.
 */
export function seatsSaying(presences: readonly SeatPresence[]): SeatWord[] {
	return presences.flatMap((one) => {
		const machine = one.relayedFrom ?? one.machine;
		return machine !== undefined && one.person !== undefined
			? [{ session: one.session, machine, person: one.person }]
			: [];
	});
}
