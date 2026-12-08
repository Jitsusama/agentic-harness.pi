/**
 * Where a part of a shell script ends, for the reader in
 * `cloud-shell.ts`: a bracket's, a brace's, a backtick's and a
 * quote's close, what bash joins or takes off before it reads on,
 * where a heredoc's naming and its body end, and what a `$'...'` is
 * for bash.
 */

import { ansiDecoded } from "../../../internal/pineapple/ansi-escapes.ts";
import type { Reading } from "./cloud-shell-beside.ts";

/** The most looked through past brackets' ends in one reading. */
const MOST_HELD = 100_000;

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
 * {@link closing}'s end for a reading that ends a bracket where bash
 * may end it sooner ({@link commandsEnd}): the script's end where
 * bash's end comes first, which is all such a reading asks of it. A
 * comment's bracket closes nothing to `closing`, so each bracket of
 * a script of them would be walked to the script's end: here both
 * ends are looked for in a stretch of the script twice as long each
 * time, so neither is walked much past the nearer of the two.
 */
export function closingSoon(s: string, open: number, asBash = false): number {
	for (let size = 256; open + size < s.length; size *= 2) {
		const part = s.slice(0, open + size);
		const shut = closing(part, open, asBash);
		if (shut < part.length) return shut;
		if (commandsEnd(part, open, asBash) < part.length) return s.length;
	}
	return closing(s, open, asBash);
}

/** A `case` or an `esac` that stands as a word of its own. */
const CASE = /case(?=[ \t\n])/y;
const ESAC = /esac(?![\w-])/y;

