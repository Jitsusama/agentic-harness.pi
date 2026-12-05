/**
 * The simple commands a shell script runs, as the production cloud gate
 * reads them: each command's words, and which of them were quoted.
 *
 * The gate asks only where a cloud program runs, so it has to find every
 * command a script runs, and only those. Commands inside `$( )`,
 * backticks and `( )` subshells run as surely as the rest, as do those
 * after a lone `&`, a line continued with a backslash, a script handed to
 * `bash -c`, `eval`, `trap` or a shell's heredoc, a quoted command handed to a
 * runner such as `watch` or to `gcloud compute ssh --command`, and every
 * quoted word, heredoc and here-string on a line that pipes into a shell,
 * as `cat <<EOF | bash` does. So does what the shell that writes a
 * heredoc runs in its body, whatever the heredoc is fed to: each `$( )`,
 * backtick pair and default under an unquoted name. Past those, a quoted
 * word or a heredoc fed to anything else is data: a commit message or a
 * file that mentions `gcloud` runs nothing.
 *
 * It is a reader for one judgement, not a shell: where it can't tell,
 * it finds more commands rather than fewer, since a command it finds and
 * shouldn't only asks.
 */

import { aside, type ReadBudget, spend, withinBudget } from "./cloud-budget.ts";
import {
	apart,
	Group,
	handedOn,
	keep,
	keptAt,
	mark,
	nonePast,
	type Past,
	putBefore,
	type Reading,
	type ShellReading,
	saidIn,
	UNREAD,
	unread,
	within,
} from "./cloud-shell-beside.ts";
import {
	ansiQuoted,
	backtickEnd,
	bodyLines,
	closing,
	closingAs,
	commandsEnd,
	type HeredocNaming,
	heredocNamed,
	parameterEnd,
	pastJoins,
	ticked,
} from "./cloud-shell-ends.ts";
import { feedsAShell, scriptsWithin } from "./cloud-shell-hands.ts";

export {
	lengthOf,
	type ReadBudget,
	ReadBudgetSpent,
	spend,
	withinBudget,
} from "./cloud-budget.ts";
export type { ShellReading } from "./cloud-shell-beside.ts";
export { programName } from "./cloud-shell-hands.ts";

/** One word of a command, as the shell would hand it over. */
export interface ShellWord {
	readonly text: string;
	/** Whether any part of it was quoted, so it can't name a program. */
	readonly quoted: boolean;
}

/** One simple command: its words, and whether a pipe feeds it. */
export interface ShellCommand {
	readonly words: readonly ShellWord[];
	readonly piped: boolean;
}

/** How deep scripts within scripts are read before the rest is left. */
const DEEPEST = 8;

/** A heredoc waiting for its body, which starts at the next line. */
interface Heredoc extends HeredocNaming {
	/** The command the heredoc feeds, filled in as it is read. */
	readonly owner: ShellWord[];
}

/** How much is read below an unsure name before only a body whole is. */
const MOST_BELOW = 250_000;

/**
 * Each way `script` is read. A quote inside `${...}` is one in a
 * script and a character in double quotes or a heredoc's body, and
 * which of them a part was isn't known. So where a quote alone keeps
 * one from ending sooner, however deep, the whole is read a second
 * time with every such quote a character. Where a `$'...'` was
 * met, or a `$( )` that bash may end elsewhere than it was read to,
 * the whole is read once more with each as bash has it, from a sum
 * of its own as large as `budget` came, so it costs no other
 * reading and is left out where that runs out. Each reading stands
 * alone: a folder changed to or a variable set counts for the
 * commands after it in that reading and in no other. A call found
 * and not run only asks. Where anything is read beside the text's
 * own reading, the whole is paid for from a sum of its own
 * ({@link aside}) and the text's own from `budget`, which it costs
 * what it did; a whole that sum can't pay for is left out.
 */
export function shellReadings(
	script: string,
	budget?: ReadBudget,
): ShellReading[] {
	return readingsOf(script, budget).found;
}

