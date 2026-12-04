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
 * - Inside backticks, a word's own backtick and backslash are escaped.
 * - A `<<` in `((` whose name ends no later line is a shift, as in
 *   `$((1 << 4))`, and names no heredoc.
 *
 * A number the script was handed no word for is nothing, or an empty
 * word where quotes hug it. `shift`, `${1:-x}`, arrays and a
 * function's own words aren't read.
 */

import { heredocNamed, parameterEnd } from "./cloud-shell.ts";

/** How long a script may be, once its words are filled in. */
export const MOST_HANDED = 1_000_000;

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
	/(?:^|[;&|(){}]|\b(?:then|do|else|elif|if|while|until|export|local|declare|readonly|typeset)\b(?:[ \t]+-\w+)*)[ \t]*(?:[A-Za-z_]\w*=[^\s;&|()]*[ \t]+)*[A-Za-z_]\w*=$/;

/** How much of a line is read back to tell whether a variable is set. */
const MOST_SET_BACK = 400;

/**
 * `text` as it reads when run with `words`. With none it stands,
 * since `"$@"` in a function is the function's. Nothing where the
 * words make it longer than {@link MOST_HANDED}, or it nests
 * commands in quoted strings deeper than {@link MOST_NESTED}.
 */
export function handed(
	text: string,
	words: readonly string[],
): string | undefined {
	if (words.length === 0) return text;
	try {
		return new Filler(text, words).filled();
	} catch (error) {
		if (error instanceof TooDeep) return undefined;
		throw error;
	}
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
	private readonly waiting: Waiting[] = [];
	private readonly text: string;
	private readonly words: readonly string[];

	constructor(text: string, words: readonly string[]) {
		this.text = text;
		this.words = words;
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

	/** The words `which` names: all of them, or the one of its number. */
	private named(which: string): readonly string[] {
		if (which === "@" || which === "*") return this.words;
		return [this.words[Number(which) - 1] ?? ""];
	}

	/** Whether the line so far ends where a variable is being set. */
	private sets(): boolean {
		const from = this.text.lastIndexOf("\n", this.at - 1) + 1;
		const cut = from < this.at - MOST_SET_BACK;
		const line = this.text.slice(cut ? this.at - MOST_SET_BACK : from, this.at);
		// A line cut short begins mid-command, where nothing is set.
		return SETS.test(cut ? `'${line}` : line);
	}

	/** Words in quotes of their own, as the text here takes them. */
	private said(words: readonly string[]): string {
		const said = words.map(quoted).join(" ");
		// Backticks end at a backtick whatever quotes it stands in.
		return this.ticked > 0 ? said.replace(/[\\`]/g, "\\$&") : said;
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
				this.copyThrough("\n", 0);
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
	 * Whether the `<<` here is a shift: inside `((` on its line, with
	 * a name that ends no later line. A heredoc no line ends runs to
	 * the file's end, as the shell reads it.
	 */
	private shifts(found: Waiting): boolean {
		const from = this.text.lastIndexOf("\n", this.at) + 1;
		const line = this.text.slice(from, this.at);
		if (line.split("((").length <= line.split("))").length) return false;
		this.lines ??= lastLines(this.text);
		const lines = found.stripTabs ? this.lines.untabbed : this.lines.whole;
		return (lines.get(found.name) ?? -1) <= this.at;
	}

	/** The bodies of the heredocs named on the line that ends here. */
	private heredocBodies(): void {
		this.copy(1);
		for (const heredoc of this.waiting.splice(0)) {
			while (this.more()) {
				const end = this.text.indexOf("\n", this.at);
				const line = this.text.slice(this.at, end < 0 ? undefined : end);
				const ends =
					(heredoc.stripTabs ? line.replace(/^\t+/, "") : line) ===
					heredoc.name;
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
