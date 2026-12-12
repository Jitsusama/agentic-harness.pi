/**
 * Whether a carry closed a session on this machine, and nothing has
 * started it here since.
 *
 * A carry closes its session on the machine it leaves, and what that
 * machine then hears of the session reads as any ending does: a plain
 * pi's presence says it ended, and a hosted conversation's goes. So
 * whoever acts on a session having ended here asks this first, of the
 * carry's own records and never of when a presence was said.
 *
 * Two carries close a session and leave it closed. One that stands and
 * that the session has not come back from (went.ts's `carriedAway`):
 * it runs on the machine it went to, or is on its way. And one its
 * node says failed before anything started there, whose done file
 * still stands: it runs nowhere, and waits to be opened here again.
 * A start let in on that word sets the done file aside, and from then
 * the session runs here, so its next ending is one.
 *
 * What it costs to ask: the folder of every quest's scratch listed,
 * and for each quest in it the session's done file and the files
 * beside it looked at, as `carriedAway` and `carriesHere` each do.
 */

import { type AwayAsked, carriedAway, carriesHere } from "./went.ts";

/**
 * Whether a carry closed `asked.session` on this machine and it has
 * neither come back nor been started here again since.
 */
export function closedByCarry(asked: AwayAsked): boolean {
	return (
		carriedAway(asked) !== undefined ||
		carriesHere(asked).some(
			(carry) => carry.failed !== undefined && !carry.aside,
		)
	);
}
