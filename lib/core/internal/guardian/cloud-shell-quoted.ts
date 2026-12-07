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

import { pastJoins } from "./cloud-shell-ends.ts";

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
