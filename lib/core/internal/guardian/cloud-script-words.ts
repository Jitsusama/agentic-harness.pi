/**
 * A shell script's text as it reads when run with words: each `$1`
 * to `$9`, `$@` and `$*`, braced or not, filled by the quoting it
 * stands in, as the shell fills it.
 *
 * - In single quotes, a `$'...'` string, a comment or a heredoc whose
 *   name is quoted, nothing is filled.
 * - Where the quotes hug it, as `"$1"` and `"$@"` do, each word stays
 *   one word, and `"$*"` is all of them as one.
 * - Bare, a word is split where it holds a space, as the shell splits
 *   it, so a command handed as one word is read as a command.
 * - Inside a longer double-quoted string, or a heredoc's body, the
 *   words are pasted as text, with no quote of their own.
 * - Straight after `NAME=` where a command begins, the words are one
 *   value; after a program's name they are words, as `env` takes them.
 *   A line cut short, or joined to the one before, sets nothing.
 * - Inside backticks, a word's own backtick is escaped, and a
 *   backslash the shell would take off there.
 * - A `<<` in arithmetic whose name ends no later line is a shift,
 *   as in `$((1 << 4))`, and names no heredoc.
 *
 * A number the script was handed no word for is nothing, or an empty
 * word where quotes hug it. `shift`, `${1:-x}`, arrays and a
 * function's own words aren't read.
 */

import { type ReadBudget, spend } from "./cloud-shell.ts";
import { heredocNamed, JOINED, parameterEnd } from "./cloud-shell-ends.ts";

/** How long a script may be, once its words are filled in. */
export const MOST_HANDED = 1_000_000;

/** What stands for joined lines no name starts with: a name holds no newline. */
const NEVER = "\n";

/** How deep commands inside quoted strings are followed. */
export const MOST_NESTED = 32;

/** Thrown where a script nests deeper than {@link MOST_NESTED}. */
class TooDeep extends Error {}

/** A word the shell reads the same bare as quoted. */
const PLAIN = /^[\w./:=@%+,~-]+$/;

/** A positional parameter, where the text stands at one. */
const PARAMETER = /\$(?:([@*1-9])|\{([@*1-9])\})/y;

/** A positional parameter that double quotes hug. */
const HUGGED = /"\$(?:([@*1-9])|\{([@*1-9])\})"/y;

/**
 * A line so far that ends where a variable is being set: where a
 * command begins, past other settings or a word that declares them.
 */
