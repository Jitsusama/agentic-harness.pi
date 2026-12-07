/**
 * A word of a curl call as the shell may make it: the letters
 * written in it and what the shell fills in or spreads among them,
 * for the two things curl puts on the wire as they are written and
 * a letter may turn: a header's name, which may say a body's length
 * or name a file of headers, and a method, which may hold a blank.
 * Apart from `cloud-curl.ts`, which reads curl's options, since the
 * shell's reader hands a word on with its quotes gone: which `$`,
 * brace or bracket a quote kept as written isn't known here, so
 * each is read as the shell's wherever it may be one.
 */

/** Any letters or none: a variable, what a command says, a `*` or a `?`. */
const ANY = 0;
/** A `${…}` that takes no letter written in it, as `${x:?unset}` or `${x%.json}`. */
const DEAD = 1;
/** One letter of a `[…]`. */
const CLASS = 2;
/** Opens a `${x:-…}`: the variable's letters, or the ones written. */
const ALT = 3;
/** Opens a `{a,b}`: one of the items written. */
const LIST = 4;
/** Parts two items of a list, or what `${x/a/b}` looks for from what it puts. */
const COMMA = 5;
/** Closes an `ALT` or a `LIST`. */
const CLOSE = 6;

type Mark =
	| typeof ANY
	| typeof DEAD
	| typeof CLASS
	| typeof ALT
	| typeof LIST
	| typeof COMMA
	| typeof CLOSE;

/** A letter written, or what stands for the shell's doing. */
type Piece = string | Mark;

/**
 * Each bare `{` of `text` that the shell spreads: `list` where a `,`
 * stands in it at its own depth, as in `{a,b}`, and for a run
 * (`{a..c}`) the `}` that closes it. A `{` nothing closes spreads
 * nothing.
 */
function spreads(text: string): Map<number, "list" | number> {
	const found = new Map<number, "list" | number>();
	const open: number[] = [];
	const parted = new Set<number>();
	const run = new Set<number>();
	for (let at = 0; at < text.length; at++) {
		const c = text[at];
		const top = open.at(-1);
		if (c === "{") open.push(at);
		else if (c === "," && top !== undefined) parted.add(top);
		else if (c === "." && text[at + 1] === "." && top !== undefined)
			run.add(top);
		else if (c === "}" && top !== undefined) {
			open.pop();
			if (parted.has(top)) found.set(top, "list");
			else if (run.has(top)) found.set(top, at);
		}
	}
	return found;
}

