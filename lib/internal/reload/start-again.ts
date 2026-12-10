/**
 * A room's seat asked to start again on the harness its node laid, now.
 *
 * The seat's own follower starts it again by itself once it is idle,
 * each seat waiting its place in a spread (the reload extension's
 * room.ts). An ordered carry can't wait that out: its node waits on
 * the carry, and a seat that goes on the harness it runs leaves with
 * whatever the laid one's leaving side does differently undone. So the
 * carry asks the follower to start the seat again at once, and carries
 * from the start that follows.
 *
 * The two live in extensions that may not import each other, so the
 * follower leaves what answers the ask here, in a session cell, and
 * the carry reads it. Where no follower runs (off a room, in a host,
 * in a subagent) the cell is empty and the carry goes as it would.
 */

import { type SessionRef, sessionCell } from "../../core/session/index.ts";

/** How an ask to start again now went. */
export type StartAgainAnswer =
	/** The quit is asked: the seat ends, and its node starts it again. */
	| { readonly leaving: true }
	/**
	 * It stays as it is: for `why`, a clause of its own, or, with none,
	 * because it runs the harness laid and has nothing to start again for.
	 */
	| { readonly leaving: false; readonly why?: string };

/** What a seat's follower answers the ask with. */
export interface StartAgain {
	/**
	 * Start the seat again on the laid harness now, whatever its place
	 * in the spread. `before` runs once every check has passed and just
	 * before the seat is asked to quit, with no wait between, so what it
	 * leaves is there for the start to find; where it throws the seat
	 * stays, and its words are in the answer's why. Asked of a seat already leaving, `before`
	 * runs all the same and the answer says it is leaving.
	 */
	now(before?: () => void): Promise<StartAgainAnswer>;
}

const CELL = "agentic-harness.reload.start-again";

/** The cell a seat's follower leaves its answer in, for the session `ref` names. */
function cellOf(ref?: SessionRef) {
	return sessionCell<StartAgain>(CELL, ref);
}

/** Leave `answers` as what an ask to start again reaches. */
export function offerStartAgain(answers: StartAgain, ref?: SessionRef): void {
	cellOf(ref).set(answers);
}

/** No follower answers any more, as when it stops watching. */
export function withdrawStartAgain(ref?: SessionRef): void {
	cellOf(ref).clear();
}

/** What answers an ask to start again, where a follower left one. */
export function startAgainOf(ref?: SessionRef): StartAgain | undefined {
	return cellOf(ref).get();
}
