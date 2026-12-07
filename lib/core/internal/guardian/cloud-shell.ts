/**
 * The simple commands a shell script runs, as the production cloud gate
 * reads them: each command's words, and which of them were quoted.
 *
 * The gate asks only where a cloud program runs, so it has to find every
 * command a script runs, and only those. Commands inside `$( )`,
 * backticks, `( )` subshells and `<( )` or `>( )` run as surely as the
 * rest, and the command such a one stands in goes on past it, as do those
 * after a lone `&`, a line continued with a backslash, a script handed to
 * `bash -c`, `eval`, `trap` or a shell's heredoc, a quoted command handed to a
 * runner such as `watch` or to `gcloud compute ssh --command`, and every
 * quoted word, heredoc and here-string on a line that pipes into a shell,
 * as `cat <<EOF | bash` does. So does what the shell that writes a
 * heredoc runs in its body, whatever the heredoc is fed to: each `$( )`,
 * backtick pair and default under an unquoted name. Past those, a quoted
 * word or a heredoc fed to anything else is data: a commit message or a
 * file that mentions `gcloud` runs nothing. Bash takes a `$'...'` whole
 * for its text and a `$"..."` without its `$`, so a command that holds
 * one is read once more with each as bash has it.
 *
 * It is a reader for one judgement, not a shell: where it can't tell,
 * it finds more commands rather than fewer, since a command it finds and
 * shouldn't only asks.
 */

import { type ReadBudget, spend } from "./cloud-read-budget.ts";
import {
	apart,
	begun,
	below,
	DEEPEST,
	flatPast,
	Group,
	handedOn,
	keep,
	keptAt,
	type Looked,
	mark,
	nonePast,
	type Past,
	paidAt,
	putBefore,
	type Reading,
	saidIn,
	UNREAD,
	unread,
	within,
} from "./cloud-shell-beside.ts";
import {
	backslashed,
	backtickEnd,
	beforeJoins,
	bodyLines,
	bracketEnd,
	closing,
	closingSoon,
	commandsEnd,
	dollarQuote,
	heredocNamed,
	mayEnd,
	parameterEnd,
	pastJoins,
	ticked,
} from "./cloud-shell-ends.ts";
import {
	feedsAShell,
	type Heredoc,
	handedBy,
	runsItsFile,
	type ShellCommand,
	type ShellWord,
} from "./cloud-shell-hands.ts";
import { fileAt, heldTo, mayOpen, onFrom } from "./cloud-shell-quoted.ts";

export {
	lengthOf,
	type ReadBudget,
	ReadBudgetSpent,
	spend,
	withinBudget,
} from "./cloud-read-budget.ts";
export {
	type Reading,
	type ShellReading,
	UNREAD,
} from "./cloud-shell-beside.ts";
export {
	positionals,
	programName,
	type ShellCommand,
	type ShellWord,
} from "./cloud-shell-hands.ts";

/**
 * Every simple command one `reading` of `script` finds, in order;
 * `fed` where a pipe feeds its first command, as it does the inside
 * of a `>( )`, or each line is what a shell is handed to run.
 */
export function shellCommands(
	script: string,
	depth = 0,
	budget?: ReadBudget,
	reading: Reading = { ...UNREAD },
	past: Past = nonePast(),
	starts?: Set<number>,
	fed?: "pipe" | "shell",
): ShellCommand[] {
	const ends = begun(reading, past, script, depth, starts);
	if (!ends) return flatPast(past, script, depth, budget, reading);
	// A text read here before is said as it was; main pays what that first cost.
	const before = keptAt(past, depth);
	const came = budget?.left ?? 0;
	let cost = script.length + 1;
	if (before) cost = reading.asMain ? paidAt(past, depth) : before.length + 1;
	spend(budget, cost);
	reading.again ||= before !== undefined;
	if (before) return before;
	if (reading.work !== undefined) reading.work += script.length;
	const reader = new Reader(script, depth, budget, reading, past);
	reader.starts = starts;
	reader.fed = fed;
	reader.read();
	const found: ShellCommand[] = [];
	for (const [at, command] of reader.commands.entries()) {
		found.push(command);
		// Main looked through each anew, and paid for it as before.
		const plain = past.plain.get(command);
		if (reading.asMain) spend(budget, plain ?? 0);
		if (plain !== undefined) continue;
		const from = budget?.left ?? 0;
		const handed = (text: string, deeper = 0) => {
			// Read flat, an `eval` is no word: what stands after a later
			// one was read with the one before it, so is not read again.
			if (depth + deeper > DEEPEST) return [];
			const whole = handedOn(past, text, depth);
			return shellCommands(text, depth + 1 + deeper, budget, reading, whole);
		};
		const on = handedBy(command, budget, handed, reading, reader, at, depth);
		for (const one of on ?? []) found.push(one);
		if (!on && depth > 0) past.plain.set(command, from - (budget?.left ?? 0));
	}
	keep(past, depth, found, came - (budget?.left ?? 0));
	ends();
	return found;
}