/**
 * Each reading a command's calls are judged from: those of
 * {@link shellReadings} and, where one parted from main's, main's
 * too ({@link readingAsMain}). Main ended a `${` at its first `}` and
 * read what stood past it as script, so a call it found there is
 * found still, beside what is read now. Its reading is paid as main
 * paid for it, from a sum of its own as large as `budget` came, so
 * the readings made now are paid no less for it.
 */
export function callReadings(
	script: string,
	budget?: ReadBudget,
): ShellReading[] {
	const asMain = budget && { left: budget.left };
	const { found, parted } = readingsOf(script, budget);
	return parted ? [...found, readingAsMain(script, asMain)] : found;
}

/** The readings of {@link shellReadings}, and whether one parted from main's. */
function readingsOf(
	script: string,
	budget?: ReadBudget,
): { found: ShellReading[]; parted: boolean } {
	const came = budget && { left: budget.left };
	const read = (quotes: boolean, sooner = false, paid = budget) => {
		const reading: Reading = { ...UNREAD, quotes, sooner };
		const whole = (sum?: ReadBudget) => shellCommands(script, 0, sum, reading);
		const { found, cost } = aside(paid, whole);
		if (found !== undefined && !reading.guessed) {
			spend(paid, cost);
			return { all: found, own: found, ...reading };
		}
		const alone: Reading = { ...UNREAD, quotes, sooner };
		const own = shellCommands(script, 0, paid, alone, nonePast(true));
		const again = reading.again || alone.again;
		const torn = reading.torn || alone.torn;
		const parted = reading.parted || alone.parted;
		const soon = reading.soon || alone.soon;
		return { all: found ?? own, own, again, torn, parted, soon };
	};
	const first = read(true);
	const found: ShellReading[] = [first];
	// A quote kept one from ending at its first `}`.
	if (first.torn) found.push(read(false));
	const sooner = first.soon && withinBudget(() => read(true, true, came));
	if (sooner) found.push(sooner);
	return { found, parted: first.torn || first.parted === true };
}

/**
 * The simple commands of `script` as main read it, before the gate
 * read a file with its words: a `${` ended at the first `}` and
 * nothing inside it was run, a `trap`'s word was no script, a
 * heredoc was named by one pair of quotes at most, and its body was
 * read once. What the gate found then is found by this, so that no
 * reading since takes its place.
 */
export function shellAsMain(
	script: string,
	budget?: ReadBudget,
): ShellCommand[] {
	return readingAsMain(script, budget).all;
}

/** That reading ({@link shellAsMain}), and whether a text was said again. */
export function readingAsMain(
	script: string,
	budget?: ReadBudget,
): ShellReading {
	const reading: Reading = { ...UNREAD, quotes: false, asMain: true };
	const all = shellCommands(script, 0, budget, reading, nonePast(true));
	return { all, own: all, again: reading.again };
}

