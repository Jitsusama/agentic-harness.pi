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
	 * stays, and its words are in the answer's why. Asked of a seat
	 * already leaving, `before` runs all the same and the answer says
	 * it is leaving.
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

/**
 * How a carry's ask to start its seat again first came out: whether
 * the seat is leaving, and what the carry says of it, where anything.
 */
export interface AgainFirst {
	readonly leaving: boolean;
	readonly say?: string;
}

/**
 * Ask `again` to start the seat again now, for the carry said as
 * `carry`, handing it `back` to run as it quits. A seat that is
 * leaving says so; one that stays for a reason says that it carries
 * on the harness it runs, and why; one with nothing to start again
 * for, or nothing to ask, says nothing. An ask that throws, as one
 * of a runtime that has gone does, is a seat that stays.
 */
export async function startAgainFirst(
	again: (
		back: () => void,
	) => Promise<StartAgainAnswer | undefined> | undefined,
	back: () => void,
	carry: string,
): Promise<AgainFirst> {
	let answer: StartAgainAnswer | undefined;
	try {
		answer = await again(back);
	} catch (error) {
		const why = error instanceof Error ? error.message : String(error);
		answer = { leaving: false, why };
	}
	if (answer?.leaving === true) {
		return {
			leaving: true,
			say: `${carry} found this seat on another harness than its node laid: it starts again on that one first, and carries from there.`,
		};
	}
	return answer?.why === undefined
		? { leaving: false }
		: {
				leaving: false,
				say: `It couldn't start again first on the harness its node laid (${answer.why}), so it carries on the one it runs.`,
			};
}
