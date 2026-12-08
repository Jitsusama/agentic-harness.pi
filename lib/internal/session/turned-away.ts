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
 * prompts it why nothing comes of it.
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
}

/** The cell holding the mark for `session`. */
function markOf(session: string) {
	return sessionCell<Turned>("pi:session-turned-away", session);
}

/**
 * Mark `session` as turned away by this pi, having told it `line`; as
 * staying `open` where nothing ends it, so `line` is yet to be told.
 */
export function turnAway(session: string, line: string, stays?: "open"): void {
	markOf(session).set({
		session,
		line,
		...(stays === "open" ? { open: true } : {}),
	});
}

/** Whether `session` is turned away while it stays open here. */
export function staysOpen(session: string): boolean {
	const held = markOf(session).get();
	return held?.session === session && held.open === true;
}

/** Take the mark back, when a later start of `session` is let in. */
export function letIn(session: string): void {
	const mark = markOf(session);
	if (mark.get()?.session === session) mark.clear();
}

/** What `session` was told as this pi turned it away, or nothing where it didn't. */
export function turnedAway(session: string): string | undefined {
	const held = markOf(session).get();
	return held?.session === session ? held.line : undefined;
}
