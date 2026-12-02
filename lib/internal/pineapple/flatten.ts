/**
 * A shell line the command model can't read, made into one it can, so
 * the write guard (writes.ts) reads each command in it word by word as
 * it reads any other, wrappers, launchers and `-c` lines included,
 * rather than guessing from patterns over the raw text.
 *
 * What makes a line unreadable is its structure: a command substitution,
 * a subshell, a brace group or a loop. None of that changes which
 * programs run, so each is turned into a break between commands and its
 * control words (`for`, `do`, `then`, `done` and the rest) are left out.
 * Quoted text and heredoc bodies are kept as they are, as data: a commit
 * message about pi starts nothing. The one exception is a substitution
 * inside double quotes, which the shell runs, so each is handed back as
 * a line of its own to read.
 *
 * Two things are undone before any line is read, readable or not, since
 * the command model knows neither: a comment, which runs nothing, so
 * its words are no command and its apostrophe opens no quote; and a
 * heredoc, whose opener line the model reads only up to the heredoc,
 * losing a pipe or a command after it. Each heredoc becomes a
 * here-string of its body, which keeps it data and keeps what follows.
 * An unquoted heredoc's body is expanded as double quotes are, so the
 * substitutions in it are handed back to read too.
 *
 * Both are found as the shell finds them, by one walk over the line
 * that knows its quotes, `$'...'` among them: a `<<` inside quotes opens
 * no heredoc, though one inside a substitution in double quotes does,
 * nor does a here-string's `<<<`; and a `#` starts a comment only where
 * no word is under way, so one straight after a substitution or an
 * escaped blank is part of its word. Several heredocs opened on one line
 * take their bodies in turn, each after the last one's closer.
 *
 * Long because the walk is one reading of bash's grammar: where a
 * heredoc's body starts depends on its quotes, substitutions,
 * arithmetic and subscripts all at once, so splitting them apart would
 * split one state machine across files that each need all of it.
 */

import { ansiDecoded } from "./ansi-escapes.ts";

/** A line, flattened, and the substitutions its double quotes run. */
export interface Flattened {
	readonly line: string;
	readonly substituted: string[];
}

/** Words that shape a line rather than run a program. */
const CONTROL = new Set([
	"if",
	"then",
	"else",
	"elif",
	"fi",
	"for",
	"while",
	"until",
	"do",
	"done",
	"case",
	"esac",
	"select",
	"function",
	"!",
]);

/** A bare word at the start of a command, as a control word is. */
const BARE = /^[A-Za-z!]+(?=[\s;&|)]|$)/;

/** Characters that end a command, so the next word starts one. */
const BREAKS = new Set([";", "&", "|", "\n"]);

/** Part of a line, from `start` up to `end`. */
interface Span {
	readonly start: number;
	readonly end: number;
}

/**
 * A heredoc: from its `<<` (`index`) through its closing line, its body
 * running from `start` to the line before `end`'s closer.
 */
interface Heredoc extends Span {
	readonly body: string;
	readonly quoted: boolean;
	/** Where its delimiter ends on its opener line. */
	readonly openerEnd: number;
	/** Where its opener line ends, which it may share with others. */
	readonly lineEnd: number;
	readonly index: number;
	/** Whether it opens in a substitution inside double quotes. */
	readonly nested: boolean;
}

/**
 * A heredoc's opener: `<<` or `<<-`, then its delimiter, a word that may
 * be quoted or escaped in any part, as `'EOF'`, `\EOF` or `'END-MSG'`.
 */
const OPENER = /<<(-?)[ \t]*((?:\\.|'[^']*'|"[^"]*"|[^\s;&|<>()'"\\])+)/y;

/** A quoted or escaped part of a delimiter, for its quotes to come off. */
const DELIMITER_QUOTING = /\\(.)|'([^']*)'|"([^"]*)"/g;

/**
 * The heredoc whose `<<` is at `at`, closed by a line holding only its
 * delimiter, which a `<<-` may indent with tabs; none when it never is.
 * Its body starts past `lineEnd`, its opener line's end, or after the
 * closer of the last of `earlier` opened on the same line.
 */