/** The `${` of bash 5.3's `${ command; }` or `${| command; }`. */
const BRACED = /\$\{[ \t\n|]/y;

/**
 * Where bash, which reads the inside of the `$(` at `open` as
 * commands, may close it later than {@link closing} does: a `)` in a
 * comment, in a heredoc's body or after a pattern of a `case`,
 * closes nothing there, and neither does a quote in the first two
 * (measured on bash 5.3). Only a guess at it: any word `case` is
 * taken for one and any `#` after a blank for a comment's, outside a
 * backtick pair and a `${...}` that is no `${ command; }`, whose
 * inside bash reads as commands too, so what lies between the two
 * ends is read beside the rest and never in its place. With
 * `asBash`, a `$'...'` and a `$$` are as {@link closing} has them.
 * With `whole`, a `${ command; }` is stepped over as any `${...}`
 * is and a heredoc's body is walked as commands, which is how far
 * main's walk went.
 */
export function commandsEnd(
	s: string,
	open: number,
	asBash = false,
	whole = false,
): number {
	let deep = 0;
	const cases: number[] = [];
	// The heredocs the line names, whose bodies stand below it.
	let named: HeredocNaming[] = [];
	for (let i = open; i < s.length; i++) {
		const c = s[i];
		const starts = /[\s;&|(]/.test(s[i - 1] ?? "");
		if (c === "\n") {
			let below = i + 1;
			for (const one of named) below = bodyLines(s, below, one).end;
			named = [];
			i = below - 1;
		} else if (!whole && c === "<" && s[i + 1] === "<") {
			const one = heredocNamed(s, i);
			if (one) named.push(one);
			i += 1;
		} else if (c === "\\") i += 1;
		else if (asBash && c === "$" && s[i + 1] === "$") i += 1;
		else if (asBash && c === "$" && s[i + 1] === "'")
			i = endOf(s, i + 1, "'", true);
		else if (c === "'") i = endOf(s, i, "'");
		else if (c === '"') i = endOf(s, i, '"');
		else if (c === "`") i = backtickEnd(s, i);
		else if (c === "$" && s[i + 1] === "{" && (whole || !at(BRACED, s, i)))
			i = parameterEnd(s, i);
		else if (c === "#" && starts) i = lineEnd(s, i) - 1;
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

/**
 * Where bash may end the bracket at `open` of `text`, {@link closing}
 * ending it at `shut`: looked for past `shut` {@link MOST_HELD} far
 * in all, a `reading` through, as each may be held to the text's end.
 */
export function mayEnd(
	reading: Reading,
	text: string,
	open: number,
	shut: number,
): number {
	const held = reading.held ?? 0;
	const most = held < MOST_HELD ? text : text.slice(0, shut);
	const may = commandsEnd(most, open, reading.asBash);
	if (may > shut) reading.held = held + may - shut;
	return may;
}

/**
 * Where the bracket at `open` of a line of commands ends, the word
 * it stands in going on past it: where {@link closing} ends it, as
 * main did, in each reading made first and in one read `alone`, as
 * main's is. Where bash may end it sooner or later
 * ({@link commandsEnd}) that is said of `reading`, and the reading
 * made for it ends it there: the one that ends each `sooner`, or
 * the one that holds each farther, which is not held `less`.
 */
export function bracketEnd(
	text: string,
	open: number,
	reading: Reading,
	alone: boolean,
): number {
	const { asBash, sooner } = reading;
	const shut = closing(text, open, asBash);
	const may = mayEnd(reading, text, open, shut);
	if (may < shut) reading.soon = true;
	if (may < shut) return sooner ? may : shut;
	if (may > shut) reading.more = true;
	if (may > shut) reading.guessed = true;
	return reading.less || alone ? shut : may;
}

/**
 * What a backslash before `next` leaves inside double quotes: `next`
 * alone, or as bash has it, which keeps the backslash before all but
 * these.
 */
export function backslashed(next: string, asBash?: boolean): string {
	return !asBash || '$`"\\'.includes(next) ? next : `\\${next}`;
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
 * end when no `}` closes it. With `known`, which is of this text so
 * read and of no other, the end of each `${` passed on the way is
 * kept there, and one kept is passed whole: a walk from one of them
 * goes as this one went from there, so each is looked through once
 * however many are asked of.
 */
export function parameterEnd(
	s: string,
	open: number,
	quotes = true,
	known?: Map<number, number>,
): number {
	const kept = known?.get(open);
	if (kept !== undefined) return kept;
	let deep = 0;
	const opened: number[] = [];
	for (let i = open; i < s.length; i++) {
		const c = s[i];
		const ansi = c === "$" && s[i + 1] === "'";
		if (c === "\\") i += 1;
		else if (quotes && (ansi || c === "'" || c === '"')) {
			const end = ansi ? endOf(s, i + 1, "'", true) : endOf(s, i, c);
			if (end < s.length) i = end;
		} else if (c === "$" && s[i + 1] === "{") {
			const end = known?.get(i);
			if (end === undefined) {
				deep += 1;
				opened.push(i);
			} else i = end;
		} else if (c === "}") {
			deep -= 1;
			const inner = opened.pop();
			if (inner !== undefined) known?.set(inner, i);
			if (deep === 0) return i;
		}
	}
	for (const inner of opened) known?.set(inner, s.length);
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
 * What `word` is, hard before a redirection or a here-document
 * whose mark opens with `op`: `gone` where it names the descriptor
 * the mark moves and is no word of its command in any shell, as
 * the `2` of `2>&1` is; `kept` where it is a word in every one;
 * and `either` where shells part, so the command is read both
 * with it and without. Bash gives the descriptor it opens to a
 * `{name}` or a `{name[element]}` and hands on a number too wide
 * for one; a shell without that hands the braces on, and dash a
 * number of two digits, as zsh does; zsh takes braces around
 * digits or a letter past ASCII too. So `kubectl {fd}>log delete`
 * deletes in bash, and is read so beside the reading that takes
 * `{fd}` for what kubectl is asked, whatever else either shell
 * does with the text: a `$'...'` is bash's in a shell that has no
 * `{fd}`.
 *
 * Before `&>` and `&>>` bash names no descriptor, so a number or
 * braces there are its command's word; busybox's ash takes a
 * number there for one, and zsh one digit or braces, so each is
 * read both ways, one digit too. `quoted` says only that
 * some letter of the word was, and an element may hold quotes,
 * as `{a["0"]}` and `{a[""]}` do: braces with an element are
 * read both ways though bash keeps some, as `{a[0][1]}` and
 * `"{a[0]}"`, and a bare name in quotes, or an element of
 * nothing outside them, is a word, as bash has it.
 */
export function descriptor(
	word: string,
	quoted: boolean,
	op: string,
): "gone" | "kept" | "either" {
	if (/^\d+$/.test(word)) {
		if (quoted) return "kept";
		return word.length === 1 && op !== "&" ? "gone" : "either";
	}
	const named = /^\{[\p{L}\p{N}_]+(\[.*\])?\}$/su.exec(word);
	if (!named) return "kept";
	const [, element] = named;
	const bare = element === undefined;
	const taken = bare ? !quoted : element !== "[]" || quoted;
	return taken ? "either" : "kept";
}

/**
 * The character before `at` of `s`, back past each line a lone
 * backslash ends there, which bash joins to the next.
 */
export function beforeJoins(s: string, at: number): string {
	let i = at - 1;
	while (s[i] === "\n" && s[i - 1] === "\\") i -= 2;
	return s[i] ?? " ";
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
 * which quotes and backslashes may hold in any mixture. Bash joins
 * a line a lone backslash ends to the next before it reads either,
 * so the name may stand on a line below, or on two.
 */
const HEREDOC =
	/<<(-?)(?:[ \t]|\\\n)*((?:(?:\\\n)*(?:'[^'\n]*'|"[^"\n]*"|`[^`\n]*`|\\[^\n]|[^\s'"\\<>;&|()]))+)/y;

/**
 * How main named one, with no line joined and no backtick pair taken
 * whole: where a backslash ends the line before the name it named
 * none, and read on as the command's words.
 */
const HEREDOC_UNJOINED =
	/<<(-?)[ \t]*((?:'[^'\n]*'|"[^"\n]*"|\\[^\n]|[^\s'"\\<>;&|()])+)/y;

/**
 * Whether a backslash ends a line of `script` that holds a `<<`: a
 * heredoc's name may be joined to the line below. Each line is looked
 * at once, so a long one of `<` costs its length and not its square.
 */
export function mayJoin(script: string): boolean {
	let at = script.indexOf("\\\n");
	for (; at >= 0; at = script.indexOf("\\\n", at + 1)) {
		const line = script.slice(script.lastIndexOf("\n", at) + 1, at);
		if (line.includes("<<")) return true;
	}
	return false;
}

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
 * one main took it to name, whose body it read once, as written;
 * `unjoined`, with no line joined to the next before it is named.
 */
export function heredocNamed(
	text: string,
	at: number,
	asMain = false,
	unjoined = false,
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
	const names = unjoined ? HEREDOC_UNJOINED : HEREDOC;
	names.lastIndex = at;
	const found = names.exec(text);
	if (found === null) return undefined;
	const word = (found[2] ?? "").replace(/\\\n/g, "");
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