/** Reads one script's commands, character by character. */
class Reader {
	readonly commands: ShellCommand[] = [];
	private words: ShellWord[] = [];
	private piped = false;
	private text = "";
	private quoted = false;
	private inWord = false;
	/** Where in the word's text the `$` of a name the shell fills in stands. */
	private fills = -1;
	private heredocs: Heredoc[] = [];
	private at = 0;
	/** Where this line's commands start, to tell whether it pipes into a shell. */
	private lineStart = 0;
	/** This line's here-strings fed to no shell, read if a pipe leads to one. */
	private lineStrings: string[] = [];
	/**
	 * What becomes of the word after a redirection: a file's name is
	 * dropped, a here-string read as a script when a shell is fed it.
	 */
	private target: "file" | "string" | undefined;

	private readonly script: string;
	private readonly depth: number;
	private readonly budget: ReadBudget | undefined;
	private readonly reading: Reading;
	/** Whether this reads the inside of a `${ command; }`, to its `}`. */
	private readonly braced: boolean;
	/** How many `{ ...; }` stand open in it. */
	private open = 0;
	/** What the command's words so far say of a brace in it. */
	private readonly group = new Group();
	/** Where the script stands, and how far the readings beside got. */
	private readonly past: Past;
	/** What it looked up of the `${` in its double quotes (`heldTo`). */
	private readonly looked: Looked = {};
	/** Where to say each line it came to between two commands. */
	starts: Set<number> | undefined;
	/** How the script is fed ({@link shellCommands}). */
	fed: "pipe" | "shell" | undefined;

	constructor(
		script: string,
		depth: number,
		budget: ReadBudget | undefined,
		reading: Reading,
		past: Past,
		braced = false,
	) {
		this.script = script;
		this.depth = depth;
		this.budget = budget;
		this.reading = reading;
		this.past = past;
		this.braced = braced;
	}

	read(): void {
		const s = this.script;
		this.piped = this.fed === "pipe";
		while (this.at < s.length) {
			const c = s[this.at] ?? "";
			const next = s[this.at + 1] ?? "";
			if (`'"`.includes(c) || (c === "\\" && next !== "\n")) this.named();
			if (c === "$" && `'"`.includes(next)) this.named();
			const closes = c === "}" && this.closes();
			if (closes && this.open === 0) break;
			if (closes) this.stepOut();
			else if (c === "\\") this.escaped(next);
			else if (c === "'") this.singleQuoted();
			else if (c === '"') this.doubleQuoted();
			else if (c === "$" && next === "$" && this.reading.asBash)
				this.add("$$", 2);
			else if (c === "$" && (next === "'" || next === '"'))
				this.dollarQuoted(next);
			else if (c === "$") this.dollar(next);
			else if (c === "`") this.backticks();
			else if (c === "(" && this.listed()) this.list();
			else if (this.substitutes(c)) this.substituted(pastJoins(s, this.at + 1));
			else if (c === "(" && !this.inWord) this.subshell();
			else if (c === "#" && !this.inWord) this.comment();
			else if (c === " " || c === "\t") this.space();
			else if (c === "\n") this.newline();
			else if (c === "<" && next === "<" && s[this.at + 2] !== "<")
				this.heredoc();
			else if (c === "<" || c === ">" || (c === "&" && next === ">"))
				this.redirection();
			else if (";|&)".includes(c)) this.operator(c, next);
			else this.add(c, 1);
		}
		this.endCommand(false);
		this.endLine(this.pipesToAShell());
	}

