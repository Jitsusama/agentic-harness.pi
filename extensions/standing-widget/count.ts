/**
 * The count a quest's strip says by itself: how many of the changes its
 * sessions proposed are on trunk, of how many, and when the last one
 * landed.
 *
 * The Landed line was only what a session last said, so it stood still
 * between a session's turns and said nothing of a change a queue, or a
 * session elsewhere, merged. The machine keeps what each quest proposed
 * and how each change stands on its host (lib/mesh/looks/own-landed.ts),
 * read on a clock by whichever session's turn it is. This reads that
 * record on a clock of its own, so the row moves in a window whose
 * session is doing nothing, and the session's own words stay beside it.
 *
 * A count is only as fresh as its reads, so it says where it isn't:
 * how many changes no host was yet asked of, or when the open ones
 * were last read once that is longer ago than a few turns of the ask.
 */

import { stateDir } from "../../lib/internal/paths.ts";
import { questLoadedIn } from "../../lib/internal/quest/sessions/loaded.ts";
import { ownChangesBeside } from "../../lib/mesh/looks/own-changes.ts";
import {
	ownChanges,
	type Tally,
	tallyOf,
} from "../../lib/mesh/looks/own-landed.ts";

/** How often a session reads its quest's count again. */
export const COUNT_EVERY_MS = 30_000;

/**
 * How long ago the open changes may have been read before the count
 * says when: four turns of the ask, which one session a quest makes
 * every five minutes.
 */
export const COUNT_STALE_MS = 20 * 60_000;

/** Where the count is read from. */
export interface CountPlaces {
	/** The records of what each quest proposed. */
	readonly ownChanges: string;
	/** The quest workflow's record of each session; its own, unless a test says. */
	readonly sessions?: string;
	/** The quest a session is on; read from that record, unless a test says. */
	readonly questOf?: (session: string) => Promise<string | undefined>;
}

/** Where this machine keeps them. */
export function countPlaces(): CountPlaces {
	return { ownChanges: ownChangesBeside(stateDir("looks")) };
}

/** The count as the strip shows it. */
export interface Counted {
	readonly words: string;
	/** When the last change landed, in milliseconds, where one has. */
	readonly at?: number;
}

/**
 * The count of the quest `session` is on, or none: on no quest, or one
 * that proposed nothing still standing.
 */
export async function countFor(
	session: string,
	places: CountPlaces,
): Promise<Tally | undefined> {
	const quest = await (places.questOf
		? places.questOf(session)
		: questLoadedIn(session, places.sessions));
	return quest ? tallyOf(ownChanges(places.ownChanges, quest)) : undefined;
}

/**
 * `tally` in the strip's words at `now`, times said by `timeOf`: the
 * count, when the last one landed, and where the count isn't fresh,
 * how.
 */
export function counted(
	tally: Tally,
	now: number,
	timeOf: (at: number) => string,
): Counted {
	const said = [`${tally.onMain} of ${tally.proposed} on main`];
	if (tally.last !== undefined) said.push(`last ${timeOf(tally.last)}`);
	if (tally.unread > 0) {
		said.push(`${tally.unread} not yet read`);
	} else if (
		tally.readAt !== undefined &&
		now - tally.readAt > COUNT_STALE_MS
	) {
		said.push(`read ${timeOf(tally.readAt)}`);
	}
	return {
		words: said.join(", "),
		...(tally.last === undefined ? {} : { at: tally.last }),
	};
}
