/**
 * Where a part of a shell script ends, for the reader in
 * `cloud-shell.ts`: a bracket's, a brace's, a backtick's and a
 * quote's close, and what a `$'...'` is for bash.
 */

import { ansiDecoded } from "../../../internal/pineapple/ansi-escapes.ts";

/**
 * Where the `)` that closes the `(` at `open` is, past nested pairs and
 * quotes; the script's end when none does. With `asBash`, a `$'...'`
 * is a quote that ends where bash ends it; a `$$` starts none.
 */
export function closing(s: string, open: number, asBash = false): number {
	let deep = 0;
	for (let i = open; i < s.length; i++) {
		const c = s[i];
		if (c === "\\") i += 1;
		else if (c === "$" && s[i + 1] === "$") i += 1;
		else if (asBash && c === "$" && s[i + 1] === "'")
			i = endOf(s, i + 1, "'", true);
		else if (c === "'") i = endOf(s, i, "'");
		else if (c === '"') i = endOf(s, i, '"');
		else if (c === "(") deep += 1;
		else if (c === ")") {
			deep -= 1;
			if (deep === 0) return i;
		}
	}
	return s.length;
}

/**
 * Where the `}` that closes the `${` at `open` is, past the ones
 * inside it, escapes and, where `quotes` are read, each quote that
 * closes: `'...'`, `"..."` and `$'...'`. A quote nothing closes is
 * a character, as an apostrophe is in a heredoc's body. The script's
 * end when no `}` closes it.
 */
export function parameterEnd(s: string, open: number, quotes = true): number {
	let deep = 0;
	for (let i = open; i < s.length; i++) {
		const c = s[i];
		const ansi = c === "$" && s[i + 1] === "'";
		if (c === "\\") i += 1;
		else if (quotes && (ansi || c === "'" || c === '"')) {
			const end = ansi ? endOf(s, i + 1, "'", true) : endOf(s, i, c);
			if (end < s.length) i = end;
		} else if (c === "$" && s[i + 1] === "{") deep += 1;
		else if (c === "}") {
			deep -= 1;
			if (deep === 0) return i;
		}
	}
	return s.length;
}

/** Where the backtick that closes the one at `open` is. */
export function backtickEnd(s: string, open: number): number {
	return endOf(s, open, "`");
}

/** Where the `quote` that closes the one at `open` is, past escapes. */
export function endOf(
	s: string,
	open: number,
	quote: string,
	escapes = quote !== "'",
): number {
	for (let i = open + 1; i < s.length; i++) {
		if (s[i] === "\\" && escapes) i += 1;
		else if (s[i] === quote) return i;
	}
	return s.length;
}

/**
 * The `$'...'` whose first apostrophe is at `open` as bash has it:
 * where it ends, past each apostrophe a backslash stands before,
 * and its text, each backslash's form read as bash reads it.
 */
export function dollarQuote(
	s: string,
	open: number,
): { end: number; text: string } {
	const end = endOf(s, open, "'", true);
	return { end, text: ansiDecoded(s.slice(open + 1, end)) };
}