	/** Whether a command on this line is a shell a pipe feeds. */
	private pipesToAShell(): boolean {
		if (this.fed === "shell") return true;
		return this.commands
			.slice(this.lineStart)
			.some((command) => command.piped && feedsAShell(command.words));
	}

	/**
	 * Ends a line: where it pipes into a shell, what it sends may be the
	 * script, so its quoted words and here-strings are read as one.
	 */
	private endLine(piped: boolean): void {
		const line = this.commands.slice(this.lineStart);
		const strings = this.lineStrings;
		this.lineStrings = [];
		if (piped) {
			for (const command of line)
				for (const word of command.words)
					if (word.quoted) this.inner(word.text);
			for (const text of strings) this.inner(text);
		}
	}

	/**
	 * A quote or a backslash ends the name of a `$name` the shell
	 * fills in before it, so it is written `${name}` and no letter
	 * after it reads as the name's. A `$` a quote or a backslash
	 * keeps as written fills nothing in, and stays as it is.
	 */
	private named(): void {
		const name = this.fills < 0 ? "" : this.text.slice(this.fills + 1);
		if (/^\w+$/.test(name))
			this.text = `${this.text.slice(0, this.fills)}\${${name}}`;
		this.fills = -1;
	}

	private add(text: string, length: number): void {
		this.text += text;
		this.inWord = true;
		this.at += length;
	}

	/**
	 * Whether a `}` here closes something in the `${ command; }` being
	 * read, which ends at the first that closes no `{ ...; }` inside
	 * it. After a redirection it names a file.
	 */
	private closes(): boolean {
		if (!this.braced || this.inWord || this.target !== undefined) return false;
		return this.group.closes;
	}

	/** Steps over the `}` of a `{ ...; }` inside a `${ command; }`. */
	private stepOut(): void {
		this.open -= 1;
		this.at += 1;
	}

	private endWord(): void {
		const kept = this.inWord && this.target === undefined;
		const brace = this.braced && !this.quoted && this.text === "{";
		if (kept && brace && this.group.opens) this.open += 1;
		if (kept) {
			this.words.push({ text: this.text, quoted: this.quoted });
			this.group.word(this.text, this.quoted);
		} else if (this.inWord && this.target === "string") {
			if (feedsAShell(this.words)) this.inner(this.text);
			else this.lineStrings.push(this.text);
		}
		if (this.inWord) this.target = undefined;
		this.text = "";
		this.fills = -1;
		this.quoted = false;
		this.inWord = false;
	}

	private endCommand(pipedNext: boolean): void {
		this.endWord();
		this.target = undefined;
		if (this.words.length > 0) {
			this.commands.push({ words: this.words, piped: this.piped });
		}
		// A heredoc keeps the array of the command it feeds, which is
		// whole by now, so the next command starts a fresh one.
		this.words = [];
		this.group.clear();
		this.piped = pipedNext;
	}

	/** A part read as a script of its own; `past` where it is cut whole. */
	private inner(
		code: string,
		past = apart(this.past, code),
		starts?: Set<number>,
		fed?: "pipe" | "shell",
	): void {
		const { depth, budget, reading } = this;
		const deeper = depth + 1;
		this.put(shellCommands(code, deeper, budget, reading, past, starts, fed));
	}

	/**
	 * Reads a backtick pair's inside as it stands, as it always was,
	 * and beside that as bash hands it on, outside double quotes and
	 * inside them, where a backslash comes off a double quote too:
	 * which of them bash does here is a guess.
	 */
	private ticks(inside: string): void {
		const from = this.commands.length;
		this.inner(inside);
		if (this.past.alone) return;
		for (const way of new Set([ticked(inside), ticked(inside, true)]))
			if (way !== inside) this.put(this.beside(from, () => this.inner(way)));
	}

	/** Adds each of `found`, one at a time: more than a call takes. */
	private put(found: readonly ShellCommand[]): void {
		for (const one of found) this.commands.push(one);
	}

	private escaped(next: string): void {
		// A backslash before a newline joins the lines into one command.
		if (next === "\n") this.at += 2;
		else if (next) {
			this.quoted = true;
			this.add(next, 2);
		} else this.at += 1;
	}

	private singleQuoted(): void {
		const end = this.script.indexOf("'", this.at + 1);
		const stop = end < 0 ? this.script.length : end;
		this.quoted = true;
		this.text += this.script.slice(this.at + 1, stop);
		this.inWord = true;
		this.at = stop + 1;
	}

