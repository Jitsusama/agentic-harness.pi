/**
 * Where a part of a shell script ends, for the reader in
 * `cloud-shell.ts`: a bracket's, a brace's and a backtick's close, and
 * what bash joins or takes off before it reads on.
 */

/**
 * Where the `)` that closes the `(` at `open` is, past nested pairs and
 * quotes; the script's end when none does.
 */
export function closing(s: string, open: number): number {
	let deep = 0;
	for (let i = open; i < s.length; i++) {
		const c = s[i];
		if (c === "\\") i += 1;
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

/**
 * Where `s` goes on from `at`, past each line a backslash ends there:
 * bash joins such a line to the next before it reads either.
 */
export function pastJoins(s: string, at: number): number {
	let i = at;
	while (s[i] === "\\" && s[i + 1] === "\n") i += 2;
	return i;
}

/**
 * What a backtick pair runs of its `inside`: bash takes a backslash
 * off a backslash, a `$` and a backtick there, and off a double quote
 * too where the pair stands in double quotes, so one pair holds
 * another.
 */
export function ticked(inside: string, quoted = false): string {
	return inside.replace(quoted ? /\\([\\$`"])/g : /\\([\\$`])/g, "$1");
}

/** Where the backtick that closes the one at `open` is. */
export function backtickEnd(s: string, open: number): number {
	return endOf(s, open, "`");
}

/** Where the `quote` that closes the one at `open` is, past escapes. */
function endOf(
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