/** Every simple command one `reading` of `script` finds, in order. */
export function shellCommands(
	script: string,
	depth = 0,
	budget?: ReadBudget,
	reading: Reading = { ...UNREAD },
	past: Past = nonePast(),
	starts?: Set<number>,
): ShellCommand[] {
	if (depth > DEEPEST) return [];
	// A text read from this depth before is said as it was read then.
	const before = keptAt(past, depth);
	spend(budget, (before ?? script).length + 1);
	reading.again ||= before !== undefined;
	if (before) return before;
	const reader = new Reader(script, depth, budget, reading, past);
	reader.starts = starts;
	reader.read();
	const found: ShellCommand[] = [];
	for (const command of reader.commands) {
		found.push(command);
		if (past.plain.has(command)) continue;
		let hands = false;
		const handed = (text: string) => {
			hands = true;
			const whole = handedOn(past, text, depth);
			return shellCommands(text, depth + 1, budget, reading, whole);
		};
		const within = scriptsWithin(command, budget, handed, reading.asMain);
		for (const one of within) found.push(one);
		if (!hands && depth > 0) past.plain.add(command);
	}
	keep(past, depth, found);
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
	private heredocs: Heredoc[] = [];
	private at = 0;
	/** Where this line's commands start, to tell whether it pipes into a shell. */
	private lineStart = 0;
	/** This line's here-strings fed to no shell, read if a pipe leads to one. */
	private lineStrings: string[] = [];
	/**
	 * What becomes of the word after a redirection: a file's name is
	 * dropped, and a here-string is read as a script when a shell is fed
	 * it.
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
	/** Where to say each line it came to between two commands. */
	starts: Set<number> | undefined;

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
		while (this.at < s.length) {
			const c = s[this.at] ?? "";
			const next = s[this.at + 1] ?? "";
			const closes = c === "}" && this.closes();
			if (closes && this.open === 0) break;
			if (closes) this.stepOut();
			else if (c === "\\") this.escaped(next);
			else if (c === "'") this.singleQuoted();
			else if (c === '"') this.doubleQuoted();
			else if (c === "$") this.dollar(next);
			else if (c === "`") this.backticks();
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
	): void {
		const { depth, budget, reading } = this;
		this.put(shellCommands(code, depth + 1, budget, reading, past, starts));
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

	private doubleQuoted(): void {
		const s = this.script;
		let i = this.at + 1;
		while (i < s.length && s[i] !== '"') {
			const ran = s[i] === "$" ? this.ran(s, i, this.past) : undefined;
			if (s[i] === "\\" && i + 1 < s.length) {
				this.text += s[i + 1];
				i += 2;
			} else if (ran !== undefined) {
				this.text += "$(…)";
				i = ran + 1;
			} else if (s[i] === "`") {
				const end = backtickEnd(s, i);
				this.ticks(s.slice(i + 1, end));
				i = end + 1;
			} else {
				this.text += s[i];
				i += 1;
			}
		}
		this.quoted = true;
		this.inWord = true;
		this.at = i + 1;
	}

	/** A `$` on a line of commands: what it runs, or what it names. */
	private dollar(next: string): void {
		const s = this.script;
		if (next === "(") {
			// The line goes on as commands, so a later end's hold is read.
			const end = closing(s, this.at + 1);
			this.inner(s.slice(this.at + 2, end), within(this.past, this.at + 2));
			this.add("$(…)", end + 1 - this.at);
		} else if (next === "{") this.parameter();
		else {
			// A backslash ends the line: bash joins the `$` to what is
			// below, which is read beside the words it was taken for.
			if (next === "\\") this.ran(s, this.at, this.past);
			if (next === "'") this.ansi();
			else this.add("$", 1);
		}
	}

	/**
	 * A `$'...'`, which bash takes whole for its text: read so in a
	 * reading more, and as a `$` before a quote in the others.
	 */
	private ansi(): void {
		const { end, text } = ansiQuoted(this.script, this.at + 1);
		this.reading.soon = true;
		this.quoted ||= this.reading.sooner === true;
		if (this.reading.sooner) this.add(text, end + 1 - this.at);
		else this.add("$", 1);
	}

	/**
	 * Reads what the `$` at `at` of `text` runs, and says where a
	 * `$(...)` ends, so the text is read on from where it always
	 * was. What bash would still hold past a comment's or a `case`
	 * pattern's bracket, and a `${ command; }` past `skip`, are read
	 * beside that, each stretch once: `past` holds how far each got.
	 * A `$` a backslash joins to its bracket was never taken for
	 * one, so all it runs is read beside and no end is said.
	 */
	private ran(
		text: string,
		at: number,
		past: Past,
		skip = 0,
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
		const end = closingAs(this.reading, text, open);
		const before = this.commands.length;
		this.inner(text.slice(open + 1, end), within(past, open + 1));
		// What is read beside the text's own starts here.
		const beside = joined ? before : this.commands.length;
		const far = fresh("bracket") ? commandsEnd(text, open) : end;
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
		this.substitutions(this.script.slice(this.at + 2, end), past, skip);
		// Looked for no farther than its own end, so each is read once.
		const own = this.script.slice(this.at, end);
		if (reading.quotes && !reading.torn)
			reading.torn = parameterEnd(own, 0, false) < own.length;
		this.add(this.script.slice(this.at, end + 1), end + 1 - this.at);
	}

	/**
	 * What `read` adds, taken off again: nothing where what was found
	 * since `from` says each of them in the same order, and else the
	 * whole, since a command may mean what it does by where it stands.
	 * What `kept` holds from this depth is taken for it, unread, and
	 * paid for by its commands.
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
	 * Reads each `$(...)` and backtick pair of `text` no backslash
	 * keeps, and each `${ command; }` past `skip`, read for theirs
	 * before it.
	 */
	private substitutions(text: string, past: Past, skip = 0): void {
		for (let i = 0; i < text.length; i++) {
			if (text[i] === "\\") i += 1;
			else if (text[i] === "$") i = this.ran(text, i, past, skip) ?? i;
			else if (text[i] === "`") {
				const end = backtickEnd(text, i);
				this.ticks(text.slice(i + 1, end));
				i = end;
			}
		}
	}

	private backticks(): void {
		const end = backtickEnd(this.script, this.at);
		this.ticks(this.script.slice(this.at + 1, end));
		this.add("$(…)", end + 1 - this.at);
	}

	/**
	 * Reads a bracket's inside. In a `${ command; }`, whose reading
	 * is a guess, it ends where bash may hold it past a pattern of a
	 * `case`, so a brace that is one closes nothing after it.
	 */
	private subshell(): void {
		const ends = this.braced ? commandsEnd : closing;
		const end = ends(this.script, this.at);
		this.endCommand(false);
		const past = within(this.past, this.at + 1);
		this.inner(this.script.slice(this.at + 1, end), past);
		this.at = end + 1;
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
		const named = heredocNamed(this.script, this.at, reading.asMain);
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
	 * Reads a heredoc's body as a script when a shell is fed it, or its
	 * line pipes into one, and gives what the shell that writes it
	 * runs itself, whatever is fed it (`cat <<EOF` with a line
	 * `$(gcloud projects delete x)` runs the delete before cat reads a
	 * word): each `$(...)` and backtick pair no backslash keeps, and
	 * what a `${...}` default runs, inside the body's quotes and after
	 * a `#` in it too, neither being a quote or a comment to that
	 * shell (measured on bash 5: `bash <<EOF` with `# $(id)` runs id):
	 * left out where the body read as a script says each in order.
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
		if (heredoc.unsure) this.below(body);
		else if (shell) this.inner(body);
		if (heredoc.asWritten) return [];
		const fed = body.replace(/\\([\\$`])/g, "$1");
		if (shell && fed !== body) this.inner(fed);
		if (this.past.alone) return [];
		const past = apart(this.past, body);
		const wrote = () => this.substitutions(body, past);
		return this.beside(from, wrote, past.kept?.wrote);
	}

	/**
	 * Reads what stands below a name bash may read otherwise: bash
	 * ends the body at a line not known here and reads on from the
	 * next as commands, so it is read from each line that no reading
	 * of it before came to between two commands, the first with it.
	 * Past {@link MOST_BELOW} only the whole is read.
	 */
	private below(body: string): void {
		const starts = new Set<number>();
		for (let at = 0; at >= 0; at = body.indexOf("\n", at) + 1 || -1) {
			const read = (this.reading.below ?? 0) + body.length - at;
			if (starts.has(at) || (at > 0 && read > MOST_BELOW)) continue;
			this.reading.below = read;
			const came = new Set<number>();
			this.inner(body.slice(at), undefined, came);
			for (const one of came) starts.add(at + one);
		}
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

/**
 * A call's words that aren't flags or a flag's value: a flag written
 * with `=`, or one `bare` names, holds no next word; any other holds
 * the next word unless it is a flag itself. After `--` every word is
 * the command's own.
 */
export function positionals(
	words: readonly string[],
	bare: ReadonlySet<string> = new Set(),
): string[] {
	const kept: string[] = [];
	for (let i = 0; i < words.length; i++) {
		const word = words[i] ?? "";
		if (word === "--") return [...kept, ...words.slice(i + 1)];
		if (!word.startsWith("-") || word === "-") {
			kept.push(word);
			continue;
		}
		if (word.includes("=") || bare.has(word)) continue;
		if (!(words[i + 1] ?? "-").startsWith("-")) i += 1;
	}
	return kept;
}