	/**
	 * A `$'...'`, which bash takes whole for its text, or a `$"..."`,
	 * which it takes without its `$`: read so in a reading made for
	 * it, and as a `$` behind a backslash before a quote in any other
	 * but the gate's first, since a bare one would read as a name's.
	 */
	private dollarQuoted(quote: string): void {
		this.reading.met = true;
		if (!this.reading.asBash) this.add(this.reading.asMain ? "$" : "\\$", 1);
		else if (quote === '"') this.at += 1;
		else {
			const { end, text } = dollarQuote(this.script, this.at + 1);
			this.quoted = true;
			this.add(text, end + 1 - this.at);
		}
	}

	private doubleQuoted(): void {
		const s = this.script;
		let [i, held] = [this.at + 1, -1];
		const { reading, looked } = this;
		while (i < s.length && (s[i] !== '"' || i < held)) {
			const ran = s[i] === "$" ? this.ran(s, i, this.past) : undefined;
			if (s[i] === "$" && i > held) held = heldTo(reading, s, i, looked);
			if (s[i] === "\\" && i + 1 < s.length) {
				this.text += backslashed(s[i + 1] ?? "", this.reading.asBash);
				i += 2;
			} else if (ran !== undefined) {
				this.text += "$(…)";
				i = ran + 1;
			} else if (s[i] === "`") {
				const end = backtickEnd(s, i);
				this.ticks(s.slice(i + 1, end));
				this.text += "$(…)";
				i = end + 1;
			} else {
				if (s[i] === "$") this.fills = this.text.length;
				// Bash takes a held `"` off, as the readers of a word expect.
				if (s[i] !== '"') this.text += s[i];
				i += 1;
			}
		}
		if (/\w/.test(s[pastJoins(s, i + 1)] ?? "")) this.named();
		this.quoted = true;
		this.inWord = true;
		this.at = i + 1;
	}

	/** A `$` on a line of commands: what it runs, or what it names. */
	private dollar(next: string): void {
		const s = this.script;
		if (next === "(") this.substituted(this.at + 1);
		else if (next === "{") this.parameter();
		else {
			// Bash takes a `$$` whole, so a `{` after it opens no name.
			if (next === "$" && s[this.at + 2] === "{") this.reading.soon = true;
			// A backslash ends the line: bash joins the `$` to what is
			// below, which is read beside the words it was taken for.
			if (next === "\\") this.ran(s, this.at, this.past);
			this.fills = this.text.length;
			this.add("$", 1);
		}
	}

	/**
	 * Reads what the `$` at `at` of `text` runs, and says where a `$(...)` ends,
	 * so the text is read on from where it always was. What bash would still
	 * hold past a comment's or a `case` pattern's bracket, and a `${ command; }`
	 * past `skip`, are read beside that, each stretch once: `past` holds how far
	 * each got. A `$` a backslash joins to its bracket was never taken for one,
	 * so all it runs is read beside and no end is said.
	 */
	private ran(
		text: string,
		at: number,
		past: Past,
		skip = 0,
		walks = false,
	): number | undefined {
		// Past each line a backslash ends, which bash joins first.
		const open = pastJoins(text, at + 1);
		const fresh = (kind: "braces" | "bracket" | "joined") =>
			!past.alone && unread(past, kind, this.depth, at);
		if (text[open] !== "(") {
			if (at >= skip && fresh("braces"))
				mark(past, "braces", this.depth, this.braces(text, at, past));
			return undefined;
		}
		const joined = open > at + 1;
		if (joined && !fresh("joined")) return undefined;
		const { asBash, sooner } = this.reading;
		const shut = (sooner ? closingSoon : closing)(text, open, asBash);
		// Where bash may end it, which a reading more ends it at.
		const may = mayEnd(this.reading, text, open, shut);
		if (may < shut) this.reading.soon = true;
		const end = this.reading.sooner ? Math.min(may, shut) : shut;
		const before = this.commands.length;
		this.inner(text.slice(open + 1, end), within(past, open + 1, walks));
		// What is read beside the text's own starts here.
		const beside = joined ? before : this.commands.length;
		// As far as bash may hold it: with `less` only as far as main's
		// walk, which read no `$'...'` and passed each `${...}` whole,
		// and `more` says that bash may hold it farther than that.
		const walk = fresh("bracket") && commandsEnd(text, open, false, true);
		const held = walk === false ? end : may;
		if (held > Math.max(end, walk || 0)) this.reading.more = true;
		const far = this.reading.less && walk !== false ? walk : held;
		if (far > end) {
			this.inner(text.slice(end + 1, far), within(past, end + 1));
			mark(past, "bracket", this.depth, far);
		}
		if (joined) mark(past, "joined", this.depth, end);
		if (this.commands.length > beside) this.reading.guessed = true;
		return joined ? undefined : end;
	}

