/**
 * What the reader in `cloud-shell.ts` finds beside its own reading of
 * a line: how one call is told from another, where the calls a
 * heredoc's writing shell makes are put among the line's commands, how
 * far a reading beside a text has got, and which braces open and close
 * a group inside a `${ command; }`.
 */

import {
	ansiDecoded,
	ansiDecodedFrom,
} from "../../../internal/pineapple/ansi-escapes.ts";
import { type ReadBudget, spend } from "./cloud-read-budget.ts";
import type { ShellCommand } from "./cloud-shell-hands.ts";

/**
 * One way a script is read: `all` the simple commands it runs, in
 * the order they are found, and those its `own` reading finds
 * alone, with no heredoc's writer and no guess read beside it,
 * which is `all` where there was none. A command read beside may
 * set a variable or move to a folder that no shell does, so what
 * the text's own reading finds is judged alone as well, and
 * nothing read beside it hides a call of its. Where a text read
 * before was said `again`, a command may stand in them many times.
 */
export interface ShellReading {
	readonly all: ShellCommand[];
	readonly own: ShellCommand[];
	readonly again: boolean;
	/** Whether it reads the lines below a name bash may read otherwise. */
	readonly lines?: boolean;
}

/** How one reading takes a quote inside `${...}`, and what it met. */
export interface Reading {
	/** Whether such a quote is read as one. */
	readonly quotes: boolean;
	/** Whether a quote alone kept one from ending sooner, however deep. */
	torn: boolean;
	/** Whether anything was read beside the text's own reading. */
	guessed: boolean;
	/** Whether a text read before was said again as it was read. */
	again: boolean;
	/**
	 * Whether it parted from main's reading: a `${` ended past its
	 * first `}`, a heredoc was named otherwise, or a line of its
	 * body was joined to the next.
	 */
	parted?: boolean;
	/** Whether it reads as main did ({@link shellAsMain}). */
	readonly asMain?: boolean;
	/**
	 * Whether what only bash reads otherwise is read as bash has it:
	 * a `$'...'` and a `$"..."`, not a `$` before a quote. A
	 * `{name}` hard before a redirection is read both ways in every
	 * reading, this one or not ({@link descriptor}).
	 */
	readonly asBash?: boolean;
	/**
	 * Whether it met one of them, however deep, so the reading as
	 * bash has them is owed.
	 */
	met?: boolean;
	/** Whether a `$( )` in a text ends where bash may end it sooner. */
	readonly sooner?: boolean;
	/** Whether it met one bash may end sooner than it was read to. */
	soon?: boolean;
	/** What it read below a name bash may read otherwise, if it does. */
	below?: number;
	/** Whether it met a body below such a name. */
	unsure?: boolean;
	/** How far past brackets' ends it looked for where bash may end them. */
	held?: number;
	/** How much it read, where that is counted: reading the lines below. */
	work?: number;
	/** Whether it joins no line to a heredoc's name, as main did not. */
	readonly unjoined?: boolean;
	/**
	 * Whether a bracket is held only as far as main held one: past a
	 * pattern of a `case` or a comment, each `${...}` passed whole,
	 * and none inside a `${ command; }`.
	 */
	readonly less?: boolean;
	/** Whether it held one farther than that, however deep. */
	more?: boolean;
	/**
	 * Whether a `"` that a `${` holds inside double quotes ends no word
	 * (`heldTo`): each such reading is made beside one that holds none.
	 */
	readonly kept?: boolean;
	/** Whether a `{` after a `$$` opens nothing in it, as in bash. */
	readonly numbered?: boolean;
	/** What each reading of a text says of the `${` in its double quotes. */
	readonly seen?: Seen;
}

/** What the readings of one text have met of the `${` double quotes hold. */
export interface Seen {
	/** Whether one may hold a `"`. */
	held: boolean;
	/** Whether a `$$` stands before one's `{`. */
	numbered: boolean;
}

/**
 * What one reader of a text has looked up of it for the `${` in its
 * double quotes, each once: where the next `"` stands from each
 * place, and where each `${` ends, a quote read as a letter and as
 * one (`parameterEnd`'s `known`).
 */
export interface Looked {
	quote?: Int32Array;
	ends?: readonly [Map<number, number>, Map<number, number>];
}

/** A reading that has met nothing yet. */
export const UNREAD = {
	quotes: true,
	torn: false,
	guessed: false,
	again: false,
};

