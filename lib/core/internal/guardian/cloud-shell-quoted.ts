/**
 * Which quote holds each place of a word bash expands, such as a
 * default's text: a `<(...)` is a file only where none does, and
 * between quotes it is letters, whatever stands past it.
 */

import { closing, pastJoins } from "./cloud-shell-ends.ts";

/** No quote holds the place, a double quote does, or a single one. */
export type Held = 0 | 1 | 2;

/**
 * What holds each place of `text`. A `$(...)` is passed whole, its
 * quotes being its own, and takes what held the place it opens at.
 */
export function quoted(text: string, asBash?: boolean): Held[] {
	const held: Held[] = new Array<Held>(text.length).fill(0);
	let double = false;
	// A `$'...'` keeps a backslash's meaning; a `'...'` has none.
	let single: "plain" | "ansi" | undefined;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		held[i] = single ? 2 : double ? 1 : 0;
		if (single) {
			if (c === "'") single = undefined;
			else if (c === "\\" && single === "ansi") i += 1;
		} else if (c === "\\") i += 1;
		else if (c === '"') double = !double;
		else if (c === "$" && text[pastJoins(text, i + 1)] === "(") {
			const end = closing(text, pastJoins(text, i + 1), asBash);
			held.fill(double ? 1 : 0, i, end + 1);
			i = end;
		} else if (!double && c === "'") single = "plain";
		else if (!double && c === "$" && text[i + 1] === "'") {
			single = "ansi";
			i += 1;
		}
	}
	return held;
}

/**
 * Where the `(` of a `<(` or a `>(` at `at` stands, bash making a
 * file of it: -1 where a quote holds it, or it opens none.
 */
export function fileAt(
	held: Held[] | undefined,
	text: string,
	at: number,
): number {
	if (held?.[at] !== 0 || !/[<>]/.test(text[at] ?? "")) return -1;
	const open = pastJoins(text, at + 1);
	return text[open] === "(" ? open : -1;
}

/**
 * Where the reading goes on from a `$` at `at` whose `$(...)`, if it
 * opens one, ends at `end`: past it, or through it letter by letter
 * where a single quote holds the `$`, since one of its own quotes
 * may be the one that ends that.
 */
export function onFrom(
	held: Held[] | undefined,
	at: number,
	end: number | undefined,
): number {
	return held?.[at] === 2 ? at : (end ?? at);
}