	/**
	 * Reads the commands of the `${ command; }` or `${| command; }`
	 * at `at` of `text`, which bash 5.3 runs, as far as `until`, and
	 * says how far that got: `at` where it is none. Paid for by what
	 * it read. Its end is the braced reader's guess, so it is read
	 * beside what `text` is read for, never in its place.
	 */
	private braces(
		text: string,
		at: number,
		past: Past,
		until = text.length,
	): number {
		const open = pastJoins(text, at + 1);
		const first = pastJoins(text, open + 1);
		if (text[open] !== "{" || !" \t\n|".includes(text[first] ?? "x")) return at;
		if (this.depth >= DEEPEST || past.alone) return at;
		const { depth, budget, reading } = this;
		const inside = text.slice(first + 1, until);
		const from = within(past, first + 1);
		const reader = new Reader(inside, depth + 1, budget, reading, from, true);
		reader.read();
		spend(budget, reader.at + 1);
		if (reader.commands.length > 0) reading.guessed = true;
		this.put(reader.commands);
		return first + 1 + reader.at;
	}

	private parameter(): void {
		const reading = this.reading;
		if (reading.asMain) {
			const close = this.script.indexOf("}", this.at);
			const stop = close < 0 ? this.script.length - 1 : close;
			this.add(this.script.slice(this.at, stop + 1), stop + 1 - this.at);
			return;
		}
		const end = parameterEnd(this.script, this.at, reading.quotes);
		if (end !== this.script.indexOf("}", this.at)) reading.parted = true;
		// No farther than its end: the line is read on as commands.
		const braces = this.braces(this.script, this.at, this.past, end);
		// What a default or a pattern runs is run: `${X:-$(...)}`. Read
		// whole, as it always was, whatever the braces were read for.
		const past = within(this.past, this.at + 2);
		const skip = braces - this.at - 2;
		this.substitutions(this.script.slice(this.at + 2, end), past, skip, true);
		// Looked for no farther than its own end, so each is read once.
		const own = this.script.slice(this.at, end);
		if (reading.quotes && !reading.torn)
			reading.torn = parameterEnd(own, 0, false) < own.length;
		this.add(this.script.slice(this.at, end + 1), end + 1 - this.at);
	}

	/**
	 * What `read` adds, taken off again: nothing where what was found since
	 * `from` says each of them in the same order, and else the whole, since a
	 * command may mean what it does by where it stands. What `kept` holds from
	 * this depth is taken for it, unread, and paid for by its commands.
	 */
	private beside(from: number, read: () => void, kept: ShellCommand[][] = []) {
		const start = this.commands.length;
		const before = kept[this.depth];
		if (before) spend(this.budget, before.length + 1);
		else read();
		if (before) this.reading.again = true;
		const added = before ?? this.commands.splice(start);
		kept[this.depth] = added;
		if (saidIn(added, this.commands.slice(from))) return [];
		this.reading.guessed = true;
		return added;
	}

	/**
	 * Reads each `$(...)` and backtick pair of `text` no backslash keeps,
	 * and each `${ command; }` past `skip`, read for theirs before it; with
	 * `files`, each `<(...)` too, and on through each (`cloud-shell-quoted.ts`).
	 */
	private substitutions(
		text: string,
		past: Past,
		skip = 0,
		files = false,
	): void {
		let shut = -1;
		for (let i = 0; i < text.length; i++) {
			const open = files ? fileAt(text, i) : -1;
			if (text[i] === "\\") i += 1;
			else if (text[i] === "$")
				i = onFrom(files, i, this.ran(text, i, past, skip, files));
			else if (text[i] === "`" && mayOpen(text, i, shut, files)) {
				shut = backtickEnd(text, i);
				this.ticks(text.slice(i + 1, shut));
				i = onFrom(files, i, shut);
			} else if (open > 0) {
				const end = closing(text, open, this.reading.asBash);
				this.inner(text.slice(open + 1, end), within(past, open + 1, true));
			}
		}
	}

