/**
 * A carry of a session that carried, whose close never landed and
 * whose node has since said it failed before anything started: what a
 * door that waits on a carry's hold is asked under, to see that it
 * looks at the session's mark before it waits.
 *
 * The hold stands until a look at the mark finds the session never
 * left, as a prompt's look does; a door that asks only whether a carry
 * holds finds one for the rest of the hold's quarter hour.
 */

import {
	carryNeverLeft,
	holdForCarry,
} from "../../lib/internal/carry/under-way.ts";
import { letIn, turnAway } from "../../lib/internal/session/turned-away.ts";

/**
 * Holds `session` as carried to `to`, its mark answering each look
 * that it never left. Answers how many looks its mark took, and a way
 * to let the session go after the test.
 */
export function carriedNeverLeft(
	session: string,
	to = "penelope",
): { readonly looks: () => number; readonly letGo: () => void } {
	const hold = holdForCarry(session, to);
	hold.carried();
	hold.release();
	let looks = 0;
	turnAway(session, "carried", {
		until: () => {
			looks += 1;
			carryNeverLeft(session);
			return true;
		},
	});
	return {
		looks: () => looks,
		letGo: () => {
			carryNeverLeft(session);
			letIn(session);
		},
	};
}