/** The readings made beside a text's own, where each ends a guess. */
type Kind = "braces" | "bracket" | "joined";

/**
 * How far each kind of reading has got in a text, by depth; and in
 * `read`, where each stretch of it read as a script starts and ends.
 */
type Marks = Record<Kind, number[]> & { read: Map<number, number> };

/**
 * Where a text stands in the one it was cut from, and how far the
 * readings beside that one have got: the commands of a
 * `${ command; }`, what a `$( )` holds past a bracket that closes
 * nothing to bash, and what a `$` a backslash joins to its bracket
 * runs. Each is kept by the depth it was read from and shared by
 * every reader of a part of the text in one reading of it, so no
 * stretch is read beside twice from one depth in that reading,
 * whichever reader comes to it. A reading that ran on over a later
 * one's place leaves that one unmade. A text that is no part of
 * another, as a heredoc's body with its lines joined, a backtick
 * pair's inside or a script a command hands on, is known by its
 * words in `texts`, which the whole script shares: one worded as a
 * text read before is that text, and `kept` holds what it was read
 * as from each depth, which is said again wherever it is met. What
 * isn't said again is read anew, with nothing yet read beside it,
 * since a reading from another depth, or for what a heredoc's
 * writer runs, finds what the first didn't. A command seen to hand
 * no script on is kept in `plain` with what looking cost, since
 * each reader a command is passed up to looks through its words
 * anew; the first reader, with none above it, keeps none. Where it
 * is read
 * `alone`, nothing is read beside a text's own reading at all.
 * `first` is the depth of the reader each command of the script
 * comes to: nought, or one past where a command handed it on.
 */
export interface Past {
	readonly at: number;
	readonly marks: Marks;
	readonly texts: Map<string, Kept>;
	readonly plain: WeakMap<ShellCommand, number>;
	readonly alone: boolean;
	readonly first: number;
	readonly kept?: Kept;
	readonly walked?: boolean;
}

/**
 * What a text that is no part of the script was read as, by the
 * depth it was read from: as a script of its own, with what is read
 * beside that and `alone`, and as what the shell that writes it
 * into a heredoc runs; and what reading it `alone` was `paid`.
 */
interface Kept {
	readonly read: ShellCommand[][];
	readonly alone: ShellCommand[][];
	readonly wrote: ShellCommand[][];
	readonly paid: number[];
}

/** No reading made yet. */
const none = (): Marks => ({
	braces: [],
	bracket: [],
	joined: [],
	read: new Map(),
});

/** How deep scripts within scripts are read before the rest is left. */
export const DEEPEST = 8;

/**
 * What ends a command in a text read flat: all that opens, closes or
 * joins commands, and a `${` with what follows its name. A plain
 * `${NAME}` is a word's part and stays, and a `}` is nothing, as
 * the end of a default is.
 */
const FLAT_ENDS = /\$\{\w+\}|\$\{\w*[^\w}\s]{0,2}|\|\||\|&?|[(){`&;<>]|\}/g;

/** The marks that part two commands wherever they stand. */
const FLAT_PARTS = new Set(["&", ";", "||"]);

/**
 * What one of {@link FLAT_ENDS} is read as: itself, nothing, an end,
 * or with `gaps` a blank where it may stand inside one command, as a
 * bracket, a backtick and a default's opening do. A pipe is an end
 * that marks what follows it as fed, which an `||` is not.
 */
function flatEnd(met: string, gaps: boolean): string {
	if (met === "}") return "";
	if (met.endsWith("}")) return met;
	if (met === "|" || met === "|&") return "\n|";
	return gaps && !FLAT_PARTS.has(met) ? " " : "\n";
}

/**
 * One digit hard before a redirection's mark at a word's start,
 * before a here-string too: the descriptor the mark moves in
 * every shell, and no word of the command.
 */
const FLAT_DIGIT = /(?<![^\s;&|(){}`])\d(?=[<>])/g;

/**
 * What names the descriptor a redirection moves in one shell and
 * is its command's word in another, by kind: a number, of more
 * than one digit or before `&>`, and a `{name}` or a
 * `{name[element]}`. So `gcloud projects {fd}>log delete` deletes
 * in bash, and `kubectl -n {fd}>log delete ns prod` in dash: a
 * text is read with each kind gone and with each left
 * ({@link withoutRedirections}). An element is read no further
 * than 200 letters, so a run of `{a[` that nothing closes is
 * walked once.
 */