/** The name of a `${…}`, behind a `#` or a `!` or not: letters, or one mark. */
const NAME = /[#!]?(?:\w+|[@*#?$!-])/y;

/** What puts a default's letters where a variable has none, or has some. */
const DEFAULT = /:?[-=+]/y;

/** What puts letters where a variable's own match. */
const PUTS = /\/\/?/y;

/** Where the `[` at `at` closes, each `[` inside it counted; -1 where none does. */
function indexEnd(text: string, at: number): number {
	let deep = 0;
	for (let i = at; i < text.length; i++) {
		if (text[i] === "[") deep += 1;
		else if (text[i] === "]" && --deep === 0) return i;
	}
	return -1;
}

/** What each `{` read so far opened, the innermost last. */
type Opened = ("alt" | "puts" | "list" | "brace")[];

/**
 * Reads the `${` at `at` of `text` into `made` and answers where
 * reading goes on. A name alone, an index after it or not, is any
 * letters. A default (`:-`, `-`, `:=`, `=`, `:+`, `+`) or what
 * `/` puts is read on as letters written, to the `}` that closes
 * it. Any other takes no letter written in it and ends at the
 * first `}`, the nearest it may: what stands past that is read as
 * written, which holds more and never less. One with no `}` is
 * left open as a default is, since bash ends no word inside a
 * `${`: the word handed here isn't the one bash makes.
 */
function braced(text: string, at: number, made: Piece[], open: Opened): number {
	NAME.lastIndex = at + 2;
	let past = NAME.test(text) ? NAME.lastIndex : -1;
	if (text[past] === "[") past = indexEnd(text, past) + 1 || -1;
	if (past > 0 && text[past] === "}") {
		made.push(ANY);
		return past + 1;
	}
	for (const [how, kind] of [
		[DEFAULT, "alt"],
		[PUTS, "puts"],
	] as const) {
		how.lastIndex = Math.max(past, 0);
		if (past < 0 || !how.test(text)) continue;
		open.push(kind);
		made.push(ALT);
		return how.lastIndex;
	}
	const end = text.indexOf("}", at);
	made.push(end < 0 ? ALT : DEAD);
	return end < 0 ? text.length : end + 1;
}

/**
 * `text` as the shell may make it, read once from its start: each
 * letter written, and a mark where the shell fills in or spreads.
 * A `$(…)`, as the shell's reader hands on what a command fills
 * in; a `$` with the name after it, or the one digit or mark; a
 * `${…}` ({@link braced}); a `{a,b}`, an item at a time, and a
 * `{a..c}` whole; a `[…]` that closes past its first member; a `*`
 * and a `?`. A `\$` is a `$` written, which the reader hands on
 * before a `$'…'` it didn't read, and a `$` before a `'` is any
 * letters, since bash 5.3 reads a `$'\x20'` inside a brace though
 * double quotes stand round it. Inside a `${`, a `$` before an `@`
 * or a `-` is left out and the mark read as written: the reader
 * hands a `$"@h"` there on as `$@h`, which bash makes `@h`.
 */
function pieces(text: string): Piece[] {
	const made: Piece[] = [];
	const spread = spreads(text);
	const open: Opened = [];
	const last = text.lastIndexOf("]");
	let at = 0;
	while (at < text.length) {
		const c = text[at] ?? "";
		const next = text[at + 1] ?? "";
		const inner = open.at(-1);
		if (text.startsWith("$(…)", at)) {
			made.push(ANY);
			at += 4;
		} else if (c === "\\" && next === "$") {
			made.push(c, next);
			at += 2;
		} else if (c === "$" && next === "{") {
			at = braced(text, at, made, open);
		} else if (c === "$" && /[@-]/.test(next) && inner !== undefined) {
			at += 1;
		} else if (c === "$" && /[\w@*#?$!'-]/.test(next)) {
			made.push(ANY);
			at += 2;
			if (/[a-z_]/i.test(next)) while (/\w/.test(text[at] ?? "")) at += 1;
		} else if (c === "*" || c === "?") {
			made.push(ANY);
			at += 1;
		} else if (c === "[") {
			const first = at + (/[!^]/.test(next) ? 2 : 1);
			const end = first < last ? text.indexOf("]", first + 1) : -1;
			made.push(end < 0 ? c : CLASS);
			at = end < 0 ? at + 1 : end + 1;
		} else if (c === "{") {
			const how = spread.get(at);
			if (typeof how === "number") made.push(ANY);
			else open.push(how ?? "brace");
			if (typeof how !== "number") made.push(how ? LIST : c);
			at = typeof how === "number" ? how + 1 : at + 1;
		} else if (c === "}") {
			const was = open.pop();
			made.push(was === undefined || was === "brace" ? c : CLOSE);
			// What `/` puts stands among the variable's own letters.
			if (was === "puts") made.push(ANY);
			at += 1;
		} else {
			const parts =
				(c === "," && inner === "list") || (c === "/" && inner === "puts");
			made.push(parts ? COMMA : c);
			at += 1;
		}
	}
	return made;
}

/**
 * How far into a name the pieces read so far may have spelled, a
 * bit for each count of its letters: `bare` with no letter of them
 * written, and `written` with one.
 */
interface Reach {
	readonly bare: number;
	readonly written: number;
}

const NOWHERE: Reach = { bare: 0, written: 0 };

const either = (one: Reach, other: Reach): Reach => ({
	bare: one.bare | other.bare,
	written: one.written | other.written,
});

/** Whether a name is spelled: not, with each letter written, or once the shell fills in. */
export type Spelled = "none" | "some" | "may";

/**
 * Whether `made` may spell `name` where a header's name stands:
 * before its first `:` or `;`, with blanks written skipped, or as
 * far as what the shell fills in, which may hold the rest of it
 * and what ends it. Only where a letter of it is written, by
 * itself, in a default or in a list: a name plain variables fill
 * in whole is anyone's, and is read as it stands. Each reading of
 * a default and of a list's items is followed at once, by the
 * counts of letters it may have spelled. And since a quote may
 * have kept a `}` as written, each `}` may be the one that closes
 * any `{` before it, all between them being what the shell filled
 * in. A `${` nothing closes may spell it whatever is written,
 * since bash reads on past the word's end for its `}`, as in
 * `"${x:+"a b"}Content-Length: 0"`, which the shell's reader parts
 * at the blank. With `opens`, whether `made` may open with `name` written,
 * what the shell fills in before it being nothing. `name` is short
 * enough for a bit to each letter of it.
 */
function spells(made: readonly Piece[], name: string, opens = false): Spelled {
	const end = 1 << name.length;
	const all = end * 2 - 1;
	// What any letters or none may reach from `reach`.
	const filled = (reach: number) => all & ~((reach & -reach) - 1);
	let now: Reach = { bare: 1, written: 0 };
	// Where each `{` so far stood, for a `}` that may close it.
	let braces = NOWHERE;
	let marked = false;
	const within: { start: Reach; out: Reach }[] = [];
	const said = () => (marked ? "may" : "some");
	for (const piece of made) {
		// A default past a letter written is held where it closes, or doesn't.
		const fills = piece === ANY || piece === DEAD;
		if (fills && now.written !== 0) return "may";
		if (piece === "{" || piece === DEAD || piece === ALT || piece === LIST)
			braces = either(braces, now);
		if (typeof piece === "string") {
			if (!opens && /\s/.test(piece)) continue;
			if (piece === ":" || piece === ";") {
				if (now.written & end) return said();
				now = NOWHERE;
				continue;
			}
			// A mark written between two fills is no letter of the name's.
			const letter = /[a-z@]/.test(piece);
			const step = (reach: number) => {
				let next = 0;
				for (let n = 0; n < name.length; n++)
					if (reach & (1 << n) && name[n] === piece) next |= 1 << (n + 1);
				return next;
			};
			const bare = letter ? 0 : step(now.bare);
			now = { bare, written: step(now.written | (letter ? now.bare : 0)) };
		} else {
			marked = true;
			// One letter of a name, and never the `@` a word opens with.
			const one = opens ? 0 : (now.bare | now.written) << 1;
			if (piece === CLASS) now = { bare: 0, written: one & all };
			if (piece === ANY || piece === DEAD)
				now = { bare: filled(now.bare), written: now.written };
			// The variable's own letters, a default's other reading, are the `}` rule's.
			if (piece === ALT || piece === LIST)
				within.push({ start: now, out: NOWHERE });
		}
		const inner = within.at(-1);
		if (piece === COMMA && inner) {
			inner.out = either(inner.out, now);
			now = inner.start;
		}
		if (piece === CLOSE) now = either(within.pop()?.out ?? NOWHERE, now);
		if (piece === CLOSE || piece === "}") {
			if (braces.written !== 0) return "may";
			now = either(now, { bare: filled(braces.bare), written: 0 });
		}
		if (opens && now.written & end) return said();
	}
	return within.length > 0 ? "may" : "none";
}

/**
 * Whether `header` may spell `name`, in either case of letter,
 * where its name stands ({@link spells}).
 */
export function maySpell(header: string, name: string): Spelled {
	return spells(pieces(header.toLowerCase()), name);
}

/**
 * Whether `header` may open with an `@` written, which names curl
 * a file of headers: one at its start, or past what the shell may
 * fill in with nothing (`$e@headers`), or in a default or a list
 * (`${x:-@headers}`).
 */
export function mayNameFile(header: string): boolean {
	return spells(pieces(header), "@", true) !== "none";
}

/**
 * Whether one of the words the shell makes of `word` may open
 * with a `-` written in a list or a default, as an option does:
 * `{-X,DELETE}`, which bash hands curl as `-X DELETE`, or
 * `${x:--XDELETE}`. Only an item that may open the word: one
 * past letters written before its list is no word's start, but
 * past a blank in a default, where the shell parts words with no
 * quote round it (`${x:-a -XDELETE}`), and past a default that
 * ends in one, or a list with such an item
 * (`a${x:-b }-XDELETE`, `a{${x:-b },c}-XDELETE`). A `-` past a plain
 * variable is left as it stands, since an address is written so
 * every day (`$HOST-internal`).
 */
export function mayOpenOption(word: string): boolean {
	let starts = true;
	// Past a blank a default holds, and each `}` after it.
	let parted = false;
	const lists: {
		began: boolean;
		empty: boolean;
		cut: boolean;
		alt: boolean;
	}[] = [];
	let spread = false;
	for (const piece of pieces(word)) {
		if (piece === "-" && (starts || parted) && spread) return true;
		const inner = lists.at(-1);
		if (piece === LIST || piece === ALT) {
			const began = starts || parted;
			lists.push({ began, empty: false, cut: false, alt: piece === ALT });
			spread = true;
		} else if (piece === COMMA && inner) {
			inner.empty ||= starts;
			inner.cut ||= parted;
			starts = inner.began;
			parted = false;
		} else if (piece === CLOSE) {
			const was = lists.pop();
			starts = was?.empty === true || starts;
			parted ||= was?.cut === true;
		} else {
			starts = false;
			parted =
				typeof piece === "string" &&
				/\s/.test(piece) &&
				lists.some((list) => list.alt);
		}
	}
	return false;
}

/**
 * Whether a method may hold a blank where curl gets it: one
 * written, by itself or in a default or a list
 * (`${x:-DELETE /other?}`), or one in what the shell fills in
 * beside letters written: at the word's own depth
 * (`DELETE${IFS:0:1}/other?`), or in a default where the shell
 * fills in more than once (`${x:-DELETE${IFS:0:1}/other?}`). A
 * method one variable fills in whole is read as it stands, its
 * default too. A `${` nothing closes may hold one, since bash
 * reads on past the word's end for its `}`.
 */
export function mayBlank(method: string): boolean {
	let fills = 0;
	let deep = 0;
	let written = false;
	let top = false;
	for (const piece of pieces(method)) {
		if (typeof piece === "string") {
			if (/\s/.test(piece)) return true;
			written = true;
			top ||= deep === 0;
		} else if (piece === CLOSE) deep -= 1;
		else if (piece !== COMMA) {
			fills += 1;
			if (piece === ALT || piece === LIST) deep += 1;
		}
	}
	return deep > 0 || (written && fills > 0 && (top || fills > 1));
}