	private backticks(): void {
		const end = backtickEnd(this.script, this.at);
		this.ticks(this.script.slice(this.at + 1, end));
		this.add("$(…)", end + 1 - this.at);
	}

	/**
	 * Reads a bracket's inside, and reads on past its end. In a `${ command; }`
	 * bash may hold it past a pattern of a `case`, where a brace closes nothing,
	 * so what stands on to there is read beside: that end is a guess, and the
	 * reader keeps its place.
	 */
	private subshell(): void {
		const { script, at } = this;
		const end = closing(script, at, this.reading.asBash);
		this.endCommand(false);
		this.inner(script.slice(at + 1, end), within(this.past, at + 1));
		const may = this.braced ? mayEnd(this.reading, script, at, end) : end;
		if (may > end) this.reading.more = true;
		if (may > end && !this.reading.less)
			this.inner(script.slice(end + 1, may), within(this.past, end + 1));
		this.at = end + 1;
	}

	/** Whether a `(` here opens a pattern's list: `@(a|b)`, after any of `?*+@!`. */
	private listed(): boolean {
		const before = beforeJoins(this.script, this.at);
		return !this.reading.asMain && "?*+@!".includes(before);
	}

	/**
	 * A pattern's list, kept in its word as written, the command going
	 * on past it. What it runs is read from this depth, as it is in
	 * a bracket of arithmetic (`1+(2)`): each `$(...)`, backtick pair
	 * and `<(...)`. After a `!` its inside is read as commands,
	 * which bash runs where it takes no such list.
	 */
	private list(): void {
		const { script, at } = this;
		const end = closing(script, at, this.reading.asBash);
		const inside = script.slice(at + 1, end);
		const past = within(this.past, at + 1);
		if (beforeJoins(script, at) === "!") this.inner(inside, past);
		else this.substitutions(inside, past, 0, true);
		this.reading.parted = true;
		this.add(script.slice(at, end + 1), end + 1 - at);
	}

	/**
	 * Whether a `<(` or a `>(` stands here, or zsh's `=(`, which
	 * opens a word, a line a backslash ends joined to the next.
	 */
	private substitutes(c: string): boolean {
		const marks = this.inWord ? "<>" : "<>=";
		if (this.reading.asMain || !marks.includes(c)) return false;
		return this.script[pastJoins(this.script, this.at + 1)] === "(";
	}

	/**
	 * Reads the inside of the `$(...)`, `<(...)`, `>(...)` or `=(...)`
	 * whose bracket is at `open` beside, and leaves the word it stands
	 * in, and so its command, going on past it ({@link bracketEnd}).
	 * A pipe feeds the inside of a `>(...)`, and the inside of a
	 * `<(...)` a shell is handed writes what that shell runs.
	 */
	private substituted(open: number): void {
		const s = this.script;
		const mark = s[this.at];
		const end = bracketEnd(s, open, this.reading, this.past.alone);
		const shell = mark === "<" && runsItsFile(this.words);
		const fed = mark === ">" ? "pipe" : shell ? "shell" : undefined;
		const past = within(this.past, open + 1);
		this.inner(s.slice(open + 1, end), past, undefined, fed);
		if (mark !== "$") this.reading.parted = true;
		this.add("$(…)", end + 1 - this.at);
	}

	private comment(): void {
		const end = this.script.indexOf("\n", this.at);
		this.at = end < 0 ? this.script.length : end;
	}

	private space(): void {
		this.endWord();
		this.at += 1;
	}

	private newline(): void {
		this.endCommand(false);
		this.at += 1;
		const piped = this.pipesToAShell();
		this.endLine(piped);
		this.heredocBodies(piped);
		this.heredocs = [];
		this.lineStart = this.commands.length;
		this.starts?.add(this.at);
	}