const FLAT_EITHER = [
	/(?<![^\s;&|(){}`])\d+(?=[<>]|&>)/g,
	/(?<![^\s;&|(){}`])\{[\p{L}\p{N}_]+(?:\[[^\s;&|()<>`]{0,200}\])?\}(?=[<>]|&>)/gu,
] as const;

/**
 * `text` with each redirection gone with the word it names, and
 * the descriptor before it as each shell has it: one text for
 * every choice of {@link FLAT_EITHER}'s kinds gone, none twice,
 * all gone first.
 */
function withoutRedirections(text: string): string[] {
	const [number, braced] = FLAT_EITHER;
	const bare = text.replace(FLAT_DIGIT, "");
	const ways = [[number, braced], [braced], [number], []].map((kinds) =>
		kinds
			.reduce((left, kind) => left.replace(kind, ""), bare)
			.replace(FLAT_REDIRECTS, " "),
	);
	return [...new Set(ways)];
}

/**
 * A redirection as it stands inside one command: its
 * mark with what joins it, and the word it names, which is no
 * word of the command. Left there, `gsutil
 * >/dev/null rm` had `/dev/null` where its verb is looked for. One
 * that closes, `>&-`, names no word, so what is glued to it is the
 * command's own. A `<<<` is none: the word after it is what a
 * shell is fed, which may be a script.
 */
const FLAT_REDIRECTS =
	/(?:[<>]&-|&?(?<![<>])(?!<<<)[<>]+[&|]?[ \t]*[^\s;&|(){}<>`]*)/g;

/**
 * A redirection that names a word, read wider than
 * {@link FLAT_REDIRECTS} reads one: its number may be a `{name}`,
 * the word it names holds a quoted part, a `${NAME}` and a letter
 * behind a backslash whole, and a `<<<` with its word is one too.
 * `kubectl >"my log" delete` had `log"` where its verb is looked
 * for, and `terraform <<<y destroy` had `y`. A quote left open is
 * a letter of the word, and one that closes is passed once, so no
 * run of quotes is walked again from each.
 */
const FLAT_WHOLE_REDIRECTS =
	/(?:(?<![^\s;&|(){}`])(?:\d+|\{\w+\}))?&?(?<![<>])[<>]+[&|]?[ \t]*(?:"(?:[^"\\]|\\.)*"|'[^']*'|\$\{\w+\}|\\.|[^\s;&|(){}<>`])*/gs;

/**
 * A `<` or `>` behind backslashes, which is a word's letter and no
 * mark. It is looked for only from a run's first backslash, so a
 * long run of them is walked once.
 */
const FLAT_ESCAPED_MARK = /(?<!\\)\\+[<>]/g;

/** A `$'...'`, whose backslashes' forms bash reads as letters. */
const FLAT_DOLLAR_QUOTE = /\$'((?:[^'\\]|\\.)*)'/gs;

/**
 * `script` with every backslash's form read as a `$'...'` reads
 * it, wherever it stands and through however many quotes it was
 * written, each of which doubles its backslashes. A `$'` is paired
 * from the first one met ({@link FLAT_DOLLAR_QUOTE}), so one that
 * a quote holds, or one more quote around the real one, left
 * `$'\x67cloud'` as it was written. A NUL ends its string as bash
 * reads it, so in one text what follows it to the next `'` is
 * gone; in the other the NUL alone is, since outside a `$'...'`
 * bash drops nothing after one, and what stood between it and the
 * next quote may be the command.
 */
function decodedThrough(script: string): string[] {
	if (!script.includes("\\")) return [script];
	const single = script.replace(/\\{2,}/g, "\\");
	let ended = "";
	let dropped = "";
	// Where the next `'` stands, looked for once past each one met:
	// with none left, a run of NULs would each walk the rest.
	let quote = single.indexOf("'");
	for (let at = 0; at < single.length; ) {
		const { text, ends } = ansiDecodedFrom(single, at);
		ended += text;
		if (quote >= 0 && quote < ends) quote = single.indexOf("'", ends);
		at = quote < 0 ? ends : quote;
	}
	for (let at = 0; at < single.length; ) {
		const { text, ends } = ansiDecodedFrom(single, at);
		dropped += text;
		at = ends;
	}
	return [ended, dropped];
}

/** Where a double quote's body ends: at the `"` no backslash holds. */
const DOUBLE_ENDS = /(?:[^"\\]|\\.)*/sy;

/** Where a `$'...'`'s body ends, as {@link FLAT_DOLLAR_QUOTE} pairs it. */
const DOLLAR_ENDS = /(?:[^'\\]|\\.)*/sy;

/**
 * `script` with its quotes paired as bash pairs one level of them,
 * and each read as the word's part it is: a `'...'` and a `"..."`
 * as written, a `$'...'` as bash reads its forms, to its NUL, and
 * a letter behind a backslash as itself. A `#` that opens a word starts a comment, kept as
 * written to its line's end, so a quote in one pairs with nothing
 * below it. `decodedThrough` pairs a `$'` from the first one met:
 * after `echo "$'"`, a `$'g\0x\'y'cloud` was read as closed at
 * its second quote and said no program. What a quote held stays,
 * every letter of it, so a script it holds is read still.
 */
function pairedOnce(script: string): string {
	let out = "";
	for (let at = 0; at < script.length; ) {
		const met = script[at];
		const next = script[at + 1] ?? "";
		if (met === "\\") {
			if (next !== "\n") out += next;
			at += 2;
		} else if (met === "'") {
			const ends = script.indexOf("'", at + 1);
			const to = ends < 0 ? script.length : ends;
			out += script.slice(at + 1, to);
			at = to + 1;
		} else if (met === "$" && next === "'") {
			DOLLAR_ENDS.lastIndex = at + 2;
			const body = DOLLAR_ENDS.exec(script)?.[0] ?? "";
			out += ansiDecoded(body);
			at += body.length + 3;
		} else if (met === '"' || (met === "$" && next === '"')) {
			const from = at + (met === "$" ? 2 : 1);
			DOUBLE_ENDS.lastIndex = from;
			const body = DOUBLE_ENDS.exec(script)?.[0] ?? "";
			out += body;
			at = from + body.length + 1;
		} else if (met === "#" && (at === 0 || /\s/.test(script[at - 1] ?? ""))) {
			const ends = script.indexOf("\n", at);
			const to = ends < 0 ? script.length : ends;
			out += script.slice(at, to);
			at = to;
		} else {
			out += met;
			at += 1;
		}
	}
	return out;
}

/**
 * Each text `script` is read flat as, none twice, and whether its
 * marks were read as blanks: its marks as ends, with the names bash
 * fills kept and gone; the same with the marks that stand inside
 * one command read as blanks, since `gcloud >/dev/null projects
 * delete` is one command, once with each redirection's word left
 * as a word and once with the redirection gone with the word it
 * names; and all of them again with each `$'...'` read as bash
 * reads it, and with every backslash's form read so
 * ({@link decodedThrough}), and once with its quotes paired
 * ({@link pairedOnce}), its marks blanks. The reading that takes a redirection
 * away stands beside the one that leaves its word and never in
 * its place: what the word held may be the command. So do the two
 * that take a redirection away whole ({@link FLAT_WHOLE_REDIRECTS}):
 * one as it is written, and one with each backslash taken off
 * first, since `eval terraform \>/dev/null destroy` hands a shell
 * a redirection.
 */
function flatTexts(script: string): [string, boolean][] {
	const decoded = script.replace(FLAT_DOLLAR_QUOTE, (whole, text: string) =>
		text.includes("\\") ? `'${ansiDecoded(text)}'` : whole,
	);
	const texts: [string, boolean][] = [];
	const written = new Set([script, decoded, ...decodedThrough(script)]);
	for (const text of new Set([...written, pairedOnce(script)])) {
		const plain = text.replace(/\\\n?/g, "");
		const gone = withoutRedirections(
			text.replace(FLAT_ESCAPED_MARK, "").replace(/\\\n?/g, ""),
		);
		const whole = text
			.replace(FLAT_ESCAPED_MARK, "")
			.replace(FLAT_WHOLE_REDIRECTS, " ")
			.replace(/\\\n?/g, "");
		const readings: [string, boolean][] = [
			[plain, true],
			...gone.map((one): [string, boolean] => [one, true]),
			[whole, true],
			[plain.replace(FLAT_WHOLE_REDIRECTS, " "), true],
		];
		// The text with its quotes paired holds no quote to read as an
		// end, so it is read with its marks as blanks alone.
		if (written.has(text)) readings.unshift([plain, false]);
		for (const [read, gaps] of readings) {
			const cut = read
				.replace(FLAT_ENDS, (met) => flatEnd(met, gaps))
				.replace(/\$(?=['"])/g, "");
			for (const one of [cut, cut.replace(FLAT_FILLED, "")]) {
				if (texts.every(([had]) => had !== one)) texts.push([one, gaps]);
			}
		}
	}
	return texts;
}

/** How a `"` and a `'` are read in a text read flat: as nothing, or as an end. */
const FLAT_QUOTES = [
	["", ""],
	["\n", ""],
	["", "\n"],
] as const;

/** A name bash fills in a text read flat, which may hold nothing. */
const FLAT_FILLED = /\$\{\w+\}|\$\w+|\$[@*]/g;

/**
 * What `script` may run, where it stands deeper than scripts are
 * read ({@link DEEPEST}): nothing in it is followed, so it is read
 * here and no deeper, however deep it goes on, as each of the few
 * texts {@link flatTexts} makes of it. In one, each bracket,
 * backtick, pipe and redirection ends a command; in the others,
 * those that may stand inside one command are blanks, and a
 * redirection is read with its word left and with it gone. In all a backslash
 * is no letter, a `$` before a quote is nothing, and no quote is
 * paired: the first is read with both kinds as nothing and with
 * each as a command's end, since a quote may hold a script a shell
 * is handed or one word of a command. Each is read with the names
 * bash fills kept and with them gone, since a name that holds
 * nothing leaves the program beside it, and again with each
 * backslash's form read as a `$'...'` reads it. A command is said
 * as often as the text that says it most, so one a mark stands
 * inside may be said twice, in its two wordings, and one that isn't
 * is said once. An `eval` is no word here: what it would run stands
 * in the command already, and kept it would have each such command
 * read again as a script. A program named among a command's words
 * is found there as it is in any command, so what this finds is
 * more than bash runs, which is the side to err on nine scripts
 * deep. What it doesn't find is how grave a command is where a
 * substitution, a quoted end or a path stands between a program
 * and its verb: such a command asks as a write, with no word of
 * what it would destroy.
 */
export function readFlat(script: string, budget?: ReadBudget): ShellCommand[] {
	const found: ShellCommand[] = [];
	const said = new Map<string, number>();
	for (const [kept, gaps] of flatTexts(script)) {
		// One whose marks are blanks holds each quote's script among
		// its words already, where a program is found as in any command.
		for (const [double, single] of gaps ? [FLAT_QUOTES[0]] : FLAT_QUOTES) {
			spend(budget, kept.length + 1);
			const text = kept.replaceAll('"', double).replaceAll("'", single);
			const here = new Map<string, number>();
			for (const line of text.split("\n")) {
				const piped = line.startsWith("|");
				const texts = line
					.replace(/^\|+/, "")
					.split(/\s+/)
					.filter((word) => word !== "" && word !== "eval");
				if (texts.length === 0) continue;
				const whole = `${piped ? "|" : ""}${texts.join(" ")}`;
				const times = (here.get(whole) ?? 0) + 1;
				here.set(whole, times);
				if (times <= (said.get(whole) ?? 0)) continue;
				said.set(whole, times);
				const words = texts.map((one) => ({ text: one, quoted: false }));
				found.push({ words, piped });
			}
		}
	}
	return found;
}

/** The most a reading of the lines below a name reads inside them. */
const MOST_WORK = 250_000;

/**
 * Starts the reading of `script` from `depth`, the part of its text
 * that `past` starts at, and says what ends it; nothing where it
 * isn't read. One past {@link DEEPEST} is left to its caller, which
 * reads it flat ({@link readFlat}), and one inside the lines below a
 * name once those read {@link MOST_WORK} (where it was given no
 * `starts` to fill) is left unread. One walked to ({@link within})
 * that was read before, from any depth, is read no more: a default
 * is read through letter by letter (`cloud-shell-quoted.ts`), where
 * a bracket inside another comes up again, and what that reading
 * left unread for its depth is a bracket the walk comes to itself.
 * What ends a reading keeps where its stretch starts and ends.
 */
export function begun(
	reading: Reading,
	past: Past,
	script: string,
	depth: number,
	starts: unknown,
): (() => void) | undefined {
	const spent = !starts && (reading.work ?? 0) > MOST_WORK;
	if (depth > DEEPEST || spent) return undefined;
	const [start, end] = [past.at, past.at + script.length];
	const read = past.marks.read;
	if (past.walked && (read.get(start) ?? -1) >= end) return undefined;
	return () => read.set(start, end);
}

/** The record of a script cut from no other, with nothing read yet. */
export function nonePast(alone = false): Past {
	const plain = new WeakMap<ShellCommand, number>();
	return { at: 0, marks: none(), texts: new Map(), plain, alone, first: 0 };
}

/**
 * The record of the part of `past`'s text that starts at `from`;
 * `walked` where its reader goes on through it letter by letter.
 */
export function within(past: Past, from: number, walked = false): Past {
	return { ...past, at: past.at + from, kept: undefined, walked };
}

/**
 * The record of `text`, made of `past`'s script and no part of it:
 * read `alone` where the script is, or where that is asked.
 */
export function apart(past: Past, text: string, alone = past.alone): Past {
	const kept = past.texts.get(text) ?? {
		read: [],
		alone: [],
		wrote: [],
		paid: [],
	};
	past.texts.set(text, kept);
	return { ...past, at: 0, marks: none(), alone, kept };
}

/**
 * The record of the script `text` that a command read from `depth`
 * hands on. Each command comes to the first reader of its script,
 * which hands on to be read whole: one deeper reads it alone, so
 * what is read beside it is found once, not once a reader. A
 * script handed on is first read one deeper than its command.
 */
export function handedOn(past: Past, text: string, depth: number): Past {
	const whole = apart(past, text, past.alone || depth > past.first);
	return { ...whole, first: depth + 1 };
}

/** What `past`'s text was read as from `depth`, the way it is read. */
export function keptAt(past: Past, depth: number): ShellCommand[] | undefined {
	return past.kept?.[past.alone ? "alone" : "read"][depth];
}

/** What reading `past`'s text from `depth` was paid, where it was kept. */
export function paidAt(past: Past, depth: number): number {
	return past.kept?.paid[depth] ?? 0;
}

/** Keeps what `past`'s text was read as from `depth`, and for how much. */
export function keep(
	past: Past,
	depth: number,
	found: ShellCommand[],
	paid: number,
): void {
	if (!past.kept) return;
	past.kept[past.alone ? "alone" : "read"][depth] = found;
	past.kept.paid[depth] = paid;
}

/** Whether no reading of `kind` from `depth` has got to `at` yet. */
export function unread(
	past: Past,
	kind: Kind,
	depth: number,
	at: number,
): boolean {
	return past.at + at >= (past.marks[kind][depth] ?? 0);
}

/** Keeps that a reading of `kind` from `depth` got to `to`. */
export function mark(past: Past, kind: Kind, depth: number, to: number): void {
	const list = past.marks[kind];
	list[depth] = Math.max(list[depth] ?? 0, past.at + to);
}

/** The words that end a compound command, after which one could start. */
const CLOSERS = new Set(["fi", "done", "esac"]);

/** The words a command may follow in the same command's words. */
const LEADS = new Set([
	..."if then else elif while until do ! time { coproc".split(" "),
]);

/** The words a name follows that a group may follow in turn. */
const NAMERS = new Set(["function", "coproc"]);

/**
 * What the words of the command at hand say of a brace inside a
 * `${ command; }`, kept as each word ends, so a brace costs no walk
 * over them. Bash takes a brace for a group's where a command could
 * start, which is also after a word that leads one or ends a
 * compound one. Inside a `case` none is taken for one, since a
 * brace may be a pattern there, and a group's in it closes before
 * its `esac` (measured on bash 5.3: `case $x in a) :;; }) id;; esac`
 * runs id).
 */
export class Group {
	private count = 0;
	private leads = true;
	private ends = true;
	private named = false;
	private test = false;
	/** The words from a `case` where a command could start, to here. */
	private since = 0;
	/** Whether `case WORD` ended a line, so its `in` opens the next. */
	private due = false;
	/** How many a `case` stands open, one inside the other. */
	private cases = 0;
	private last = "";

	/** Takes the command's next word. */
	word(text: string, quoted: boolean): void {
		if (this.count === 0) {
			this.named = !quoted && NAMERS.has(text);
			this.test = !quoted && text === "[[";
			this.ends = !quoted && CLOSERS.has(text);
			if (this.ends && text === "esac")
				this.cases = Math.max(0, this.cases - 1);
			if (this.due) this.cases += 1;
		}
		if (this.since > 0) this.since += 1;
		else if (this.leads && !quoted && text === "case") this.since = 1;
		this.count += 1;
		this.leads &&= !quoted && LEADS.has(text);
		this.last = text;
		if (this.since === 3) this.cases += 1;
	}

	/** Starts the next command: a line with none leaves an `in` due. */
	clear(): void {
		if (this.count > 0) this.due = this.since === 2;
		this.since = 0;
		this.count = 0;
		this.leads = true;
		this.ends = true;
	}

	/**
	 * Whether a `{` here opens a group: after no word or words that
	 * lead a command, as `then {`, and after a function's name.
	 */
	get opens(): boolean {
		if (this.cases > 0) return false;
		return this.leads || (this.named && this.count === 2);
	}

	/**
	 * Whether a `}` here closes something: after no word, after a
	 * word that ends a compound command, which only its like may
	 * follow, as `fi fi`, and after the `]]` of a `[[`.
	 */
	get closes(): boolean {
		if (this.cases > 0) return false;
		if (this.ends) return true;
		return this.test && this.last === "]]";
	}
}

/**
 * Whether two commands are judged alike: a pipe feeds both or
 * neither, and their words are the same, each quoted alike.
 */
function alike(one: ShellCommand, other: ShellCommand): boolean {
	if (one.piped !== other.piped) return false;
	if (one.words.length !== other.words.length) return false;
	return one.words.every((word, nth) => {
		const twin = other.words[nth];
		return word.text === twin?.text && word.quoted === twin.quoted;
	});
}

/**
 * Those of `added` from the first that `found` doesn't say on, each
 * looked for after the one before it and told by `same`: none where
 * `found` says each in the same order.
 */
export function unsaid<One>(
	added: readonly One[],
	found: readonly One[],
	same: (one: One, other: One) => boolean,
): readonly One[] {
	let at = 0;
	for (const [nth, one] of added.entries()) {
		while (at < found.length && !same(one, found[at] ?? one)) at += 1;
		if (at === found.length) return added.slice(nth);
		at += 1;
	}
	return [];
}

/**
 * Whether `found` says each of `added`, in the same order: what a
 * second reading of the same text adds to the first, which is then
 * nothing. One command worded as another is not left out for that
 * alone, since where it stands may be what it means: a variable used
 * after it is set, a file run after a `cd`.
 */
export function saidIn(
	added: readonly ShellCommand[],
	found: readonly ShellCommand[],
): boolean {
	return unsaid(added, found, alike).length === 0;
}

/** The most read line by line below a name, by what reading each cost. */
const MOST_BELOW = 25_000;

/**
 * Reads what stands below a name bash may read otherwise: bash ends the body
 * at a line not known here and reads on from the next as commands, so `read`
 * is handed it from each line that no reading of it before came to between
 * two commands, the first with it, and adds each line it comes to. Past
 * {@link MOST_BELOW} only the whole is read. Below a name inside it nothing
 * is read so again: each line there is one of these.
 */
export function below(
	reading: Reading,
	body: string,
	read: (text: string, came: Set<number>) => void,
): void {
	const starts = new Set<number>();
	let sum = reading.below ?? 0;
	reading.below = undefined;
	for (let at = 0; at >= 0; at = body.indexOf("\n", at) + 1 || -1) {
		const size = body.length - at;
		if (starts.has(at) || (at > 0 && sum + size > MOST_BELOW)) continue;
		const did = reading.work ?? 0;
		const came = new Set<number>();
		read(body.slice(at), came);
		sum += (reading.work ?? 0) - did;
		for (const one of came) starts.add(at + one);
	}
	reading.below = sum;
}

/**
 * Puts each list of `puts` before the command at the place it is
 * kept under, among `commands` from `start` on: one pass over them,
 * however many lists there are. A place past the last command puts
 * its list last.
 */
export function putBefore(
	commands: ShellCommand[],
	start: number,
	puts: ReadonlyMap<number, readonly ShellCommand[]>,
): void {
	const line = commands.splice(start);
	// One at a time: a line may hold more commands than a call takes.
	for (const [i, one] of line.entries()) {
		for (const put of puts.get(start + i) ?? []) commands.push(put);
		commands.push(one);
	}
	for (const put of puts.get(start + line.length) ?? []) commands.push(put);
}
