/**
 * What a guard refused for want of the person's word, kept until
 * their next line, and their yes to it where that line is one.
 *
 * A guard that refuses an act because no line of the person's asks
 * for it keeps the act here and tells them so in their window: that
 * telling is a question, and the next line they type there answers
 * it. A yes is their word for each act then held, and they are told
 * what it took; any other line ends the wait, since they were asked
 * and said something else. Whoever hears what is typed reads it as a
 * yes or not (`review-integration` reads it; this file reads no
 * wording) and says which here. A guard only asks whether a yes
 * stands for the act it is about to refuse.
 *
 * Our council and our security desk read the first cut on
 * 11 December: a yes was their word for all that had been held in
 * twelve hours, whatever they had typed since, so "ok thanks" in the
 * evening merged what a session had tried at noon, and a line that
 * said not to in its own words took nothing back. So a yes answers
 * only what waits as it is typed, and stands for half an hour or
 * until a line of theirs ends it.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { sessionSlot } from "../core/session/index.ts";
import type { Wants } from "../internal/session/wants.ts";

/** How long an act waits for their word before it is asked anew, in ms. */
const HELD_FOR_MS = 12 * 60 * 60 * 1000;

/** How long their yes stands for what it took, in ms. */
const YES_FOR_MS = 30 * 60 * 1000;

/** An act held for the person's word: said to them as `what`, at `at`. */
interface Held {
	readonly what: string;
	readonly at: number;
}

/** Their yes: the line that said it, and when. */
interface Yes {
	readonly line: string;
	readonly at: number;
}

interface Wanted {
	readonly held: Map<string, Held>;
	readonly yeses: Map<string, Yes>;
}

function wanted(session: ExtensionContext): Wanted {
	return sessionSlot<Wanted>("pi:held-for-the-persons-word", session, () => ({
		held: new Map(),
		yeses: new Map(),
	}));
}

/** How an act held is put to the person as a row they answer anywhere. */
export interface HeldRow {
	/** What its yes is called: the act and the change, as "Merge a#1". */
	readonly yes: string;
	/** Whether a yes typed in the session's own window takes it too. */
	readonly typed: boolean;
	/** The wants it is raised on: the session's own, unless given. */
	readonly wants?: Wants;
	/** The time a pick is taken at: the clock's, unless given. */
	readonly now?: () => number;
}

/** Tell `session` of a pick on a row of its own through `tell`, from now on. */
export function tellHeldThrough(
	_session: ExtensionContext,
	_tell: (text: string) => void,
): void {
	// Not yet: no row is raised.
}

/**
 * Keep the act `key`, said to the person as `what`, as held for
 * their word since `at`. Answers whether it is newly held, so the
 * caller tells them once: an act asked again while it waits is the
 * same wait, and one that waited half a day is asked anew.
 */
export function noteWanted(
	session: ExtensionContext,
	key: string,
	what: string,
	at: number,
	_row?: HeldRow,
): boolean {
	const state = wanted(session);
	const held = state.held.get(key);
	const fresh = held === undefined || held.at <= at - HELD_FOR_MS;
	if (fresh) state.held.set(key, { what, at });
	return fresh;
}

/**
 * The person typed `line`, a yes or not. A yes is their word for
 * each act held as they type it, and they are told which; any other
 * line ends the wait. Their line also ends each yes before it where
 * it `ends` them: one that begins other work or takes a yes back,
 * not one that speaks to the run a yes began.
 */
export function answerWanted(
	session: ExtensionContext,
	yes: boolean,
	line: { text: string; at: number },
	ends: boolean,
): void {
	const state = wanted(session);
	if (ends) state.yeses.clear();
	const took: string[] = [];
	for (const [key, held] of state.held) {
		if (!yes || held.at <= line.at - HELD_FOR_MS) continue;
		state.yeses.set(key, { line: line.text, at: line.at });
		took.push(held.what);
	}
	state.held.clear();
	if (took.length > 0) {
		session.ui.notify(`Your yes takes: ${took.join("; ")}.`, "info");
	}
}

/**
 * The line that said the person's yes to the act `key`, while it
 * stands at `now`.
 */
export function yesTo(
	session: ExtensionContext,
	key: string,
	now: number,
): string | undefined {
	const yes = wanted(session).yeses.get(key);
	return yes !== undefined && now - yes.at <= YES_FOR_MS ? yes.line : undefined;
}

/** Forget what `session` holds and was told yes to, as it becomes another session. */
export function forgetWanted(session: ExtensionContext): void {
	const state = wanted(session);
	state.held.clear();
	state.yeses.clear();
}
