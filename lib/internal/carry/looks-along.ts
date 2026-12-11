/**
 * The looks a carried session has standing on its person's list, kept
 * on the machine it lands on.
 *
 * A look is a file in its machine's looks folder
 * (../../mesh/looks/looks.ts), and its session answers it there. A
 * carry places the same session on another machine, where that folder
 * holds none of them: his pick reached the session, which found no
 * look to answer, and the session's presence there said it had none
 * standing. So its done file names them, and arriving writes each as
 * a file of the folder here before its log is placed.
 */

import type { Look } from "../../mesh/looks/looks.ts";
import { MOST_LOOKS_SAID } from "../../mesh/presence-looks.ts";
import { type KeptWant, standingWants } from "../session/kept-wants.ts";
import type { WaitingHandover } from "./arrived-wants.ts";

/**
 * The most looks a done file names and an arrival keeps: as many as a
 * presence says. What that gives: a done file a session with a
 * thousand looks wrote costs its reader no more than one with a few.
 * What it costs: the older ones past it stay on the machine left,
 * where a pick of his finds no session to take it.
 */
export const LOOKS_ALONG = MOST_LOOKS_SAID;

/** A done file as it may name its session's standing looks. */
export interface LookingHandover extends WaitingHandover {
	readonly looks?: unknown;
}

/** Where what a session has standing is read, each given in tests. */
export interface StandsFrom {
	/** Where its kept wants are read; this machine's state by default. */
	readonly wantsFrom?: string;
	/** Its machine's looks folder; this machine's own by default. */
	readonly looksFrom?: string;
}

/** The looks `session` has standing in `from`, for its carry to name. */
export function looksAlong(
	_session: string,
	_from?: string,
): Look[] | undefined {
	return undefined;
}

/** What `session` has standing for its person, for its carry to name. */
export function standsAlong(
	session: string,
	from: StandsFrom,
): {
	readonly wants: readonly KeptWant[] | undefined;
	readonly looks: readonly Look[] | undefined;
} {
	return {
		wants: standingWants(session, from.wantsFrom),
		looks: looksAlong(session, from.looksFrom),
	};
}

/** Keeps the looks `handover` names as its session's own under `into`. */
export function keepArrivedLooks(
	_handover: LookingHandover,
	_into: string | undefined,
	_left: ((why: string) => void) | undefined,
): void {
	// Nothing yet.
}
