/**
 * Where a part of a shell script ends, for the reader in
 * `cloud-shell.ts`: a bracket's, a brace's and a backtick's close, and
 * what bash joins or takes off before it reads on, and where a
 * heredoc's naming and its body end.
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
 * Where the `(` at `open` of a text closes for a reading, which is
 * where {@link closing} has it, as it always was read, unless the
 * reading has each as bash may: ended past a quote or a bracket in
 * a comment, a `$'...'`, a backtick pair or a `${...}`, which
 * closes and opens nothing to bash ({@link commandsEnd}). Says on
 * another reading that it met one bash may end sooner. On a line
 * of commands what is read past either end is a command still, so
 * only a text needs it.
 */
export function closingAs(
	reading: { sooner?: boolean; soon?: boolean },
	s: string,
	open: number,
): number {
	const end = closing(s, open);
	const may = commandsEnd(s, open);
	if (reading.sooner) return may;
	reading.soon ||= may < end;
	return end;
}

/** What a backslash and the character after it are in a `$'...'`. */
const ANSI: Record<string, string | undefined> = {
	n: "\n",
	t: "\t",
	"'": "'",
	'"': '"',
	"\\": "\\",
};

/**
 * The `$'...'` whose first apostrophe is at `open` as bash has it:
 * where it ends, past each apostrophe a backslash stands before,
 * and its text, a backslash's other forms left as written.
 */
export function ansiQuoted(
	s: string,
	open: number,
): { end: number; text: string } {
	const end = endOf(s, open, "'", true);
	const written = s.slice(open + 1, end);
	const text = written.replace(/\\(.)/gs, (all, c) => ANSI[c] ?? all);
	return { end, text };
}

/** A `case` or an `esac` that stands as a word of its own. */
const CASE = /case(?=[ \t\n])/y;
const ESAC = /esac(?![\w-])/y;

