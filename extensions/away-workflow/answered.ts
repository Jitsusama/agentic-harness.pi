/**
 * A reply that answered its person while no window showed it.
 *
 * Joel writes to a background conversation from the launcher and
 * looks away. Its reply lands in a conversation no window views, and
 * five minutes on it parks. Whether that reply reads as a question
 * decided whether anything told him it was there, and on 4 December
 * five of six did not (asking.ts).
 *
 * So this judges nothing in the reply. A line the person wrote is
 * noted as it arrives; the next run to end is the one that answers
 * it, within a working day's eight hours; and where the session's host says no
 * window views it, that reply is said as a question of the session's,
 * "Answered you: ..." with the reply whole, which the launcher lists
 * under what needs them. Their next line settles it as it does any
 * question, and so does a key or a click in its window once they open
 * one, since reading it is all it asked. A reply that ends `Done:` or
 * `Waiting:` says nothing is left for them and is not said.
 *
 * A plain pi has its own window, and a conversation a window views is
 * read where it is, so neither is touched.
 */

import { lastLineOf } from "../../lib/internal/session/ending.ts";
import { needsNothing } from "./asking.ts";

/**
 * How long after their line a reply still counts as its answer: a
 * long run is the one they walk away from, and every run that ends
 * takes the line with it, so this bounds only a line no run answered.
 */
export const ANSWERS_WITHIN_MS = 8 * 60 * 60 * 1000;

/** What a session remembers of the line its next reply answers. */
export interface Answering {
	/** When its person last wrote to it, unanswered so far. */
	heardAt?: number;
}

/** Nothing heard yet. */
export function freshAnswering(): Answering {
	return {};
}

/** Its person wrote to it at `at`. */
export function heard(memory: Answering, at: number): void {
	memory.heardAt = Math.max(memory.heardAt ?? at, at);
}

/** The line is answered by a run that is judged elsewhere, or not at all. */
export function forget(memory: Answering): void {
	delete memory.heardAt;
}

/**
 * Whether the reply settling at `now` answers a line its person wrote
 * within the eight hours, taking the line as answered either way.
 */
export function answersLine(memory: Answering, now: number): boolean {
	const at = memory.heardAt;
	delete memory.heardAt;
	return at !== undefined && now - at < ANSWERS_WITHIN_MS;
}

/**
 * The line a reply that answered its person unseen is listed by: its
 * last, or the one above a closing `Needs you: nothing`, which tells
 * them nothing of what it answered.
 */
export function answeredLine(text: string): string {
	const last = lastLineOf(text);
	const above = needsNothing(text)
		? lastLineOf(text.slice(0, text.lastIndexOf(last)))
		: "";
	return `Answered you: ${above || last}`;
}