const SETS =
	/(?:^|[;&|(]|\{[ \t]|(?:^|[\s;&|(])(?:then|do|else|elif|if|while|until|export|local|declare|readonly|typeset)(?:[ \t]+-\w+)*[ \t])[ \t]*(?:[A-Za-z_]\w*=[^\s;&|()]*[ \t]+)*[A-Za-z_]\w*=$/;

/**
 * A line with each bracketed part taken for one word, so a `)` that
 * ends `$(...)` begins no command. One that closes nothing on the
 * line, or a part where a command would begin, ends a `case` pattern
 * and is taken for a `;`: a command begins past it.
 */
function flat(line: string): string {
	const out: string[] = [];
	const open: number[] = [];
	for (const c of line) {
		if (c === "(") open.push(out.length);
		if (c !== ")") {
			out.push(c);
			continue;
		}
		const from = open.pop();
		if (from === undefined) {
			out.push(";");
			continue;
		}
		let before = from - 1;
		while (out[before] === " " || out[before] === "\t") before -= 1;
		out.length = from;
		out.push(before < 0 || out[before] === ";" ? ";" : "_");
	}
	return out.join("");
}

/** How much of a line is read back to tell whether a variable is set. */
const MOST_SET_BACK = 400;

/**
 * `text` as it reads when run with `words`. With none it stands,
 * since `"$@"` in a function is the function's. Nothing where the
 * words make it longer than {@link MOST_HANDED}, or it nests
 * commands in quoted strings deeper than {@link MOST_NESTED}. Each
 * line read back to tell whether a variable is set there is paid
 * for from `budget`, since a file may be all such lines.
 */
export function handed(
	text: string,
	words: readonly string[],
	budget?: ReadBudget,
): string | undefined {
	if (words.length === 0) return text;
	try {
		return new Filler(text, words, budget).filled();
	} catch (error) {
		if (error instanceof TooDeep) return undefined;
		throw error;
	}
}

/** A positional parameter, wherever a word holds one. */
const PARAMETERS = /\$(?:([@*1-9])|\{([@*1-9])\})/g;

/** A run's words as the shell splits them where no quotes hold them. */
export interface SplitWords {
	/** What each word is split into, in the words' order. */
	readonly each: readonly (readonly string[])[];
	/** All they are split into, one after another. */
	readonly all: readonly string[];
}

/** `words`, each split at its spaces ({@link SplitWords}). */
export function splitWords(words: readonly string[]): SplitWords {
	const each = words.map((word) =>
		word.split(/\s+/).filter((one) => one !== ""),
	);
	return { each, all: each.flat() };
}

/**
 * Whether `made` are the words a file's text hands a run as `args`
 * where the file is run with the words `split`: each parameter
 * filled and split at its spaces, as the shell does one no quotes
 * hold. Quotes aren't told here, so a word they hold that is empty
 * or holds a space is told as other words than the shell hands on,
 * and `made`, read from the text as filled, are then not these. It
 * reads no further than the first word that differs, so it does no
 * more than `args` and `made` are long.
 */
export function handsOn(
	args: readonly string[],
	split: SplitWords,
	made: readonly string[],
): boolean {
	let at = 0;
	let word = "";
	const ends = (): boolean => {
		if (made[at] !== word) return false;
		at += 1;
		word = "";
		return true;
	};
	for (const arg of args) {
		let from = 0;
		for (const found of arg.matchAll(PARAMETERS)) {
			word += arg.slice(from, found.index);
			from = found.index + found[0].length;
			const which = found[1] ?? found[2] ?? "";
			const named =
				which === "@" || which === "*"
					? split.all
					: (split.each[Number(which) - 1] ?? []);
			// The first joins the word before it; each other starts one.
			let first = true;
			for (const one of named) {
				if (!first && !ends()) return false;
				word += one;
				first = false;
			}
		}
		word += arg.slice(from);
		// A word its parameters leave nothing of is no word at all.
		if (from > 0 && word === "") continue;
		if (!ends()) return false;
	}
	return at === made.length;
}

/** Where each line of `text` last starts, whole and past its tabs. */
function lastLines(text: string): Record<"whole" | "untabbed", LastLines> {
	const whole = new Map<string, number>();
	const untabbed = new Map<string, number>();
	let at = 0;
	for (const line of text.split("\n")) {
		whole.set(line, at);
		untabbed.set(line.replace(/^\t+/, ""), at);
		at += line.length + 1;
	}
	return { whole, untabbed };
}

/** Where a line last starts, by its text. */
type LastLines = ReadonlyMap<string, number>;

/** A stretch of text inside arithmetic, from its start to its end. */
interface Sum {
	readonly from: number;
	readonly to: number;
}

/**
 * Where `text` is inside arithmetic, `$((...))`, `((...))` where a
 * command begins, or `$[...]`: each outermost stretch, in order, the
 * last to the text's end where nothing closes it. Quotes, comments
 * and brackets are counted near enough as the shell counts them; a
 * heredoc's body is read as script, so a quote in one may hide what
 * follows.
 */
function sums(text: string): readonly Sum[] {
	const found: Sum[] = [];
	const open: { kind: string; quoted: boolean }[] = [];
	let base = false;
	let summing = 0;
	let from = 0;
	const opens = (kind: string, at: number): void => {
		if (kind !== "(" && summing++ === 0) from = at;
		open.push({ kind, quoted: false });
	};
	const closes = (to: number): void => {
		if (open.pop()?.kind !== "(" && --summing === 0) found.push({ from, to });
	};
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		const top = open.at(-1);
		const held: boolean = top?.quoted ?? base;
		const plain = !held && (top === undefined || top.kind === "(");
		if (c === "\\") i += 1;
		else if (c === '"' && top) top.quoted = !held;
		else if (c === '"') base = !held;
		else if (c === "'" && !held) i = ahead(text, "'", i + 1);
		else if (c === "#" && plain && /^$|[\s;&|()]/.test(text[i - 1] ?? ""))
			i = ahead(text, "\n", i) - 1;
		else if (c === "$" && text[i + 1] === "[") opens("[", i++);
		else if (c === "$" && text[i + 1] === "(") {
			const sum = text[i + 2] === "(";
			opens(sum ? "((" : "(", i);
			i += sum ? 2 : 1;
		} else if (c === "(" && !held) {
			const begins = /^$|[\s;&|]/.test(text[i - 1] ?? "");
			const sum = plain && begins && text[i + 1] === "(";
			opens(sum ? "((" : "(", i);
			if (sum) i += 1;
		} else if (c === ")" && !held && top?.kind === "(") closes(i + 1);
		else if (c === ")" && !held && top?.kind === "((") {
			if (text[i + 1] === ")") closes(++i + 1);
		} else if (c === "]" && top?.kind === "[") closes(i + 1);
	}
	if (summing > 0) found.push({ from, to: text.length });
	return found;
}

/** Where `mark` next stands in `text` from `at`, or the text's end. */
function ahead(text: string, mark: string, at: number): number {
	const found = text.indexOf(mark, at);
	return found < 0 ? text.length : found;
}

/** One word in quotes of its own, unless it is plain. */
function quoted(word: string): string {
	return PLAIN.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`;
}

/** A heredoc named on a line, whose body starts at the next. */
interface Waiting {
	readonly name: string;
	readonly stripTabs: boolean;
	/** Its name was quoted, so its body is filled with nothing. */
	readonly asWritten: boolean;
}

/** Walks a script once, copying it out with its words filled in. */
class Filler {
	private readonly out: string[] = [];
	private size = 0;
	private at = 0;
	private nested = 0;
	/** How many backticks the text here is inside. */
	private ticked = 0;
	private lines?: ReturnType<typeof lastLines>;
	private sums?: readonly Sum[];
	/** How many of the sums end before the text here. */
	private summed = 0;
	private readonly waiting: Waiting[] = [];
	private readonly text: string;
	private readonly words: readonly string[];
	private readonly budget: ReadBudget | undefined;

	constructor(text: string, words: readonly string[], budget?: ReadBudget) {
		this.text = text;
		this.words = words;
		this.budget = budget;
	}

	filled(): string | undefined {
		this.bare();
		return this.size > MOST_HANDED ? undefined : this.out.join("");
	}

	private more(): boolean {
		return this.at < this.text.length && this.size <= MOST_HANDED;
	}

	private put(text: string): void {
		this.out.push(text);
		this.size += text.length;
	}

	private copy(count: number): void {
		this.put(this.text.slice(this.at, this.at + count));
		this.at += count;
	}

	/** Copies through the next `mark` after this place, or to the end. */
	private copyThrough(mark: string, keeps: number): void {
		const found = this.text.indexOf(mark, this.at + 1);
		this.copy((found < 0 ? this.text.length : found + keeps) - this.at);
	}

	/** The parameter `pattern` finds here, stepped past, or nothing. */
	private parameter(pattern: RegExp): string | undefined {
		pattern.lastIndex = this.at;
		const found = pattern.exec(this.text);
		if (found === null) return undefined;
		this.at += found[0].length;
		return found[1] ?? found[2];
	}

	/**
	 * The words `which` names: all of them, or the one of its number.
	 * Each is paid for by its length, since it is walked to be put.
	 */
	private named(which: string): readonly string[] {
		const all = which === "@" || which === "*";
		const named = all ? this.words : [this.words[Number(which) - 1] ?? ""];
		for (const word of named) spend(this.budget, word.length + 1);
		return named;
	}

	/**
	 * The line so far, with the lines a backslash joins it to, read back
	 * no further than {@link MOST_SET_BACK}, and whether it is whole or
	 * cut short there.
	 */
	private line(): { readonly text: string; readonly whole: boolean } {
		const from = Math.max(0, this.at - MOST_SET_BACK - 1);
		const back = this.text.slice(from, this.at);
		let end = back.lastIndexOf("\n");
		while (end > 0 && back[end - 1] === "\\")
			end = back.lastIndexOf("\n", end - 1);
		const before = end === 0 && this.text[from - 1] === "\\";
		const cut = (end < 0 || before) && back.length > MOST_SET_BACK;
		return {
			text: back.slice(end + 1).replaceAll("\\\n", ""),
			whole: !cut,
		};
	}

	/**
	 * Whether a variable may be set just here, so that the line is read
	 * back, and paid for, only where one may: past an `=` whose name
	 * starts a word or follows a bracket's close, or past a line's end
	 * that a backslash joins to this one. `--flag=` sets nothing,
	 * whatever its line holds.
	 */
	private maySet(): boolean {
		const last = this.at - 1;
		if (this.text[last] === "\n") return this.text[last - 1] === "\\";
		if (this.text[last] !== "=") return false;
		let from = last;
		while (/\w/.test(this.text[from - 1] ?? "")) from -= 1;
		const before = this.text[from - 1] ?? "\n";
		if (before === ")") return true;
		return /[\s;&|(]/.test(before);
	}

	/** Whether the line so far ends where a variable is being set. */
	private sets(): boolean {
		if (!this.maySet()) return false;
		const line = this.line();
		spend(this.budget, line.text.length);
		// A line cut short begins mid-command, where nothing is set.
		return line.whole && SETS.test(flat(line.text));
	}

	/** Words in quotes of their own, as the text here takes them. */
	private said(words: readonly string[]): string {
		const said = words.map(quoted).join(" ");
		// Backticks end at a backtick whatever quotes it stands in, and
		// the shell takes a backslash off one, a `$` or a backslash there.
		// The reader takes none off, so no other backslash is doubled.
		return this.ticked > 0 ? said.replace(/\\(?=[\\$`])|`/g, "\\$&") : said;
	}

	/** A comment, as far as its line's end or the backtick that ends it. */
	private comment(): void {
		// Read no further than it ends, so each character is read once.
		let end = this.at;
		while (end < this.text.length && !this.endsComment(this.text[end]))
			end += 1;
		this.copy(end - this.at);
	}

	/** Whether a comment ends at `c`: its line's end, or a backtick in backticks. */
	private endsComment(c: string | undefined): boolean {
		return c === "\n" || (this.ticked > 0 && c === "`");
	}

	/**
	 * Unquoted text, as far as the `until` that closes what opened it
	 * inside a quoted string, or the text's end. Brackets are counted,
	 * so one that closes another inside it ends nothing.
	 */
	private bare(until?: string): void {
		let depth = 0;
		while (this.more()) {
			const here = this.text[this.at] ?? "";
			if (here === until && (depth === 0 || until === "`")) return;
			if (here === "\\") this.copy(2);
			else if (here === "'") this.copyThrough("'", 1);
			else if (here === '"') this.doubleQuoted();
			else if (here === "$") this.bareDollar();
			else if (here === "`") this.inside(1, "`");
			else if (
				here === "#" &&
				/^$|[\s;&|()]/.test(this.text[this.at - 1] ?? "")
			)
				this.comment();
			else if (here === "<" && this.heredocNamed()) continue;
			else if (here === "\n" && this.waiting.length > 0) this.heredocBodies();
			else {
				if (here === "(") depth += 1;
				if (here === ")") depth -= 1;
				this.copy(1);
			}
		}
	}

	/** A command inside `$(` or backticks, with what opens and closes it. */
	private inside(opens: number, until: string): void {
		if (this.nested >= MOST_NESTED) throw new TooDeep();
		this.nested += 1;
		if (until === "`") this.ticked += 1;
		this.copy(opens);
		this.bare(until);
		this.copy(1);
		if (until === "`") this.ticked -= 1;
		this.nested -= 1;
	}

	private bareDollar(): void {
		PARAMETER.lastIndex = this.at;
		if (this.text.startsWith("$'", this.at)) this.ansiQuoted();
		else if (this.text.startsWith("${", this.at) && !PARAMETER.test(this.text))
			this.braced();
		else this.bareParameter(this.sets());
	}

	/**
	 * A `${...}` that is no word of the script's, copied as far as the
	 * `}` the reader ends it at: a `#` or a quote in it starts nothing.
	 */
	private braced(): void {
		this.copy(parameterEnd(this.text, this.at) + 1 - this.at);
	}

	/** A parameter no quotes hold: split at its spaces, or one value set. */
	private bareParameter(sets: boolean): void {
		const which = this.parameter(PARAMETER);
		if (which === undefined) {
			this.copy(1);
			return;
		}
		const named = this.named(which);
		const pieces = sets
			? [named.join(" ")]
			: named.flatMap((word) => word.split(/\s+/)).filter((one) => one !== "");
		this.put(this.said(pieces));
	}

	/** A `$'...'` string, where a backslash keeps a quote from ending it. */
	private ansiQuoted(): void {
		this.copy(2);
		while (this.more()) {
			const here = this.text[this.at];
			this.copy(here === "\\" ? 2 : 1);
			if (here === "'") return;
		}
	}

	private doubleQuoted(): void {
		const sets = this.sets();
		const hugged = this.parameter(HUGGED);
		if (hugged !== undefined) {
			const named = this.named(hugged);
			const one = sets || hugged === "*";
			this.put(this.said(one ? [named.join(" ")] : named));
			return;
		}
		this.copy(1);
		while (this.more()) {
			const here = this.text[this.at];
			if (here === "\\") this.copy(2);
			else if (here === "`") this.inside(1, "`");
			else if (this.text.startsWith("$(", this.at)) this.inside(2, ")");
			else if (here === "$") this.pasted('" "', /[\\"$`]/g);
			else this.copy(1);
			if (here === '"') return;
		}
	}

	/**
	 * A parameter where its words are text and no words of their own:
	 * pasted with what the shell would `read` in them escaped, `"$@"`'s
	 * words `between` one another.
	 */
	private pasted(between: string, read: RegExp): void {
		const which = this.parameter(PARAMETER);
		if (which === undefined) {
			this.copy(1);
			return;
		}
		const words = this.named(which).map((word) => word.replace(read, "\\$&"));
		this.put(words.join(which === "@" ? between : " "));
	}

	/** Notes a heredoc named here, copying its naming, where one is. */
	private heredocNamed(): boolean {
		const found = heredocNamed(this.text, this.at);
		// Three in a row hand a string on, and name no heredoc.
		if (found === undefined || this.text[this.at - 1] === "<") return false;
		if (this.shifts(found)) return false;
		this.waiting.push(found);
		this.copy(found.length);
		return true;
	}

	/**
	 * Whether the `<<` here is a shift: inside arithmetic, with a name
	 * that ends no later line. A heredoc no line ends runs to the
	 * file's end, as the shell reads it.
	 */
	private shifts(found: Waiting): boolean {
		if (!this.summing()) return false;
		this.lines ??= lastLines(this.text);
		const lines = found.stripTabs ? this.lines.untabbed : this.lines.whole;
		return (lines.get(found.name) ?? -1) <= this.at;
	}

	/**
	 * Whether the text here is inside arithmetic: by the brackets of
	 * the whole text, or by those of its own line where a quote
	 * earlier in the text led that count astray.
	 */
	private summing(): boolean {
		this.sums ??= sums(this.text);
		while ((this.sums[this.summed]?.to ?? Number.POSITIVE_INFINITY) <= this.at)
			this.summed += 1;
		if ((this.sums[this.summed]?.from ?? Number.POSITIVE_INFINITY) <= this.at)
			return true;
		const line = this.line().text;
		spend(this.budget, line.length);
		return line.split("((").length > line.split("))").length;
	}

	/**
	 * The bodies of the heredocs named on the line that ends here,
	 * each as far as bash has it: under an unquoted name a line a
	 * lone backslash ends is joined to the next before the name is
	 * looked for. What was joined is kept past its tabs, and only
	 * while the name may still start so, so a body of such lines
	 * costs its length and no more.
	 */
	private heredocBodies(): void {
		this.copy(1);
		for (const heredoc of this.waiting.splice(0)) {
			let joined = "";
			while (this.more()) {
				const end = this.text.indexOf("\n", this.at);
				const line = this.text.slice(this.at, end < 0 ? undefined : end);
				const whole = joined + line;
				const bare = heredoc.stripTabs ? whole.replace(/^\t+/, "") : whole;
				const goes = !heredoc.asWritten && JOINED.test(line);
				const rest = bare.slice(0, -1);
				joined = goes ? (heredoc.name.startsWith(rest) ? rest : NEVER) : "";
				const ends = bare === heredoc.name;
				if (ends || heredoc.asWritten) this.copy(line.length);
				else this.bodyLine(this.at + line.length);
				if (end >= 0) this.copy(1);
				if (ends) break;
			}
		}
	}

	/** One line of a heredoc's body, as far as `end`, its words pasted. */
	private bodyLine(end: number): void {
		while (this.at < end && this.more()) {
			const here = this.text[this.at];
			if (here === "\\") this.copy(Math.min(2, end - this.at));
			else if (here === "$") this.pasted(" ", /[\\$`]/g);
			else this.copy(1);
		}
	}
}
