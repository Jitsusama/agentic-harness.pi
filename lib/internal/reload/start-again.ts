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
 * the carry reads it. Where no follower runs (in a subagent, or with
 * following switched off) the cell is empty and the carry goes as it
 * would.
 *
 * Off a room the same ask reaches the follower of the session's
 * install, which reloads the session onto what its install has now
 * rather than quitting it: its answers say `by: "reload"`, so the
 * carry's words name what happened.
 */

import { type SessionRef, sessionCell } from "../../core/session/index.ts";

/** How an ask to start again now went. */
export type StartAgainAnswer =
	/**
	 * The quit is asked: the seat ends, and its node starts it again.
	 * With `by`, a reload is asked instead, and this runtime ends for
	 * the one the reload starts.
	 */
	| { readonly leaving: true; readonly by?: "reload" }
	/**
	 * It stays as it is: for `why`, a clause of its own, or, with none,
	 * because it runs the harness laid and has nothing to start again
	 * for. `by` says a reload was what it couldn't do.
	 */
	| {
			readonly leaving: false;
			readonly by?: "reload";
			readonly why?: string;
	  };

/** What a seat's follower answers the ask with. */
export interface StartAgain {
	/**
	 * Start the seat again on the laid harness now, whatever its place
	 * in the spread. `before` runs once every check has passed and just
	 * before the seat is asked to quit, with no wait between, so what it
	 * leaves is there for the start to find; where it throws the seat
	 * stays, and its words are in the answer's why. Asked of a seat
	 * already leaving, `before` runs all the same and the answer says
	 * it is leaving. `behind` is why the carry asking found the session
	 * too far behind its install to go as it is, or why it couldn't read
	 * how far behind it is: a follower that reloads a session onto what
	 * its install has now does so only when told either, since inside
	 * that bar the carry goes on the code it runs; a room's seat starts
	 * again whatever it is told.
	 */
	now(before?: () => void, behind?: string): Promise<StartAgainAnswer>;
	/**
	 * Whether the seat is on its way out by this follower's doing, from
	 * the moment that is decided until it has gone or failed to. A
	 * follower that can't say leaves this out, and the asker goes by
	 * what it heard asked.
	 */
	leaves?(): boolean;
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

/** What a carry asks of whatever follows a session, and whether anything does. */
export interface StartAgainAsked {
	/**
	 * Ask it to start the session again now, `back` run just before it
	 * leaves and `behind` how far behind its install the carry found it,
	 * where too far or unread; nothing where nothing follows it.
	 */
	readonly again: (
		back: () => void,
		behind?: string,
	) => Promise<StartAgainAnswer> | undefined;
	/** Whether anything follows it now. */
	readonly followed: () => boolean;
}

/**
 * A carry's asks of the session `ref` names as each is made, which
 * may be none: a session's context is set after its carries are made
 * and changes with a reload, so it is read at the ask.
 */
export function startAgainFor(
	ref: () => SessionRef | undefined,
): StartAgainAsked {
	return {
		again: (back, behind) => startAgainOf(ref())?.now(back, behind),
		followed: () => startAgainOf(ref()) !== undefined,
	};
}

/**
 * How a carry's ask to start its seat again first came out: whether
 * the seat is leaving, what the carry says of it, where anything, and
 * why the carry is refused, where the seat stays unfit to go.
 */
export interface AgainFirst {
	readonly leaving: boolean;
	readonly say?: string;
	/** Why the carry is refused, a clause of its own; nothing is said beside it. */
	readonly refuse?: string;
}

/**
 * Ask `again` to start the seat again now, for the carry said as
 * `carry`, handing it `back` to run as it quits. A seat that is
 * leaving says so; one that stays for a reason says that it carries
 * on the harness it runs, and why; one with nothing to start again
 * for, or nothing to ask, says nothing. An ask that throws, as one of
 * a runtime that has gone does, is a seat that stays. `behind` is why
 * the carry found the session too far behind its install to go as it
 * is, a clause of its own, read before it asked and handed to the
 * ask: one that stays, for whatever reason, then has the carry
 * refused, for that and for why it couldn't reload, and nothing is
 * said beside it. `unread` is why the carry couldn't read how far
 * behind the session is, handed to the ask where `behind` is nothing
 * so that what follows reloads it all the same; it refuses nothing,
 * and a session that stays, or that nothing answered for, goes on
 * the harness it runs, saying that and why its lag was unread.
 */
export async function startAgainFirst(
	again: (
		back: () => void,
		behind?: string,
	) => Promise<StartAgainAnswer | undefined> | undefined,
	back: () => void,
	carry: string,
	behind?: string,
	unread?: string,
): Promise<AgainFirst> {
	let answer: StartAgainAnswer | undefined;
	try {
		answer = await again(back, behind ?? unread);
	} catch (error) {
		const why = error instanceof Error ? error.message : String(error);
		answer = { leaving: false, why };
	}
	const unreloaded =
		unread === undefined ? {} : { say: wentUnreloaded(unread) };
	if (answer === undefined) {
		return behind === undefined
			? { leaving: false, ...unreloaded }
			: { leaving: false, refuse: behind };
	}
	const reloads = answer.by === "reload";
	if (answer.leaving) {
		return {
			leaving: true,
			say: reloads
				? `${carry} found this session on a harness its install has left: it reloads onto the one its install has now first, and carries from there.`
				: `${carry} found this seat on another harness than its node laid: it starts again on that one first, and carries from there.`,
		};
	}
	const { why } = answer;
	if (behind !== undefined) {
		return {
			leaving: false,
			refuse:
				why === undefined
					? behind
					: `${behind}; asked to reload first, it couldn't: ${why}`,
		};
	}
	if (why === undefined) return { leaving: false, ...unreloaded };
	const though = unread === undefined ? "" : `, though ${unread}`;
	return {
		leaving: false,
		say: reloads
			? `It couldn't reload first onto the harness its install has now (${why}), so it carries on the one it runs${though}.`
			: `It couldn't start again first on the harness its node laid (${why}), so it carries on the one it runs${though}.`,
	};
}

/**
 * What a carry says of a session that goes on the harness it runs
 * with no reload first, where `unread` is why how far behind its
 * install that is couldn't be read: kept, so that a carry that then
 * fails can be told from one that ran its install's code.
 */
export function wentUnreloaded(unread: string): string {
	return `It carries on the harness it runs with nothing reloading it first, though ${unread}.`;
}
