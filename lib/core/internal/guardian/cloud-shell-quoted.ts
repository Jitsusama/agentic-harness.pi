/**
 * A word bash expands, such as a default's text, read with no word
 * of which quote holds what. Bash makes a file of a `<(...)` only
 * where no quote holds it, and between quotes it is letters, a
 * `$(...)` in a comment of it run all the same; and a quote written
 * inside a `$(...)` or a backtick pair is that one's own. Which of
 * them holds a place can't be told without reading as bash reads,
 * to the letter: each walk that tried was wrong one way, and where
 * it was wrong a call was read as nothing. So nothing is guessed:
 * each `<(...)`, `$(...)` and backtick pair is read as what bash
 * may run, wherever it stands, and the reading goes on through its
 * inside letter by letter, as bash does where it is letters. A wrong
 * reading costs a question, and none hides a call.
 */

import type { Reading } from "./cloud-shell-beside.ts";
import { parameterEnd, pastJoins } from "./cloud-shell-ends.ts";

/**
 * Where the `${` at `at` of `text` ends, double quotes holding it,
 * as `reading` has a quote: bash matches each quote written inside
 * one, so a `"` there ends no word, and a script after the word is
 * run. -1 where it opens none or nothing closes it, and for main's
 * reading, each read as it always was: to the next `"`. Where a `"`
 * stands before the end found the reading is torn, so the whole is
 * read once more with each quote a letter, and as main read it, and
 * no end is guessed: a quote that a backtick pair or a `$(...)`
 * inside holds is not the word's, and is taken for one here.
 */
export function heldTo(reading: Reading, text: string, at: number): number {
	if (reading.asMain || text[at + 1] !== "{") return -1;
	const end = parameterEnd(text, at, reading.quotes);
	if (end >= text.length) return -1;
	if (text.slice(at, end).includes('"')) reading.torn = true;
	return end;
}

/**
 * Whether the backtick at `at` of `text` may open a pair, `shut`
 * being where the pair before it ended. One that ended a pair opens
 * none, save in a text `walked` through, a default: there a quote or
 * a comment may hold the backtick taken for that pair's opener, a
 * letter to bash, so the one taken for its end opens the pair bash
 * runs. None is paired by guess: each with another after it is read
 * on to that one.
 */
export function mayOpen(
	text: string,
	at: number,
	shut: number,
	walked: boolean,
): boolean {
	return at !== shut || (walked && text.includes("`", at + 1));
}

/**
 * Where the `(` of a `<(` or a `>(` at `at` stands, bash making a
 * file of it where no quote holds it: -1 where it opens none.
 */
export function fileAt(text: string, at: number): number {
	if (!/[<>]/.test(text[at] ?? "")) return -1;
	const open = pastJoins(text, at + 1);
	return text[open] === "(" ? open : -1;
}

/**
 * Where the reading goes on from a `$` or a backtick at `at` whose
 * `$(...)` or pair, if it opens one, ends at `end`: past it, or with
 * `through` on through its inside, since one of its own quotes may
 * be the word's, and what it holds then stands outside it.
 */
export function onFrom(
	through: boolean,
	at: number,
	end: number | undefined,
): number {
	return through ? at : (end ?? at);
}
