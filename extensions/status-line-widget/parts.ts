/**
 * The line's fields as parts a window that frames the session can lay
 * out itself: each field's words at their widest, and the rank it
 * gives way by, the greatest first (lib/internal/session/footer.ts).
 *
 * The ranks keep the order `layout.ts` gives way in, for the steps
 * that take a field away whole: an extension's status written as
 * words, the session's total, how hard the model thinks, the model,
 * the extensions' marks from the last, the panel's height, the branch.
 * What the line never gives up ranks least: what git is in the middle
 * of, the meter, and where pi works. The steps that only shorten a
 * field have no rank; a reader that can't fit a part leaves it out, so
 * the two longest are said short: where pi works gives way last, and
 * said wide it would push the meter out of a narrow window, where the
 * line itself shortens the path to keep the rate.
 *
 * A name is scrubbed before it is cut: the presence scrubs each part
 * again, but knows a credential only whole.
 *
 * `paced` says them no oftener than a presence should be written: the
 * meter moves with every message.
 */

import { stripVTControlCharacters } from "node:util";
import { visibleWidth } from "@earendil-works/pi-tui";
import { scrubSecrets } from "../../lib/internal/secrets/secrets.ts";
import type {
	SaidFooter,
	SaidPart,
} from "../../lib/internal/session/footer.ts";
import {
	type Facts,
	MARK_COLUMNS,
	middle,
	notation,
	operationText,
	type Piece,
	placeText,
	shortenModel,
} from "./layout.ts";

/** Each field's rank; the greatest gives way first. */
export const RANK = {
	place: 0,
	meter: 10,
	operation: 60,
	branch: 80,
	panel: 90,
	mark: 100,
	model: 110,
	thinking: 160,
	total: 240,
	words: 250,
} as const;

/**
 * The most columns the place is said in before it is said shorter:
 * beside a meter of some sixteen columns it still stands in a window
 * of fifty.
 */
const PLACE_COLUMNS = 28;

/** The most characters of a branch's name said. */
const BRANCH_CHARS = 32;

const textOf = (pieces: readonly Piece[]): string =>
	pieces.map((piece) => piece.text).join("");

/** A painted status as its words alone. */
const plain = (painted: string): string =>
	stripVTControlCharacters(painted).trim();

/** A text with its credentials out of sight. */
export type Scrub = (text: string) => string;

const scrubbed: Scrub = (text) => scrubSecrets(text).text;

/**
 * `scrub` that keeps its last answers: a line is drawn far oftener
 * than the names on it change, and a scrub walks every credential
 * the session knows.
 */
export function remembering(scrub: Scrub = scrubbed, most = 16): Scrub {
	const known = new Map<string, string>();
	return (text) => {
		const before = known.get(text);
		if (before !== undefined) return before;
		if (known.size >= most) known.clear();
		const after = scrub(text);
		known.set(text, after);
		return after;
	};
}

/** Where pi works: whole where that is short, else by the line's own steps. */
function place(facts: Facts, scrub: Scrub): string {
	// Its lead is "" or "/", never a name.
	const told = { ...facts.place, parts: facts.place.parts.map(scrub) };
	const whole = placeText(told, facts.marks, false, false);
	if (visibleWidth(whole) <= PLACE_COLUMNS) return whole;
	const short = placeText(told, facts.marks, true, false);
	if (visibleWidth(short) <= PLACE_COLUMNS) return short;
	const parts = [...told.parts];
	parts[parts.length - 1] = middle(
		parts.at(-1) ?? "",
		PLACE_COLUMNS - 2,
		facts.marks.more,
	);
	return placeText({ ...told, parts }, facts.marks, true, true);
}

/** The branch with git's notation for its changes and its upstream; "" for none. */
function branch(facts: Facts, scrub: Scrub): string {
	const name = facts.git ? facts.git.branch : facts.branch;
	if (!name) return "";
	return [
		facts.marks.branch,
		middle(scrub(name), BRANCH_CHARS, facts.marks.more),
		...(facts.git ? notation(facts.git) : []),
	]
		.filter((word) => word !== "")
		.join(" ");
}

/** The line's two sides as parts, each field that says something, in the line's order. */
export function parts(
	facts: Facts,
	scrub: Scrub = scrubbed,
): Pick<SaidFooter, "left" | "right"> {
	const left: SaidPart[] = [];
	const right: SaidPart[] = [];
	const put = (side: SaidPart[], text: string, rank: number) => {
		if (text !== "") side.push({ text, rank });
	};

	put(left, place(facts, scrub), RANK.place);
	if (facts.git) {
		put(left, operationText(facts.git, facts.marks), RANK.operation);
	}
	put(left, shortenModel(facts.model), RANK.model);
	if (facts.thinking !== "" && facts.thinking !== "off") {
		put(
			left,
			[facts.marks.thinking, facts.thinking]
				.filter((word) => word !== "")
				.join(" "),
			RANK.thinking,
		);
	}

	for (const status of facts.statuses) {
		put(
			right,
			plain(status),
			visibleWidth(status) <= MARK_COLUMNS ? RANK.mark : RANK.words,
		);
	}
	if (facts.panel) put(right, plain(facts.panel), RANK.panel);
	put(
		right,
		[textOf(facts.context), facts.rate ?? ""]
			.filter((word) => word !== "")
			.join(" "),
		RANK.meter,
	);
	put(right, facts.total ?? "", RANK.total);
	put(right, branch(facts, scrub), RANK.branch);
	return { left, right };
}

/** How long after one saying the next waits, in milliseconds. */
export const SAY_EVERY_MS = 5_000;

/** Runs `run` once `afterMs` have passed; the answer takes that back. */
export type Later = (afterMs: number, run: () => void) => () => void;

/** What says a value as it changes, no oftener than it should. */
export interface Paced<T> {
	/** The value as it stands now: said at once, later, or not at all where it is what was last said. */
	offer(value: T): void;
	/** Say nothing more, what waits and what is offered after included. */
	stop(): void;
}

/**
 * Say each value offered that differs from the last said: the first
 * at once, and one offered within {@link SAY_EVERY_MS} of a saying once
 * that time is up, as it then stands, so a run of changes is said as
 * its first and its last.
 */
export function paced<T>(
	say: (value: T) => void,
	now: () => number,
	later: Later,
	everyMs = SAY_EVERY_MS,
): Paced<T> {
	let saidKey: string | undefined;
	let saidAt = Number.NEGATIVE_INFINITY;
	let waiting: { value: T; cancel: () => void } | undefined;
	let stopped = false;
	const sayNow = (value: T) => {
		saidKey = JSON.stringify(value);
		saidAt = now();
		say(value);
	};
	return {
		offer(value) {
			if (stopped) return;
			if (waiting !== undefined) {
				waiting.value = value;
				return;
			}
			if (JSON.stringify(value) === saidKey) return;
			const since = now() - saidAt;
			if (since >= everyMs || since < 0) {
				sayNow(value);
				return;
			}
			const held = {
				value,
				cancel: later(everyMs - since, () => {
					waiting = undefined;
					if (JSON.stringify(held.value) !== saidKey) sayNow(held.value);
				}),
			};
			waiting = held;
		},
		stop() {
			stopped = true;
			waiting?.cancel();
			waiting = undefined;
		},
	};
}
