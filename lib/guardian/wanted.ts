/**
 * What a guard refused for want of the person's word, kept until
 * they answer it, and their yes to it once they have.
 *
 * A guard that refuses an act because no line of the person's asks
 * for it keeps the act here and tells them so in their window. Their
 * yes, typed there, is then their word for each act held: whoever
 * hears what is typed reads it as a yes or a no (`review-integration`
 * reads it; this file reads no wording) and says which here. A no
 * ends what was held and every yes before it. A guard only asks
 * whether a yes stands for the act it is about to refuse.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { sessionSlot } from "../core/session/index.ts";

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

/**
 * Keep the act `key`, said to the person as `what`, as held for
 * their word since `at`. Answers whether it is newly held, so the
 * caller tells them once: an act asked again while it waits is the
 * same wait.
 */
export function noteWanted(
	session: ExtensionContext,
	key: string,
	what: string,
	at: number,
): boolean {
	const state = wanted(session);
	const fresh = !state.held.has(key);
	if (fresh) state.held.set(key, { what, at });
	return fresh;
}

/**
 * The person typed `line` at `at`, which says `word`. A yes is their
 * word for each act held since `since`; a no ends what is held and
 * every yes before it; any other line leaves both as they were,
 * since a question typed before the yes takes nothing back.
 */
export function answerWanted(
	session: ExtensionContext,
	word: "yes" | "no" | "other",
	line: { text: string; at: number },
	since: number,
): void {
	const state = wanted(session);
	if (word === "no") {
		state.held.clear();
		state.yeses.clear();
		return;
	}
	if (word !== "yes") return;
	for (const [key, held] of state.held) {
		if (held.at > since) state.yeses.set(key, { line: line.text, at: line.at });
	}
	state.held.clear();
}

/**
 * The line that said the person's yes to the act `key`, where they
 * typed one after `since`: while a yes stands, and after any line of
 * theirs that said not to.
 */
export function yesTo(
	session: ExtensionContext,
	key: string,
	since: number,
): string | undefined {
	const yes = wanted(session).yeses.get(key);
	return yes !== undefined && yes.at > since ? yes.line : undefined;
}

/** Forget what `session` holds and was told yes to, as it becomes another session. */
export function forgetWanted(session: ExtensionContext): void {
	const state = wanted(session);
	state.held.clear();
	state.yeses.clear();
}