/** The `${` of bash 5.3's `${ command; }` or `${| command; }`. */
const BRACED = /\$\{[ \t\n|]/y;

/**
 * Where bash, which reads the inside of the `$(` at `open` as
 * commands, may close it later than {@link closing} does: a `)` in a
 * comment, or after a pattern of a `case`, closes nothing there
 * (measured on bash 5.3). Only a guess at it: any word `case` is
 * taken for one and any `#` after a blank for a comment's, outside a
 * backtick pair and a `${...}` that is no `${ command; }`, whose
 * inside bash reads as commands too, so what lies between the two
 * ends is read beside the rest and never in its place.
 */
export function commandsEnd(s: string, open: number): number {
	let deep = 0;
	const cases: number[] = [];
	for (let i = open; i < s.length; i++) {
		const c = s[i];
		const starts = /[\s;&|(]/.test(s[i - 1] ?? "");
		if (c === "\\") i += 1;
		else if (c === "$" && s[i + 1] === "'") i = endOf(s, i + 1, "'", true);
		else if (c === "'") i = endOf(s, i, "'");
		else if (c === '"') i = endOf(s, i, '"');
		else if (c === "`") i = backtickEnd(s, i);
		else if (c === "$" && s[i + 1] === "{" && !at(BRACED, s, i))
			i = parameterEnd(s, i);
		else if (c === "#" && starts) i = lineEnd(s, i);
		else if (c === "c" && starts && at(CASE, s, i)) cases.push(deep);
		else if (c === "e" && at(ESAC, s, i) && commandStarts(s, i)) cases.pop();
		else if (c === "(") deep += 1;
		else if (c === ")" && cases.at(-1) !== deep) {
			deep -= 1;
			if (deep === 0) return i;
		}
	}
	return s.length;
}

/** Whether a command could start at `i`, where a word after one is its argument. */
function commandStarts(s: string, i: number): boolean {
	let before = i - 1;
	while (s[before] === " " || s[before] === "\t") before -= 1;
	return ";&|\n(".includes(s[before] ?? ";");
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

/**
 * Runners that take a command as one quoted word and run it: `watch
 * 'gcloud ...'`, `parallel`, `su -c`, `flock`, `script -c`, `entr`,
 * `nix-shell --run`, and `ssh host '...'`, which runs it on another of
 * the person's machines.
 */
export const RUNNERS = new Set([
	"ssh",
	"watch",
	"parallel",
	"su",
	"runuser",
	"flock",
	"script",
	"entr",
	"nix-shell",
]);

/**
 * Where a heredoc is named: a dash that strips tabs, then its name,
 * which quotes and backslashes may hold in any mixture.
 */
const HEREDOC =
	/<<(-?)[ \t]*((?:'[^'\n]*'|"[^"\n]*"|\\[^\n]|[^\s'"\\<>;&|()])+)/y;

/** How a heredoc is named, and how much of the text names it. */
export interface HeredocNaming {
	readonly length: number;
	/** The line that ends its body: the name without its quoting. */
	readonly name: string;
	readonly stripTabs: boolean;
	/** Whether any of the name is quoted, so its body stands as written. */
	readonly asWritten: boolean;
	/** Whether bash may name it otherwise ({@link NAMED_OTHERWISE}). */
	readonly unsure?: boolean;
}

/**
 * What bash reads into a heredoc's name otherwise than it is read
 * here: a `${`, a `$[` or a backtick pair may hold a blank and
 * quotes that stay, and a dollar before a quote goes with it. A
 * `$(` ends the name read here, and bash 5.3 looks for it as it
 * writes the command out again, not as it stands (measured:
 * `cat <<$( a` over a line `)` wants a line `$(a)`). Where the body
 * then ends isn't known.
 */
const NAMED_OTHERWISE = /\$[{['"]|`/;

/**
 * Where main named a heredoc: its name whole in one pair of quotes
 * or in none, and no further.
 */
const HEREDOC_AS_MAIN = /<<(-?)[ \t]*(['"]?)([^\s'"<>;&|()]+)\2/y;

/**
 * The heredoc `text` names at `at`, where it names one; `asMain`, the
 * one main took it to name, whose body it read once, as written.
 */
export function heredocNamed(
	text: string,
	at: number,
	asMain = false,
): HeredocNaming | undefined {
	if (asMain) {
		HEREDOC_AS_MAIN.lastIndex = at;
		const found = HEREDOC_AS_MAIN.exec(text);
		if (found === null) return undefined;
		return {
			length: found[0].length,
			name: found[3] ?? "",
			stripTabs: found[1] === "-",
			asWritten: true,
		};
	}
	HEREDOC.lastIndex = at;
	const found = HEREDOC.exec(text);
	if (found === null) return undefined;
	const word = found[2] ?? "";
	const name = word.replace(/'([^']*)'|"([^"]*)"|\\(.)/g, "$1$2$3");
	const past = text[at + found[0].length];
	const unsure = past === "(" || NAMED_OTHERWISE.test(word);
	return {
		length: found[0].length,
		name,
		stripTabs: found[1] === "-",
		asWritten: name !== word,
		unsure,
	};
}

/** A line a lone backslash ends, which bash joins to the next. */
export const JOINED = /(?:^|[^\\])(?:\\\\)*\\$/;

/**
 * The lines of the body of `heredoc`, which starts at `at` of
 * `script`, to the one that is its name, and where the script goes
 * on. Under an unquoted name bash first joins a line a lone
 * backslash ends to the next, and looks for the name, and for the
 * tabs a dash strips, in the line so joined (measured on bash 5.3:
 * `x \` above the name's line ends no body, and `EO\` above `F`
 * ends one). Whether any line was `joined` is said too: main joined
 * none, so it read such a body, and maybe its end, otherwise.
 */
export function bodyLines(
	script: string,
	at: number,
	heredoc: Pick<HeredocNaming, "name" | "stripTabs" | "asWritten">,
): { readonly lines: string[]; readonly end: number; joined: boolean } {
	const lines: string[] = [];
	let joined = false;
	let end = at;
	const next = () => {
		const stop = script.indexOf("\n", end);
		const line = script.slice(end, stop < 0 ? script.length : stop);
		end = (stop < 0 ? script.length : stop) + 1;
		return line;
	};
	while (end < script.length) {
		const parts = [next()];
		// Each part alone: what is joined ends in no lone backslash.
		while (!heredoc.asWritten && end < script.length) {
			const last = parts.at(-1) ?? "";
			if (!JOINED.test(last)) break;
			parts[parts.length - 1] = last.slice(0, -1);
			parts.push(next());
		}
		const line = parts.join("");
		joined ||= parts.length > 1;
		const bare = heredoc.stripTabs ? line.replace(/^\t+/, "") : line;
		if (bare === heredoc.name) break;
		lines.push(bare);
	}
	return { lines, end, joined };
}
