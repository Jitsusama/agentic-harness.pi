/**
 * The session this pi turned away at its start, and what it was told:
 * a session carried to another machine, whose log here must take
 * nothing (carried-away-workflow).
 *
 * A session carrying itself is turned away too, by its own carry, from
 * the time its run is ended (mesh-workflow's carrying.ts): it stays
 * open while it bundles and until its close lands, and what it took
 * then would be written later than the carry, in no copy that left.
 * Such a mark says the session stays open, since no start told whoever
 * prompts it why nothing comes of it. While the carry is under way the
 * mark lasts only as long as the carry's hold does, so a carry that
 * hangs never strands a session that hasn't left; a carry that fails
 * puts back what the session was marked with before it. Once it has
 * carried, the mark stands until its carry says the session never
 * left, as where its node said the carry failed before anything
 * started elsewhere: asked at each look, so whatever asks first,
 * a prompt, a steer or a reload, finds the session let in, and none
 * answers differently from another. It is asked only where nothing
 * had turned the session away before that carry began: a session
 * still open once it carried may be carried again, and a word that
 * the second carry failed says nothing of the first, which went, nor
 * of a start that was turned away for a session that is elsewhere.
 *
 * Turning a start away asks pi to end, or a host to close the
 * conversation, and neither is done at once: a quit waits on its
 * shutdown handlers, and a host's close can fail and leave the
 * conversation open for as long as the host lives. Until it is gone
 * the session is still started as far as every other extension knows,
 * so one that would act on it (make it a peer, start a run on what it
 * heard) asks here first and stands down.
 *
 * Held in a session cell rather than a module, since a reload loads
 * every module afresh and starts the same session again, still turned
 * away. A plain pi has one cell, so the mark names its session: a pi
 * that goes on to another session finds no mark on it.
 */

import { sessionCell } from "../../core/session/slot.ts";

/** The session turned away, with the line it was told. */
interface Turned {
	readonly session: string;
	readonly line: string;
	/** Set where the session stays open here rather than ending at its start. */
	readonly open?: true;
	/** Asked at each look, where the mark lasts only while this answers. */
	readonly while?: () => boolean;
	/** Asked at each look, where the mark goes for good once this answers. */
	readonly until?: () => boolean;
	/** What the session was marked with before, put back once this mark goes. */
	readonly before?: Turned;
}

/**
 * How a session turned away stays open here: for good, only while
 * something holds it, as a carry under way does, or until something
 * says it never left, as its carry does once it has carried.
 */
export type Stays =
	| "open"
	| { readonly while: () => boolean }
	| { readonly until: () => boolean };

/** The cell holding the mark for `session`. */
function markOf(session: string) {
	return sessionCell<Turned>("pi:session-turned-away", session);
}

/** Put `turned` back as the cell's mark, or clear it where there is none. */
function putBack(
	mark: ReturnType<typeof markOf>,
	turned: Turned | undefined,
): void {
	if (turned === undefined) mark.clear();
	else mark.set(turned);
}

/**
 * What `turned` was marked with before its own carry began: the mark
 * beneath those of carries under way, which last only while one is.
 */
function earlier(turned: Turned): Turned | undefined {
	let before = turned.before;
	while (before?.while !== undefined) before = before.before;
	return before;
}

/**
 * The mark `session` is held by. One whose time is over is taken back
 * for good, so nothing that holds the session later brings it back,
 * and what the session was marked with before it stands again. One
 * that lasts until the session is said never to have left goes with
 * all it was marked with before, which was its carry under way; where
 * something turned the session away before that carry, it is asked
 * nothing and stands.
 */
function heldOf(session: string): Turned | undefined {
	const mark = markOf(session);
	const held = mark.get();
	if (held?.session !== session) return undefined;
	if (earlier(held) === undefined && held.until?.() === true) {
		// Asking may have marked it anew: only this mark is taken back.
		if (mark.get() === held) mark.clear();
		return heldOf(session);
	}
	if (held.while === undefined || held.while()) return held;
	putBack(mark, held.before);
	return heldOf(session);
}

/**
 * Mark `session` as turned away by this pi, having told it `line`; as
 * one that `stays` open where nothing ends it, so `line` is yet to be
 * told. Answers a way to take this mark back, putting back what the
 * session was marked with before it: nothing is changed where the
 * session was marked again or let in since.
 */
export function turnAway(
	session: string,
	line: string,
	stays?: Stays,
): () => void {
	const mark = markOf(session);
	const before = heldOf(session);
	const turned: Turned = {
		session,
		line,
		...(stays === undefined ? {} : { open: true }),
		...(typeof stays === "object" && "while" in stays
			? { while: stays.while }
			: {}),
		...(typeof stays === "object" && "until" in stays
			? { until: stays.until }
			: {}),
		...(before === undefined ? {} : { before }),
	};
	mark.set(turned);
	return () => {
		if (mark.get() === turned) putBack(mark, before);
	};
}

/** Whether `session` is turned away while it stays open here. */
export function staysOpen(session: string): boolean {
	return heldOf(session)?.open === true;
}

/**
 * Whether `session` is turned away only while something holds it, as
 * its own carry does while under way: it is still the session it was,
 * here, and takes prompts again should what holds it let go.
 */
export function awayForNow(session: string): boolean {
	return heldOf(session)?.while !== undefined;
}

/** Take the mark back, when a later start of `session` is let in. */
export function letIn(session: string): void {
	const mark = markOf(session);
	if (mark.get()?.session === session) mark.clear();
}

/** What `session` was told as this pi turned it away, or nothing where it didn't. */
export function turnedAway(session: string): string | undefined {
	return heldOf(session)?.line;
}
