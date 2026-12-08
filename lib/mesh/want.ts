/**
 * Wants: what a peer is waiting on its person for, said in its presence
 * so others, and the desktop, can see it.
 *
 * A peer that has asked Joel something, is held at an approval, or has
 * ended an unattended run blocked is stopped until he answers, and
 * nothing else on the machine could tell: its presence said only that
 * it was idle. A want says what it waits on, since when, and in one
 * line what it said, so a peer does not wait on one that is itself
 * waiting, and the launcher can mark it for him. Skynet's register asks
 * the harness to say when a session is "waiting on a human" (R-5.6-1).
 *
 * A peer can want more than one thing at once (a question asked while
 * an approval is held), so each kind stands until it is settled, and
 * presence shows the one standing longest, which is the one he has
 * kept waiting most.
 *
 * The session says each want as it starts and ends, over the bus (see
 * lib/internal/session/wants.ts); this is the same want as presence
 * keeps it, in the same kinds and on the same one line.
 */

import {
	ASKED_CHARS,
	askFrom,
	oneLine,
	onlyShows,
	type WantAsk,
	type WantKind,
	wantId,
	wholeAsk,
} from "../internal/session/wants.ts";

export type { WantAsk, WantKind };
export { wantId };

/** What a peer can be waiting on its person for. */
export const WANT_KINDS: readonly WantKind[] = [
	"question",
	"approval",
	"blocked",
	"secret-ask",
];

/** One thing a peer is waiting on its person for. */
export interface Want {
	/**
	 * Which want this is, the same however its words change: a count of
	 * calls held or the latest of them changes what it says, and the
	 * launcher keyed its notice by the words, so each change posted the
	 * notice and its sound again. Its kind and when it began, which a
	 * want keeps until it ends.
	 */
	readonly id: string;
	readonly kind: WantKind;
	/** When it began waiting, as an ISO time. */
	readonly since: string;
	/** What it asked or said, in one short line. */
	readonly said: string;
	/**
	 * The whole of what it asked, its paragraphs kept and bounded, where
	 * that says more than `said`: a run ending on several questions said
	 * only the last in its line. Absent from older harnesses.
	 */
	readonly asked?: string;
	/**
	 * The choices an ask offers, so the launcher can answer it in place
	 * by writing the answer to the session's steer folder (see steer.ts).
	 */
	readonly ask?: WantAsk;
}

/**
 * Whether a want is said in presence for the person to see. A session
 * another orchestrates sends what it needs from him to its orchestrator,
 * which batches it (P9R1KI, 2026-10-26: "nothing reaches Joel except
 * through me"), so the question it ends a run on is its orchestrator's
 * and stays out of the launcher. An approval still shows, since only the
 * person can answer a gate held open in its window. A session with the
 * person's steward above it sends him its questions there the same way,
 * so `carriedBy` is its steward, else its orchestrator. A secret ask
 * sent home is never the person's to see as a want, whoever carries the
 * session: his own machine answers it, and what he sees is the ask it
 * files there, so showing the want too would ask him twice.
 */
export function wantsThePerson(
	kind: WantKind,
	carriedBy: string | undefined,
): boolean {
	if (kind === "secret-ask") return false;
	return kind !== "question" || carriedBy === undefined;
}

/** A want read from outside, or nothing when it is not one. */
export function wantFrom(value: unknown): Want | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const one = value as Record<string, unknown>;
	if (!isWantKind(one.kind) || typeof one.said !== "string") return undefined;
	const since =
		typeof one.since === "string" ? Date.parse(one.since) : Number.NaN;
	if (!Number.isFinite(since)) return undefined;
	const began = new Date(since).toISOString();
	const ask = askFrom(one.ask);
	const said = oneLine(one.said);
	// A writer holds its ask to ASKED_CHARS, so one past it is no harness's
	// and is not read, rather than folded whole on every census.
	const asked =
		typeof one.asked === "string" && one.asked.length <= ASKED_CHARS
			? wholeAsk(one.asked, said)
			: undefined;
	return {
		id: wantId(one.kind, began),
		kind: one.kind,
		since: began,
		said,
		...(asked === undefined ? {} : { asked }),
		...(ask ? { ask } : {}),
	};
}

export function isWantKind(value: unknown): value is WantKind {
	return WANT_KINDS.some((kind) => kind === value);
}

/**
 * The want a presence says first: the one standing longest that asks
 * the person something, or, where every one only shows him something,
 * the one of those standing longest. A presence says one want, and a
 * launcher takes a session whose want only shows something as wanting
 * nothing, so a look raised before a question hid the question.
 */
export function shownFirst(wants: Iterable<Want>): Want | undefined {
	const all = [...wants];
	return (
		longestStanding(all.filter((one) => !showsOnly(one))) ??
		longestStanding(all)
	);
}

/** Whether a want only shows the person something, as a launcher reads it. */
function showsOnly(want: Want): boolean {
	return want.kind === "approval" && onlyShows(want.kind, want.ask);
}

/** The want standing longest, or nothing when none stands. */
export function longestStanding(wants: Iterable<Want>): Want | undefined {
	let longest: Want | undefined;
	for (const one of wants) {
		if (!longest || Date.parse(one.since) < Date.parse(longest.since)) {
			longest = one;
		}
	}
	return longest;
}