	/**
	 * Reads the body of each heredoc the line named, and puts what
	 * the shell that writes a body runs itself before the command
	 * the heredoc feeds: it runs them before that command, so a
	 * variable the body sets isn't theirs. One pass over the line's
	 * commands, as its heredocs name theirs in the order they stand.
	 */
	private heredocBodies(piped: boolean): void {
		const end = this.commands.length;
		const puts = new Map<number, ShellCommand[]>();
		let owner = this.lineStart;
		for (const heredoc of this.heredocs) {
			const ran = this.heredocBody(heredoc, piped);
			// A heredoc that feeds no command has none to stand before.
			const words = heredoc.owner.length > 0 ? heredoc.owner : undefined;
			while (words && owner < end && this.commands[owner]?.words !== words)
				owner += 1;
			const before = words ? owner : end;
			const list = puts.get(before) ?? [];
			// One at a time, as `inner` adds them.
			for (const one of ran) list.push(one);
			if (list.length > 0) puts.set(before, list);
		}
		if (puts.size > 0) putBefore(this.commands, this.lineStart, puts);
	}

	/** `<<WORD`, `<<-WORD` or `<<'WORD'`: its body starts at the next line. */
	private heredoc(): void {
		this.endWord();
		const reading = this.reading;
		const { asMain: main, unjoined } = reading;
		const named = heredocNamed(this.script, this.at, main, unjoined);
		const asMain = heredocNamed(this.script, this.at, true);
		if (named?.length !== asMain?.length || named?.name !== asMain?.name)
			reading.parted = true;
		if (!named) {
			this.at += 2;
			return;
		}
		this.heredocs.push({ ...named, owner: this.words });
		this.at += named.length;
	}

	/**
	 * Reads a heredoc's body as a script when a shell is fed it, or its line
	 * pipes into one, and gives what the shell that writes it runs itself,
	 * whatever is fed it (`cat <<EOF` with a line `$(gcloud projects delete x)`
	 * runs the delete before cat reads a word): each `$(...)` and backtick pair
	 * no backslash keeps, and what a `${...}` default runs, inside the body's
	 * quotes and after a `#` in it too, neither being a quote or a comment to
	 * that shell (measured on bash 5: `bash <<EOF` with `# $(id)` runs id): left
	 * out where the body read as a script says each in order.
	 */
	private heredocBody(heredoc: Heredoc, piped: boolean): ShellCommand[] {
		const { lines, end, joined } = bodyLines(this.script, this.at, heredoc);
		// Main read a body's lines as written, to the name's own line.
		if (joined) this.reading.parted = true;
		this.at = end;
		const body = lines.join("\n");
		const shell = piped || feedsAShell(heredoc.owner);
		const from = this.commands.length;
		// As a script, both as written and as the fed shell gets it, a
		// backslash taken off what it keeps.
		// What stands below an unsure name is read in readings of its own.
		if (heredoc.unsure && body) this.reading.unsure = true;
		const reads = this.reading.below !== undefined && !this.past.alone;
		if (heredoc.unsure && reads)
			below(this.reading, body, (text, came) =>
				this.inner(text, undefined, came),
			);
		else if (shell) this.inner(body);
		if (heredoc.asWritten) return [];
		const fed = body.replace(/\\([\\$`])/g, "$1");
		if (shell && fed !== body) this.inner(fed);
		if (this.past.alone) return [];
		const past = apart(this.past, body);
		const wrote = () => this.substitutions(body, past);
		return this.beside(from, wrote, past.kept?.wrote);
	}

	/** `>`, `>>`, `2>&1`, `&>`, `<&-`, `<<<`: none ends a command. */
	private redirection(): void {
		// The `2` of `2>&1` is a file descriptor, not a word.
		if (this.inWord && !this.quoted && /^\d+$/.test(this.text)) {
			this.text = "";
			this.inWord = false;
		}
		this.endWord();
		const op = /^(<<<|&?[<>]+&?-?)/.exec(this.script.slice(this.at));
		const said = op?.[0] ?? "<";
		this.at += said.length;
		// `>|` writes over a file, and is no pipe.
		const over = said === ">" && this.script[this.at] === "|";
		if (over && !this.reading.asMain) {
			this.reading.parted = true;
			this.at += 1;
		}
		// `>&-` closes a descriptor and names nothing after it.
		if (!said.endsWith("-")) this.target = said === "<<<" ? "string" : "file";
	}

	private operator(c: string, next: string): void {
		const pipe = c === "|" && next !== "|";
		this.endCommand(pipe);
		this.at += 1;
		while (";|&".includes(this.script[this.at] ?? "x")) this.at += 1;
	}
}