function heredocAt(
	source: string,
	at: number,
	nested: boolean,
	earlier: readonly Heredoc[],
	lineEnd: number,
): Heredoc | undefined {
	OPENER.lastIndex = at;
	const opener = OPENER.exec(source);
	if (opener === null) return undefined;
	const [whole, dash, word = ""] = opener;
	const delim = word.replace(
		DELIMITER_QUOTING,
		(_, escaped, single, double) => escaped ?? single ?? double ?? "",
	);
	const openerEnd = at + whole.length;
	const before = earlier
		.filter((heredoc) => heredoc.lineEnd === lineEnd)
		.at(-1);
	const start = before === undefined ? lineEnd + 1 : before.end + 1;
	if (start > source.length) return undefined;
	let from = start;
	for (;;) {
		const next = source.indexOf("\n", from);
		const end = next < 0 ? source.length : next;
		const text = source.slice(from, end).trimEnd();
		if ((dash ? text.replace(/^\t+/, "") : text) === delim)
			return {
				body: from > start ? source.slice(start, from - 1) : "",
				quoted: /['"\\]/.test(word),
				openerEnd,
				lineEnd,
				index: at,
				nested,
				start,
				end,
			};
		if (next < 0) return undefined;
		from = next + 1;
	}
}

/**
 * Where a heredoc's opener line ends: past every substitution open on it,
 * as bash ends it, or at the first newline outside quotes, as the walk
 * read it before substitutions were followed. A substitution misread
 * moves the first, so a guard reads a line both ways (writes.ts).
 */
export type OpenerLines = "past-substitutions" | "at-newlines";

/** Both readings of where an opener line ends, the shell's first. */
export const OPENER_LINES: readonly OpenerLines[] = [
	"past-substitutions",
	"at-newlines",
];

/** A line's heredocs, comments and `$'...'` strings, where the shell finds them. */
interface Scanned {
	readonly heredocs: Heredoc[];
	readonly comments: Span[];
	readonly ansi: Span[];
	/** Whether a lookahead ran past its bounds, its answer a guess. */
	readonly spent: boolean;
}

/**
 * Walk a line as the shell reads it, for its heredocs and comments. A
 * word is under way after any character but a blank or an operator, and
 * after a substitution's `)`, which ends no word as a subshell's does.
 * A heredoc's body starts past the first newline this walk reaches after
 * its `<<`, as the shell reads bodies, so a newline in a quote or a
 * comment's quote never ends its opener line, nor, read `lines` past
 * substitutions, one inside a substitution.
 */
function scan(source: string, lines: OpenerLines): Scanned {
	const spans = lines === "past-substitutions";
	// What each `((` looked ahead from turned out to be, read once a scan.
	const lookedAhead: LookedAhead = { read: new Map(), spent: false };
	const heredocs: Heredoc[] = [];
	const comments: Span[] = [];
	const ansi: Span[] = [];
	// The `<<` of each heredoc whose opener line hasn't ended yet, with how
	// many substitutions were open around it. A newline inside a `$(...)`,
	// `<(...)` or `${...}` ends no line outside it, as bash reads it, so a
	// heredoc opened outside one starts its body only past a newline the
	// substitution has closed before.
	const opened: { at: number; nested: boolean; depth: number }[] = [];
	let depth = 0;
	const lineEnds = (lineEnd: number) => {
		const at = spans ? depth : 0;
		const ending = opened.filter((heredoc) => heredoc.depth >= at);
		opened.splice(0, opened.length, ...opened.filter((h) => h.depth < at));
		for (const { at, nested } of ending) {
			const heredoc = heredocAt(source, at, nested, heredocs, lineEnd);
			if (heredoc) heredocs.push(heredoc);
		}
	};
	const bodyAt = (at: number) =>
		heredocs.find((heredoc) => at >= heredoc.start && at < heredoc.end);

	/**
	 * Commands from `at` to the `)` ending them when `nested` in a
	 * substitution inside double quotes, or to the end.
	 */
	const commands = (from: number, nested: boolean, inside?: Open): number => {
		const open: Open[] = inside ? [inside] : [];
		// How many of `open` are a subshell or a substitution, kept as it
		// changes, since counting them each step made a long line's walk
		// quadratic.
		let level = inside !== undefined && listOpens(inside) ? 1 : 0;
		const push = (...kinds: Open[]): void => {
			for (const kind of kinds) {
				open.push(kind);
				if (listOpens(kind)) level += 1;
			}
		};
		const pop = (): Open | undefined => {
			const kind = open.pop();
			if (kind !== undefined && listOpens(kind)) level -= 1;
			return kind;
		};
		// Where each command list open (this walk's, and each subshell or
		// substitution in it) stands, for whether a `[` is a subscript's.
		const lists: CommandPlace[] = [];
		let word = false;
		let at = from;
		while (at < source.length) {
			const body = bodyAt(at);
			const char = source[at] ?? "";
			// Inside `${...}` a `#`, a `<<` and a parenthesis are its text, and
			// inside arithmetic or a subscript a `#` and a `<<` are.
			const top = open.at(-1);
			const expansion = top === "${";
			const arithmetic = top !== undefined && ARITHMETIC.has(top);
			const text = expansion || arithmetic;
			const place = text ? undefined : placeIn(lists, level, source, word, at);
			if (body) {
				at = body.end;
				word = false;
			} else if (char === "\\" && source[at + 1] === "\n") {
				// A line continued, which bash reads as though it weren't there.
				at += 2;
			} else if (char === "\\" || source.startsWith("$$", at)) {
				// An escape, or the shell's own PID, which opens nothing after it.
				at += 2;
				word = true;
			} else if (char === "$" && source[at + 1] === "'") {
				const end = ansiQuoted(source, at + 2);
				if (end !== undefined) ansi.push({ start: at, end });
				at = end ?? source.length;
				word = true;
			} else if (char === "'" || char === "`") {
				const close = source.indexOf(char, at + 1);
				at = close < 0 ? source.length : close + 1;
				word = true;
			} else if (char === '"') {
				at = quoted(at + 1);
				word = true;
			} else if (char === "#" && !word && !text) {
				const close = source.indexOf("\n", at);
				const end = close < 0 ? source.length : close;
				comments.push({ start: at, end });
				at = end;
			} else if (source.startsWith("<<<", at)) {
				at += 3;
				word = false;
			} else if (source.startsWith("<<", at) && !text) {
				opened.push({ at, nested, depth });
				at += 2;
				word = false;
			} else if (
				spans &&
				(source.startsWith("${", at) || source.startsWith("$[", at))
			) {
				push(source.startsWith("${", at) ? "${" : "$[");
				depth += 1;
				at += 2;
				word = true;
			} else if (
				(char === "}" && expansion) ||
				(char === "]" && top === "$[")
			) {
				pop();
				depth -= 1;
				at += 1;
				word = true;
			} else if (
				char === "[" &&
				(top === "$[" || top === "[" || top === "a[")
			) {
				// Arithmetic and a subscript count their brackets, closing at the
				// one that matches.
				push("[");
				at += 1;
			} else if (char === "]" && (top === "[" || top === "a[")) {
				if (pop() === "a[") depth -= 1;
				at += 1;
				word = true;
			} else if (
				spans &&
				char === "[" &&
				place !== undefined &&
				subscripted(source, place, word, at)
			) {
				// An array subscript in an assignment, which bash reads as
				// arithmetic, blanks, lines and all, so a heredoc opened before it
				// starts its body past it.
				push("a[");
				depth += 1;
				at += 1;
			} else if (
				spans &&
				source.startsWith("$((", at) &&
				arithmeticCloses(source, at + 3, lookedAhead)
			) {
				push("$((");
				depth += 1;
				at += 3;
				word = true;
			} else if (char === "$" && source[at + 1] === "(") {
				push("$(");
				depth += 1;
				at += 2;
				word = false;
			} else if ((char === "(" || char === ")") && expansion) {
				at += 1;
				word = true;
			} else if (
				char === "(" &&
				(top === "((" || top === "$((" || top === "a(")
			) {
				// Parentheses nest in `((` and `$((`; inside `$[` and a subscript
				// only brackets count, as bash reads them.
				push("a(");
				at += 1;
			} else if (char === ")" && top === "a(") {
				pop();
				at += 1;
			} else if (char === ")" && (top === "((" || top === "$((")) {
				// Looked ahead to, so the next closes it too; where it doesn't, the
				// shell reads a subshell in a subshell or a substitution.
				depth -= 1;
				if (source[at + 1] === ")") {
					pop();
					at += 2;
					if (open.length === 0 && inside) return at;
				} else {
					open[open.length - 1] = top === "((" ? "(" : "$(";
					level += 1;
					if (top === "$((") depth += 1;
					at += 1;
				}
				word = top === "$((";
			} else if ((char === "(" || char === ")") && arithmetic) {
				at += 1;
			} else if (
				spans &&
				source.startsWith("((", at) &&
				(!word || arithmeticFollows(source, place, at)) &&
				!/[<>]/.test(source[at - 1] ?? "")
			) {
				// An arithmetic command, which the shell reads as one token when
				// its parentheses close on `))`, and else as a subshell in a
				// subshell; a process substitution's subshell is none.
				if (arithmeticCloses(source, at + 2, lookedAhead)) {
					push("((");
					depth += 1;
				} else push("(", "(");
				at += 2;
				// A reserved word before it has ended.
				word = false;
			} else if (char === "(" && !word && place?.pattern === true) {
				// A case's pattern may open with a `(`, which opens nothing.
				at += 1;
			} else if (char === "(" && word && place && inEndsAt(source, place, at)) {
				// An `in` the `(` ends opens the patterns, the first with it.
				inRead(place);
				at += 1;
				word = false;
			} else if (char === ")" && closesPattern(source, place, at)) {
				// A case's pattern closes, its commands next.
				at += 1;
				word = false;
			} else if (char === "(") {
				// A `$(` is read at its `$`, so an escaped `\$` or the PID before
				// a parenthesis opens no substitution.
				const substitution = /[<>]/.test(source[at - 1] ?? "");
				const compound =
					place !== undefined && assignsCompound(source, place, at);
				push(substitution ? "$(" : "(");
				if (substitution) depth += 1;
				// A compound assignment's list, where bash reads a `[` starting a
				// word as a subscript's.
				if (compound) {
					place.compoundAt = at;
					while (lists.length < level) lists.push(commandStart());
					lists[level] = { ...commandStart(), compound: true };
				}
				at += 1;
				word = false;
			} else if (char === ")") {
				const closes = top === "(" || top === "$(";
				if (nested && level === 0) return at;
				// A compound assignment's list closing leaves its word under way,
				// as bash reads `a=(x)#` on.
				const compound = top === "(" && lists[level]?.compound === true;
				const closed = closes ? pop() : undefined;
				if (closed === "$(") depth -= 1;
				word = closed === "$(" || compound;
				at += 1;
				// A `$((` read as a substitution closes on this one `)`.
				if (inside && open.length === 0) return at;
			} else {
				// A subscript, like bash's, runs on past its line.
				if (char === "\n") lineEnds(at);
				// Only bash's blanks and operators end a word: a carriage return or
				// a form feed is its text.
				word = !/[ \t\n;&|<>]/.test(char);
				at += 1;
			}
		}
		return at;
	};

	/** A double-quoted string from past its quote, to past its close. */
	const quoted = (from: number): number => {
		let at = from;
		while (at < source.length && source[at] !== '"') {
			const char = source[at];
			if (char === "\\" || source.startsWith("$$", at)) at += 2;
			else if (
				spans &&
				source.startsWith("$((", at) &&
				arithmeticCloses(source, at + 3, lookedAhead)
			) {
				const outside = depth;
				depth += 1;
				at = commands(at + 3, true, "$((");
				depth = outside;
			} else if (char === "$" && source[at + 1] === "(") {
				// What the substitution leaves open closes with it.
				const outside = depth;
				depth += 1;
				at = commands(at + 2, true) + 1;
				depth = outside;
			} else if (char === "`") {
				const close = source.indexOf("`", at + 1);
				at = close < 0 ? source.length : close + 1;
			} else at += 1;
		}
		return Math.min(at + 1, source.length);
	};

	commands(0, false);
	return { heredocs, comments, ansi, spent: lookedAhead.spent };
}

/**
 * What `scan` has open: a subshell, a substitution, an expansion,
 * arithmetic (`$[`, a bracket inside one, `((`, `$((` and a parenthesis
 * inside any), and an array subscript.
 */
type Open = "(" | "$(" | "${" | "$[" | "[" | "((" | "$((" | "a(" | "a[";

/** Whether `kind` opens a command list: a subshell or a substitution. */
function listOpens(kind: Open): boolean {
	return kind === "(" || kind === "$(";
}

/**
 * How many steps {@link arithmeticCloses} takes looking past a `((` or
 * `$((` for its close, every lookahead nested in it included, before
 * reading it as arithmetic: past any arithmetic command a person writes,
 * and few enough that a line of nested ones is walked in milliseconds.
 */
const ARITHMETIC_LOOKAHEAD = 4096;

/**
 * How deep {@link arithmeticCloses} follows parentheses and quotes, and
 * lookaheads nested in one another, before reading arithmetic, so a line
 * of nested ones is never followed to its end from each.
 */
const ARITHMETIC_DEPTH = 64;

/**
 * What one scan's lookaheads have read: each answer, and whether one ran
 * past its bounds.
 */
interface LookedAhead {
	readonly read: Map<number, boolean>;
	spent: boolean;
}

/**
 * One lookahead's bounds, shared by every lookahead nested in it: what
 * the scan's lookaheads read, the steps left and how deep the nesting
 * stands.
 */
interface Lookahead {
	readonly looked: LookedAhead;
	left: number;
	nested: number;
}

/** What `scan` reads as arithmetic, whose `#` and `<<` are text. */
const ARITHMETIC: ReadonlySet<Open> = new Set([
	"$[",
	"[",
	"((",
	"$((",
	"a(",
	"a[",
]);

/**
 * Whether the parentheses from `from`, just past a `((` or `$((`, close
 * on `))`, as bash looks ahead to read them as arithmetic: it counts
 * parentheses past quotes, escapes and a substitution's comments to the
 * one closing the second, and reads arithmetic only when another `)`
 * follows it.
 *
 * Where this reading can't follow bash, a heredoc inside a substitution,
 * it answers arithmetic, where a `#` and a `<<` are text. `looked` keeps
 * each answer, so a `((` one lookahead already read, nested in it, is
 * never walked again.
 *
 * A lookahead past {@link ARITHMETIC_LOOKAHEAD} or {@link ARITHMETIC_DEPTH}
 * answers arithmetic as a guess, and marks the scan spent, past which
 * every lookahead in it answers the same at once. A guess may misread a
 * comment, and its answer, kept, another lookahead from the same place,
 * so a spent scan's line is also searched by pattern (see
 * {@link lookaheadSpent}); the bound keeps nested ones from making the
 * walk quadratic.
 */
function arithmeticCloses(
	source: string,
	from: number,
	looked: LookedAhead,
): boolean {
	return closesWithin(source, from, {
		looked,
		left: ARITHMETIC_LOOKAHEAD,
		nested: 0,
	});
}

/** {@link arithmeticCloses} within the bounds `walk` shares. */
function closesWithin(source: string, from: number, walk: Lookahead): boolean {
	if (walk.looked.spent) return true;
	const known = walk.looked.read.get(from);
	if (known !== undefined) return known;
	const closes = closingWalk(source, from, walk);
	walk.looked.read.set(from, closes);
	return closes;
}

/**
 * Whether reading `source` ran a lookahead past its bounds, so where a
 * `#` comments in it is a guess and the line is searched by pattern too.
 */
export function lookaheadSpent(source: string, lines: OpenerLines): boolean {
	return scan(source, lines).spent;
}

/** {@link arithmeticCloses}'s walk, within the bounds `walk` shares. */
function closingWalk(source: string, from: number, walk: Lookahead): boolean {
	// Each parenthesis open, a substitution's, a subshell's inside one, a
	// compound assignment's, and each double quote.
	const open: ("(" | "$(" | "sub(" | "a(" | '"')[] = ["("];
	// Where the last substitution closed, past which a `#` is its word's.
	let substituted = -1;
	let at = from;
	while (at < source.length) {
		walk.left -= 1;
		if (walk.left < 0 || open.length > ARITHMETIC_DEPTH)
			walk.looked.spent = true;
		if (walk.looked.spent) return true;
		const char = source[at];
		const top = open.at(-1);
		const commands = top === "$(" || top === "sub(" || top === "a(";
		if (char === "\\") at += 2;
		else if (char === "$" && source[at + 1] === "'" && top !== '"') {
			const end = ansiQuoted(source, at + 2);
			if (end === undefined) return false;
			at = end;
		} else if (commands && source.startsWith("<<", at)) return true;
		else if (char === "$" && source[at + 1] === "(") {
			open.push("$(");
			at += 2;
		} else if (char === "`" || (char === "'" && top !== '"')) {
			const close = source.indexOf(char, at + 1);
			if (close < 0) return false;
			at = close + 1;
		} else if (char === '"') {
			if (top === '"') open.pop();
			else open.push('"');
			at += 1;
		} else if (top === '"') at += 1;
		else if (commands && caseStarts(source, at)) return true;
		else if (
			char === "#" &&
			commands &&
			commentAfter(source, at, substituted)
		) {
			const close = source.indexOf("\n", at);
			at = close < 0 ? source.length : close;
		} else if (
			commands &&
			source.startsWith("((", at) &&
			source[at - 1] !== "("
		) {
			// Among commands a `((` is arithmetic only when it closes on `))`,
			// and else a subshell in a subshell, where a `#` comments.
			walk.nested += 1;
			if (walk.nested > ARITHMETIC_DEPTH) walk.looked.spent = true;
			const closes = closesWithin(source, at + 2, walk);
			walk.nested -= 1;
			const opened = closes ? "(" : "sub(";
			open.push(opened, opened);
			at += 2;
		} else {
			// Among commands a lone `(` opens a subshell, still commands, or past
			// an `=` a compound assignment's list, and a `((` or a `$((`
			// arithmetic, which holds no comment.
			if (char === "(" && commands && source[at - 1] === "=") open.push("a(");
			else if (char === "(")
				open.push(subshellAt(source, at, commands) ? "sub(" : "(");
			if (char === ")") {
				// A substitution's or a compound assignment's `)` leaves its word
				// under way.
				const closed = open.pop();
				if (closed === "$(" || closed === "a(") substituted = at;
				if (open.length === 0) return source[at + 1] === ")";
			}
			at += 1;
		}
	}
	return false;
}

/**
 * Whether the `#` at `at`, among commands, starts a comment: it starts a
 * word, after a blank or an operator, read past continued lines as bash
 * deletes them, and not just past the substitution that closed at
 * `substituted`, whose word it goes on.
 */
function commentAfter(
	source: string,
	at: number,
	substituted: number,
): boolean {
	const back = pastContinued(source, at - 1);
	return substituted !== back && /[ \t\n;&|()]/.test(source[back] ?? "");
}

/**
 * Where the character at `at` stands, read back past the continued lines
 * ending there as bash deletes them: a newline continues a line only past
 * a backslash no backslash before it escapes, so `\\` and a newline
 * leave the newline standing.
 */
function pastContinued(source: string, at: number): number {
	let back = at;
	while (source.startsWith(CONTINUED, back - 1)) {
		let slashes = 1;
		while (source[back - 1 - slashes] === "\\") slashes += 1;
		if (slashes % 2 === 0) break;
		back -= CONTINUED.length;
	}
	return back;
}

/**
 * Whether the `(` at `at`, read `among` commands, opens a subshell: a
 * lone one, not half of a `((` or a `$((`, which open arithmetic.
 */
function subshellAt(source: string, at: number, among: boolean): boolean {
	return among && source[at - 1] !== "(" && source[at + 1] !== "(";
}

/**
 * Where a command list stands as `scan` walks it: whether a word
 * starting now would sit where bash reads an assignment, and the word
 * under way, where it started and whether it started there. `previous`
 * is the word before, when it was short enough to be one bash reserves,
 * and `previousAssigns` whether it was an assignment. `step` is where the
 * walk's last step in this list began, `stepBefore` where the one before
 * it did, and `before` whether a word was under way then. A compound assignment's list is `compound`.
 *
 * `redirected` is that a redirection stood in the command, past which
 * bash reserves no word, so `>x do case` runs `do`. `compoundAt` is
 * where a compound assignment's list opened, a word's part rather than
 * a separator.
 *
 * `resume` is whether an assignment could stand before the redirection
 * under way, which it may stand after once its target is read. `cases`
 * counts the `case` commands open, `caseOpening` says a `case` awaits
 * its `in` and `caseWorded` that its word, whatever its spelling, was
 * read, and `pattern` that a pattern is being read, whose `)` closes
 * nothing; `patternJoined` that a `(` or `|` just stood in it, past
 * which `esac` is a pattern's word. `nameOf` is the word whose name ends at `nameAt`, kept so a
 * long word's name is read once however many `[` it holds.
 */
interface CommandPlace {
	assigning: boolean;
	wordAt: number | undefined;
	wordAssigning: boolean;
	previous: string | undefined;
	previousAssigns: boolean;
	step: number | undefined;
	stepBefore?: number;
	before: boolean;
	compound?: true;
	compoundAt?: number;
	redirected?: boolean;
	resume?: boolean;
	cases: number;
	caseOpening: boolean;
	caseWorded?: boolean;
	pattern: boolean;
	patternJoined?: boolean;
	nameOf?: number;
	nameAt?: number;
}

/**
 * The place of the command list the walk is in at `at`, `level`
 * subshells and substitutions deep, first followed past the walk's last
 * step in it: a word starting or ending there, or a separator.
 */
function placeIn(
	lists: CommandPlace[],
	level: number,
	source: string,
	word: boolean,
	at: number,
): CommandPlace {
	// A list closed since is gone; one opened since starts a command.
	lists.length = Math.min(lists.length, level + 1);
	while (lists.length < level) lists.push(commandStart());
	const place = lists[level] ?? commandStart();
	lists[level] = place;
	// A continued line is read as though it weren't there, so it's no step,
	// and the `;` either side of one make a `;;`.
	if (source.startsWith(CONTINUED, at)) return place;
	if (place.step !== undefined) {
		const char = source[place.step] ?? "";
		if (!place.before && word) {
			place.wordAt = place.step;
			place.wordAssigning = place.assigning;
		} else if (place.before && !word && place.wordAt !== undefined) {
			const ended = reservable(source, place.wordAt, place.step);
			const assigns = assignsAt(source, place.wordAt, place.step);
			const compounded = place.compoundAt === place.step;
			if (char === " " || char === "\t" || compounded) {
				// A redirection's target read, what stood before it stands again.
				place.assigning =
					place.resume ??
					(place.wordAssigning && keepsAssigning(assigns, ended, place));
				place.resume = undefined;
			}
			caseRead(place, ended);
			place.patternJoined = false;
			place.previous = ended;
			place.previousAssigns = assigns;
			place.wordAt = undefined;
		}
		// An operator's second character is its own step just past its first,
		// which an escaped one never is.
		const { step, stepBefore } = place;
		const after = (first: RegExp): boolean => {
			const back = pastContinued(source, step - 1);
			return stepBefore === back && first.test(source[back] ?? "");
		};
		// A redirection's `>&`, `<&` and `>|` are one operator.
		const redirecting = /[&|]/.test(char) && after(/[<>]/);
		const compounded = char === "(" && place.compoundAt === step;
		if (!word && /[;&|\n()]/.test(char) && !redirecting && !compounded) {
			place.assigning = true;
			place.previous = undefined;
			place.previousAssigns = false;
			place.redirected = false;
			place.resume = undefined;
			// A `case` takes its word and `in` with no separator but lines.
			if (char !== "\n") place.caseOpening = false;
			// Only a pattern's `)` closes in this list.
			if (char === ")") place.pattern = false;
			place.patternJoined = place.pattern && /[(|]/.test(char);
			// `;;`, `;&` and `;;&` end a case's commands, a pattern next.
			if (/[;&]/.test(char) && place.cases > 0 && after(/;/))
				place.pattern = true;
		} else if (!word && /[<>]/.test(char)) {
			// Bash takes assignments and redirections in any order before a
			// command's name.
			place.resume ??= place.assigning;
			place.assigning = false;
			place.redirected = true;
		}
	}
	place.stepBefore = place.step;
	place.step = at;
	place.before = word;
	return place;
}

/**
 * The word from `from` to `to` as bash reads it for a reserved word,
 * its continued lines deleted, when short enough to be one; a long one
 * is read whole only past a continued line, once as it ends.
 */
function reservable(
	source: string,
	from: number,
	to: number,
): string | undefined {
	// Read no further than a reserved word's length, so a long word costs
	// no more than a short one however often it's asked about.
	let read = "";
	let at = from;
	while (at < to) {
		if (source.startsWith(CONTINUED, at)) at += CONTINUED.length;
		else {
			read += source[at];
			at += 1;
			if (read.length > RESERVED_LENGTH) return undefined;
		}
	}
	return read;
}

/** A command list's place before its first step: a command's start. */
function commandStart(): CommandPlace {
	return {
		assigning: true,
		wordAt: undefined,
		wordAssigning: false,
		previous: undefined,
		previousAssigns: false,
		step: undefined,
		before: false,
		cases: 0,
		caseOpening: false,
		pattern: false,
	};
}

/**
 * Follow a `case` through the word `ended` that just ended: a `case`
 * starting a command awaits its `in`, which opens its patterns, and an
 * `esac` starting a command or a pattern closes it.
 */
function caseRead(place: CommandPlace, ended: string | undefined): void {
	if (ended === "case" && reservedHere(place)) {
		place.caseOpening = true;
		place.caseWorded = false;
	} else if (place.caseOpening) {
		// Its word is the one just past it, and `in` the next.
		if (place.caseWorded !== true) {
			place.caseWorded = true;
			return;
		}
		place.caseOpening = false;
		if (ended === "in") opensPatterns(place);
	} else if (
		ended === "esac" &&
		place.cases > 0 &&
		(place.pattern ? place.patternJoined !== true : reservedHere(place))
	) {
		place.cases -= 1;
		place.pattern = false;
	}
}

/** A case's `in` read, opening its patterns. */
function opensPatterns(place: CommandPlace): void {
	place.cases += 1;
	place.pattern = true;
}

/**
 * Whether the word under way, ended by the `(` at `at`, is the `in` of a
 * `case` awaiting it, as in `case x in(x)`.
 */
function inEndsAt(source: string, place: CommandPlace, at: number): boolean {
	return (
		place.caseOpening &&
		place.caseWorded === true &&
		place.wordAt !== undefined &&
		reservable(source, place.wordAt, at) === "in"
	);
}

/** An `in` a `(` ended read: the word is done and the patterns open. */
function inRead(place: CommandPlace): void {
	place.caseOpening = false;
	opensPatterns(place);
	place.previous = "in";
	place.previousAssigns = false;
	place.wordAt = undefined;
}

/**
 * Whether a word ending now was read where bash reserves one: a
 * command's first, or the first past a reserved word a command may
 * follow, as `keepsAssigning` reads them (`time -p`, `time --` and a
 * `coproc`'s name included). Past an assignment or a redirection it's a
 * program's name.
 */
function reservedHere(place: CommandPlace): boolean {
	return (
		place.compound !== true &&
		place.redirected !== true &&
		place.wordAssigning &&
		!place.previousAssigns &&
		// The word past `function` is its name, whatever it spells.
		place.previous !== "function"
	);
}

/**
 * Whether a `case` starts at `at`, a word of its own after a blank or a
 * separator, whose patterns' `)` a parenthesis count can't follow.
 */
function caseStarts(source: string, at: number): boolean {
	if (source[at] !== "c" || !/[\s;&|(]/.test(source[at - 1] ?? ""))
		return false;
	// Read as bash does, its continued lines deleted.
	const word = "case ";
	let end = at;
	let read = "";
	while (read.length < word.length && end < source.length) {
		if (source.startsWith(CONTINUED, end)) end += CONTINUED.length;
		else {
			read += source[end];
			end += 1;
		}
	}
	return read.startsWith("case") && /\s/.test(read.at(-1) ?? "");
}

/**
 * Whether the `)` at `at` closes a case's pattern: one is being read and
 * the word under way isn't the `esac` closing the case.
 */
function closesPattern(
	source: string,
	place: CommandPlace | undefined,
	at: number,
): place is CommandPlace {
	if (place?.pattern !== true) return false;
	return (
		place.wordAt === undefined ||
		place.patternJoined === true ||
		reservable(source, place.wordAt, at) !== "esac"
	);
}

/**
 * Whether a `((` at `at` follows a word bash reserves, with no blank
 * between, after which it reads arithmetic as it would after one, as in
 * `if((`, `for((`, `time -p((` and a `coproc`'s name. The word is read
 * as bash reads it, its continued lines deleted.
 */
function arithmeticFollows(
	source: string,
	place: CommandPlace | undefined,
	at: number,
): boolean {
	if (place?.wordAt === undefined || !place.wordAssigning) return false;
	const word = reservable(source, place.wordAt, at);
	return word === "for" || keepsAssigning(false, word, place);
}

/**
 * Whether the `[` at `at` opens an array subscript: the word under way
 * is a bare name, started where bash reads an assignment, or the `[`
 * starts a word in a compound assignment's list. Anywhere else, a
 * declaring builtin's word included, it's a glob's.
 */
function subscripted(
	source: string,
	place: CommandPlace,
	word: boolean,
	at: number,
): boolean {
	if (!word) return place.compound === true;
	// A case's pattern is a word, never an assignment.
	if (place.pattern) return false;
	if (place.wordAt === undefined || !place.wordAssigning) return false;
	if (place.nameOf !== place.wordAt) {
		place.nameOf = place.wordAt;
		place.nameAt = nameEnd(source, place.wordAt);
	}
	return place.nameAt === at;
}

/**
 * Whether the `(` at `at` opens a compound assignment's list: the word
 * under way assigns, started where bash reads an assignment, and ends
 * on its `=`. Past `function` the word is a name, its `(` the name's.
 */
function assignsCompound(
	source: string,
	place: CommandPlace,
	at: number,
): boolean {
	return (
		place.wordAt !== undefined &&
		place.wordAssigning &&
		place.previous !== "function" &&
		source[at - 1] === "=" &&
		assignsAt(source, place.wordAt, at)
	);
}

/**
 * Whether a word ended by a blank leaves the next where an assignment
 * may stand: an assignment, or past none, a reserved word a command may
 * follow (`time`'s `-p` and `--` included) or the name `coproc` or
 * `function` gives, however long, as bash's `reserved_word_acceptable`
 * reads them. Past an assignment or a redirection a reserved word is a
 * program's name. `ended` is the word as bash reads it for a reserved
 * word, none when too long to be one.
 */
function keepsAssigning(
	assigns: boolean,
	ended: string | undefined,
	before: Pick<CommandPlace, "previous" | "previousAssigns" | "redirected">,
): boolean {
	if (assigns) return true;
	if (before.previousAssigns || before.redirected === true) return false;
	const { previous } = before;
	if (previous === "function") return true;
	if (previous === "coproc")
		return ended === undefined || !NAMES_NEXT.has(ended);
	if (ended === undefined) return false;
	return (
		ASSIGNABLE_AFTER.has(ended) ||
		(ended === "-p" && previous === "time") ||
		(ended === "--" && (previous === "time" || previous === "-p"))
	);
}

/**
 * The reserved words whose next word is a subject, a name or a test's
 * rather than a command, so past `coproc` they start the command, naming
 * nothing.
 */
const NAMES_NEXT: ReadonlySet<string> = new Set([
	"case",
	"for",
	"select",
	"[[",
]);

/**
 * Whether the word from `from` to `to` assigns, its name subscripted or
 * not, read without copying it unless its name is subscripted.
 */
function assignsAt(source: string, from: number, to: number): boolean {
	const end = nameEnd(source, from);
	if (end === undefined || end >= to) return false;
	if (source[end] === "[")
		return SUBSCRIPTED_ASSIGNMENT.test(
			source.slice(from, to).replaceAll(CONTINUED, ""),
		);
	return source.startsWith("=", end) || source.startsWith("+=", end);
}

/**
 * Where a name starting at `from` ends, if one starts there. Bash
 * deletes a continued line's backslash and newline before it reads a
 * word, so a name runs on past each.
 */
function nameEnd(source: string, from: number): number | undefined {
	let at = from;
	while (source.startsWith(CONTINUED, at)) at += CONTINUED.length;
	NAME.lastIndex = at;
	if (!NAME.test(source)) return undefined;
	let end = NAME.lastIndex;
	while (source.startsWith(CONTINUED, end)) {
		NAME_GOES_ON.lastIndex = end + CONTINUED.length;
		NAME_GOES_ON.test(source);
		end = NAME_GOES_ON.lastIndex;
	}
	return end;
}

/** A line continued, which bash deletes before it reads a word. */
const CONTINUED = "\\\n";

/** A shell name, matched where its `lastIndex` says. */
const NAME = /[A-Za-z_]\w*/y;

/** The rest of a name past a continued line, matched as `NAME` is. */
const NAME_GOES_ON = /\w*/y;

/** A word that assigns to a subscripted name. */
const SUBSCRIPTED_ASSIGNMENT = /^[A-Za-z_]\w*\[[\s\S]*\]\+?=/;

/** The longest word bash reserves, past which a word is read as none. */
const RESERVED_LENGTH = 8;

/** The reserved words a command, and so an assignment, may follow. */
const ASSIGNABLE_AFTER: ReadonlySet<string> = new Set([
	"if",
	"then",
	"elif",
	"else",
	"while",
	"until",
	"do",
	"!",
	"{",
	"time",
	"coproc",
	"function",
]);

/**
 * A `$'...'` string from past its quote, to past its close, where a
 * backslash escapes what follows it, a quote included; none when it
 * never closes.
 */
function ansiQuoted(source: string, from: number): number | undefined {
	let at = from;
	while (at < source.length && source[at] !== "'")
		at += source[at] === "\\" ? 2 : 1;
	return at < source.length ? at + 1 : undefined;
}

/**
 * The line with each `$'...'` string, which the command model doesn't
 * know, made a plain single-quoted one: each escape read as bash reads
 * it (ansi-escapes.ts), and an apostrophe closed, double-quoted and
 * reopened, as {@link inlined} does.
 */
export function ansiUnquoted(source: string, lines: OpenerLines): string {
	let line = "";
	let at = 0;
	for (const span of scan(source, lines).ansi) {
		const inner = ansiDecoded(source.slice(span.start + 2, span.end - 1));
		line += `${source.slice(at, span.start)}'${inner.replaceAll("'", `'"'"'`)}'`;
		at = span.end;
	}
	return line + source.slice(at);
}

/** Where each heredoc's body is in a line, to be passed over as data. */
function bodiesOf(
	source: string,
	lines: OpenerLines,
): (at: number) => Span | undefined {
	const { heredocs } = scan(source, lines);
	return (at) =>
		heredocs.find((heredoc) => at >= heredoc.start && at < heredoc.end);
}

/**
 * The line without its comments: a `#` starting a word outside quotes,
 * to the end of its line, outside a heredoc's body.
 */
export function uncommented(source: string, lines: OpenerLines): string {
	let line = "";
	let at = 0;
	for (const comment of scan(source, lines).comments) {
		line += source.slice(at, comment.start);
		at = comment.end;
	}
	return line + source.slice(at);
}

/**
 * The line with each heredoc made a here-string of its body, quoted as
 * data, the rest of its opener line kept after it, and every body opened
 * on that line passed over after the line. An apostrophe in
 * the body is closed, double-quoted and reopened, since the command
 * model reads no backslash escape outside quotes. That can't be read
 * inside double quotes, so a heredoc in a substitution there is left
 * bodiless: what the substitution runs is read from the line as it was
 * (see {@link flatten}), where the heredoc is made a here-string again.
 * An opener line a substitution carries past a newline holds the
 * heredocs opened inside it, bodies and all, which are inlined in turn.
 */
export function inlined(source: string, lines: OpenerLines): string {
	const heredocs = [...scan(source, lines).heredocs].sort(
		(a, b) => a.index - b.index,
	);
	// Each opener line not yet passed, innermost last: where it ends, and
	// the end of the last body opened on it.
	const openers: { lineEnd: number; end: number }[] = [];
	let line = "";
	let at = 0;
	const pass = (opener: { lineEnd: number; end: number }) => {
		line += source.slice(at, opener.lineEnd);
		at = opener.end;
	};
	for (const heredoc of heredocs) {
		while (
			(openers.at(-1)?.lineEnd ?? Number.POSITIVE_INFINITY) <= heredoc.index
		)
			pass(openers.pop() ?? heredoc);
		const body = heredoc.nested
			? "x"
			: `'${heredoc.body.replaceAll("'", `'"'"'`)}'`;
		line += `${source.slice(at, heredoc.index)}<<< ${body}`;
		at = heredoc.openerEnd;
		const innermost = openers.at(-1);
		if (innermost !== undefined && innermost.lineEnd === heredoc.lineEnd)
			innermost.end = heredoc.end;
		else openers.push({ lineEnd: heredoc.lineEnd, end: heredoc.end });
	}
	for (const opener of openers.reverse()) pass(opener);
	return line + source.slice(at);
}

/**
 * What each unquoted heredoc's body runs: the substitutions in it, which
 * the shell expands as it does in double quotes, though a `"` in a body
 * is only a character.
 */
export function heredocRuns(source: string, lines: OpenerLines): string[] {
	return scan(source, lines)
		.heredocs.filter((heredoc) => !heredoc.quoted)
		.flatMap(
			(heredoc) =>
				expanded(
					heredoc.body,
					0,
					() => undefined,
					() => false,
				).substituted,
		);
}

/** The line with its structure flattened, and what its double quotes run. */
export function flatten(source: string, lines: OpenerLines): Flattened {
	const bodyAt = bodiesOf(source, lines);
	const substituted: string[] = [];
	let line = "";
	let at = 0;
	let starts = true;
	while (at < source.length) {
		const body = bodyAt(at);
		if (body) {
			line += source.slice(at, body.end);
			at = body.end;
			continue;
		}
		const char = source[at] ?? "";
		const next = source[at + 1];
		if (char === "\\") {
			line += source.slice(at, at + 2);
			at += 2;
			starts = false;
		} else if (char === "'") {
			const end = source.indexOf("'", at + 1);
			const close = end < 0 ? source.length : end + 1;
			line += source.slice(at, close);
			at = close;
			starts = false;
		} else if (char === '"') {
			const quoted = doubleQuoted(source, at, bodyAt);
			line += quoted.text;
			substituted.push(...quoted.substituted);
			at = quoted.end;
			starts = false;
		} else if (char === "$" && next === "{") {
			const end = source.indexOf("}", at);
			const close = end < 0 ? source.length : end + 1;
			line += source.slice(at, close);
			at = close;
			starts = false;
		} else if (char === "$" && next === "(") {
			line += "\n";
			at += 2;
			starts = true;
		} else if (
			char === "`" ||
			char === "(" ||
			char === ")" ||
			(char === "{" && /\s/.test(next ?? "")) ||
			(char === "}" && starts)
		) {
			line += "\n";
			at += 1;
			starts = true;
		} else if (BREAKS.has(char)) {
			line += char;
			at += 1;
			starts = true;
		} else if (/\s/.test(char)) {
			line += char;
			at += 1;
		} else if (starts) {
			const word = BARE.exec(source.slice(at))?.[0];
			if (word !== undefined && CONTROL.has(word)) {
				line += " ";
				at += word.length;
			} else {
				starts = false;
			}
		} else {
			line += char;
			at += 1;
		}
	}
	return { line, substituted };
}

/**
 * A double-quoted string from its opening quote: its text, with each
 * substitution in it left as a placeholder word, what each substitution
 * runs, and where the string ends.
 */
function doubleQuoted(
	source: string,
	open: number,
	bodyAt: (at: number) => { end: number } | undefined,
): { text: string; substituted: string[]; end: number } {
	const inner = expanded(source, open + 1, bodyAt, (char) => char === '"');
	return {
		text: `"${inner.text}"`,
		substituted: inner.substituted,
		end: Math.min(inner.end + 1, source.length),
	};
}

/**
 * Text the shell expands, from `from` to where `closes` says it ends:
 * its text, with each substitution in it left as a placeholder word,
 * what each substitution runs, and where the text ends.
 */
function expanded(
	source: string,
	from: number,
	bodyAt: (at: number) => { end: number } | undefined,
	closes: (char: string) => boolean,
): { text: string; substituted: string[]; end: number } {
	const substituted: string[] = [];
	let text = "";
	let at = from;
	while (at < source.length && !closes(source[at] ?? "")) {
		const char = source[at] ?? "";
		if (char === "\\") {
			text += source.slice(at, at + 2);
			at += 2;
		} else if (char === "$" && source[at + 1] === "(") {
			const close = closing(source, at + 1, bodyAt);
			substituted.push(source.slice(at + 2, close));
			text += "x";
			at = close + 1;
		} else if (char === "`") {
			const end = source.indexOf("`", at + 1);
			const close = end < 0 ? source.length : end;
			substituted.push(source.slice(at + 1, close));
			text += "x";
			at = close + 1;
		} else {
			text += char;
			at += 1;
		}
	}
	return { text, substituted, end: at };
}

/**
 * Where the parenthesis opened at `open` closes, past quotes and heredoc
 * bodies, or the end of the line when it never does.
 */
function closing(
	source: string,
	open: number,
	bodyAt: (at: number) => { end: number } | undefined,
): number {
	let depth = 0;
	let at = open;
	while (at < source.length) {
		const body = bodyAt(at);
		if (body) {
			at = body.end;
			continue;
		}
		const char = source[at];
		if (char === "\\") at += 2;
		else if (char === "'" || char === '"') {
			const end = source.indexOf(char, at + 1);
			at = end < 0 ? source.length : end + 1;
		} else {
			if (char === "(") depth += 1;
			if (char === ")") {
				depth -= 1;
				if (depth === 0) return at;
			}
			at += 1;
		}
	}
	return source.length;
}
