/**
 * Where a part of a shell script ends, for the reader in
 * `cloud-shell.ts`: a bracket's, a brace's and a backtick's close, and
 * what bash joins or takes off before it reads on.
 */

/** A `case WORD in` at a word's start: its patterns end in a `)` that closes nothing. */
const CASE = /case[ \t]+[^\n;]*?[ \t]in(?=[ \t\n])/y;

/** The `esac` that ends one. */
const ESAC = /esac(?![\w-])/y;

/**
 * Where the `)` that closes the `(` at `open` is, past nested pairs,
 * quotes, a comment to its line's end and the `)` after each pattern
 * of a `case`; the script's end when none does. Bash reads what is
 * inside as commands, so a `)` in a comment or after a pattern closes
 * nothing (measured on bash 5.3). Where a word only looks like a
 * `case`, the end found is later than bash's, never sooner.
 */
export function closing(s: string, open: number): number {
	let deep = 0;
	const cases: number[] = [];
	for (let i = open; i < s.length; i++) {
		const c = s[i];
		const starts = /[\s;&|(]/.test(s[i - 1] ?? "");
		if (c === "\\") i += 1;
		else if (c === "'") i = endOf(s, i, "'");
		else if (c === '"') i = endOf(s, i, '"');
		else if (c === "#" && starts) i = lineEnd(s, i);
		else if (c === "c" && starts && at(CASE, s, i)) cases.push(deep);
		else if (c === "e" && starts && at(ESAC, s, i)) cases.pop();
		else if (c === "(") deep += 1;
		else if (c === ")" && cases.at(-1) !== deep) {
			deep -= 1;
			if (deep === 0) return i;
		}
	}
	return s.length;
}

/** Whether `pattern`, a sticky one, matches `s` at `i`. */
function at(pattern: RegExp, s: string, i: number): boolean {
	pattern.lastIndex = i;
	return pattern.test(s);
}

/** Where the line `i` stands in ends: its newline, or the script's end. */
function lineEnd(s: string, i: number): number {
	const end = s.indexOf("\n", i);
	return end < 0 ? s.length : end;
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
