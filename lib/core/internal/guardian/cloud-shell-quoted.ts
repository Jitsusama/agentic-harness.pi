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

import type { Looked, Reading } from "./cloud-shell-beside.ts";
import { parameterEnd, pastJoins } from "./cloud-shell-ends.ts";

/** Whether the `$` at `at` ends a `$$`, which bash takes whole: no `${`. */
function endsOwnNumber(text: string, at: number): boolean {
	let from = at;
	while (text[from - 1] === "$") from -= 1;
	let slashes = from;
	while (text[slashes - 1] === "\\") slashes -= 1;
	return (at - from - ((from - slashes) % 2)) % 2 === 1;
}

/** Where the next `"` of `text` stands from each place: its length past the last. */
function quotesOf(text: string): Int32Array {
	const next = new Int32Array(text.length + 1).fill(text.length);
	for (let i = text.length - 1; i >= 0; i--)
		next[i] = text[i] === '"' ? i : (next[i + 1] ?? i);
	return next;
}

/**
 * Where the `${` at `at` of `text` ends, double quotes holding it:
 * bash matches each quote written inside one, so a `"` there ends no
 * word, and a script after the word is run. Which `"` bash matches
 * can't be told here (a backtick pair, a `$(...)` or a comment inside
 * has quotes of its own), so the text is read both ways, whole. A
 * reading that is not `kept` holds nothing: it ends the word at its
 * next `"` as ever, and only says in `seen` that a `"` stands before
 * an end, with a quote read as one or as a letter, or that a `$$`
 * stands before the `{`. Each reading is then made again `kept`,
 * beside those, the `"` held to the end found as the reading has a
 * quote, and `torn` where one is so held. -1 where it opens none or
 * nothing closes it, and in a `numbered` reading after a `$$`. What
 * is looked up of the text is kept in `looked`, so each `${` is
 * looked through once however far off it ends.
 */
export function heldTo(
	reading: Reading,
	text: string,
	at: number,
	looked: Looked,
): number {
	const seen = reading.seen;
	if (!seen || text[at + 1] !== "{") return -1;
	const numbered = endsOwnNumber(text, at);
	if (numbered) seen.numbered = true;
	looked.ends ??= [new Map(), new Map()];
	looked.quote ??= quotesOf(text);
	const [letters, quotes] = looked.ends;
	const quote = looked.quote[at] ?? text.length;
	if (reading.kept) {
		if (numbered && reading.numbered) return -1;
		// A kept reading looks one way alone, so one memo holds its ends.
		const end = parameterEnd(text, at, reading.quotes, letters);
		if (end >= text.length) return -1;
		if (quote < end) reading.torn = true;
		return end;
	}
	const ends = [
		parameterEnd(text, at, false, letters),
		parameterEnd(text, at, true, quotes),
	];
	if (ends.some((end) => quote < end && end < text.length)) seen.held = true;
	return -1;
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
