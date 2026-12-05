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

import {
	apart,
	Group,
	keep,
	keptAt,
	mark,
	nonePast,
	type Past,
	putBefore,
	saidIn,
	unread,
	within,
} from "./cloud-shell-beside.ts";
import {
	backtickEnd,
	bodyLines,
	closing,
	commandsEnd,
	type HeredocNaming,
	heredocNamed,
	parameterEnd,
	pastJoins,
	ticked,
} from "./cloud-shell-ends.ts";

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

/** Shells whose `-c` string, heredoc or here-string is a script. */
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh", "fish"]);

/**
 * Runners that take a command as one quoted word and run it: `watch
 * 'gcloud ...'`, `parallel`, `su -c`, `flock`, `script -c`, `entr`,
 * `nix-shell --run`, and `ssh host '...'`, which runs it on another of
 * the person's machines.
 */
const RUNNERS = new Set([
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

/** How deep scripts within scripts are read before the rest is left. */
const DEEPEST = 8;

/**
 * How much reading a caller allows, where the words read are a
 * stranger's. A script within a script is read again a level deeper,
 * so words chosen to nest cost far more than their length: each script
 * read spends its length here, each command that hands a script on
 * its words, and a text said again as it was read its commands. A
 * reader given a budget stops with `ReadBudgetSpent`
 * once it is spent; one given none reads on, as a session's guard does.
 */
export interface ReadBudget {
	left: number;
}

/** A reader's budget ran out before its script was read whole. */
export class ReadBudgetSpent extends Error {}

/** What `reads` finds, or nothing where its budget ran out first. */
export function withinBudget<Found>(reads: () => Found): Found | undefined {
	try {
		return reads();
	} catch (error) {
		if (error instanceof ReadBudgetSpent) return undefined;
		throw error;
	}
}

/** How many characters `words` hold, with a space after each. */
export function lengthOf(words: readonly ShellWord[]): number {
	return words.reduce((sum, word) => sum + word.text.length + 1, 0);
}

/** Takes `cost` from a budget, where there is one, and stops past it. */
export function spend(budget: ReadBudget | undefined, cost: number): void {
	if (budget === undefined) return;
	budget.left -= cost;
	if (budget.left < 0) throw new ReadBudgetSpent("more than may be read");
}

/** A heredoc waiting for its body, which starts at the next line. */
interface Heredoc extends HeredocNaming {
	/** The command the heredoc feeds, filled in as it is read. */
	readonly owner: ShellWord[];
}

/** How one reading takes a quote inside `${...}`, and what it met. */
interface Reading {
	/** Whether such a quote is read as one. */
	readonly quotes: boolean;
	/** Whether a quote alone kept one from ending sooner, however deep. */
	torn: boolean;
	/** Whether anything was read beside the text's own reading. */
	guessed: boolean;
	/** Whether a text read before was said again as it was read. */
	again: boolean;
}

/** A reading that has met nothing yet. */
const UNREAD = { quotes: true, torn: false, guessed: false, again: false };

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
}

/**
 * Each way `script` is read. A quote inside `${...}` is one in a
 * script and a character in double quotes or a heredoc's body, and
 * which of them a part was isn't known. So where a quote alone keeps
 * one from ending sooner, however deep, the whole is read a second
 * time with every such quote a character. Each reading stands
 * alone: a folder changed to or a variable set counts for the
 * commands after it in that reading and in no other. A call found
 * and not run only asks.
 */
export function shellReadings(
	script: string,
	budget?: ReadBudget,
): ShellReading[] {
	const read = (quotes: boolean) => {
		const reading: Reading = { ...UNREAD, quotes };
		const all = shellCommands(script, 0, budget, reading);
		const alone: Reading = { ...UNREAD, quotes };
		const own = reading.guessed
			? shellCommands(script, 0, budget, alone, nonePast(true))
			: all;
		return { all, own, again: reading.again, torn: reading.torn };
	};
	const first = read(true);
	return first.torn ? [first, read(false)] : [first];
}

/** Every simple command one `reading` of `script` finds, in order. */
export function shellCommands(
	script: string,
	depth = 0,
	budget?: ReadBudget,
	reading: Reading = { ...UNREAD },
	past: Past = nonePast(),
): ShellCommand[] {
	if (depth > DEEPEST) return [];
	// A text read from this depth before is said as it was read then.
	const before = keptAt(past, depth);
	spend(budget, (before ?? script).length + 1);
	reading.again ||= before !== undefined;
	if (before) return before;
	const reader = new Reader(script, depth, budget, reading, past);
	reader.read();
	const found: ShellCommand[] = [];
	for (const command of reader.commands) {
		found.push(command);
		if (past.plain.has(command)) continue;
		let hands = false;
		// Each command comes to the first reader, which hands its
		// script on to be read whole: one deeper reads it alone.
		const handed = (text: string) => {
			hands = true;
			const whole = apart(past, text, past.alone || depth > 0);
			return shellCommands(text, depth + 1, budget, reading, whole);
		};
		for (const one of scriptsWithin(command, budget, handed)) found.push(one);
		if (!hands) past.plain.add(command);
	}
	keep(past, depth, found);
	return found;
}

/** A command's word in command position, by its last path part. */
export function programName(word: string): string {
	return word.slice(word.lastIndexOf("/") + 1);
}

/**
 * The scripts a command hands to another shell: a shell's `-c` string,
 * `eval`'s words, and a runner's quoted word, as `watch 'gcloud ...'`.
 * Each is read as a script.
 */
function scriptsWithin(
	command: ShellCommand,
	budget: ReadBudget | undefined,
	handed: (script: string) => readonly ShellCommand[],
): ShellCommand[] {
	const found: ShellCommand[] = [];
	// One at a time: a script may hold more commands than a call takes
	// as arguments.
	const read = (script: string) => {
		for (const within of handed(script)) found.push(within);
	};
	const words = command.words;
	let runner = false;
	for (const [at, word] of words.entries()) {
		const name = word.quoted ? "" : programName(word.text);
		// Each of these looks through the words after it.
		if (SHELLS.has(name) || name === "gcloud" || name === "eval") {
			spend(budget, words.length);
		}
		if (SHELLS.has(name)) {
			const flag = words
				.slice(at + 1)
				.findIndex((w) => /^-\w*c\w*$/.test(w.text));
			const code = flag < 0 ? undefined : words[at + 1 + flag + 1];
			if (code) read(code.text);
		}
		// `gcloud compute ssh --command '...'` hands its quoted word to the
		// `ssh` runner below; only the joined `--command=...` needs reading
		// here, since its script follows the flag in one word.
		if (name === "gcloud") {
			for (const flag of words.slice(at + 1)) {
				const code = /^--command=([\s\S]+)$/.exec(flag.text)?.[1];
				if (code) read(code);
			}
		}
		if (name === "eval") {
			read(
				words
					.slice(at + 1)
					.map((w) => w.text)
					.join(" "),
			);
		}
		// `trap 'script' EXIT` runs its first word when the signal comes.
		if (name === "trap") {
			const code = words.slice(at + 1).find((w) => w.text !== "--");
			if (code && !code.text.startsWith("-")) read(code.text);
		}
		if (word.quoted && runner) read(word.text);
		if (RUNNERS.has(name)) runner = true;
	}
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
	private inner(code: string, past = apart(this.past, code)): void {
		const { depth, budget, reading } = this;
		this.put(shellCommands(code, depth + 1, budget, reading, past));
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
			this.add("$", 1);
		}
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
		const end = closing(text, open);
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
		const end = parameterEnd(this.script, this.at, reading.quotes);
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

	private subshell(): void {
		const end = closing(this.script, this.at);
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
		const named = heredocNamed(this.script, this.at);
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
		const { lines, end } = bodyLines(this.script, this.at, heredoc);
		this.at = end;
		const body = lines.join("\n");
		const script = piped || feedsAShell(heredoc.owner);
		const from = this.commands.length;
		// As a script, both as written and as the fed shell gets it, a
		// backslash taken off what it keeps.
		if (script) this.inner(body);
		if (heredoc.asWritten) return [];
		const fed = body.replace(/\\([\\$`])/g, "$1");
		if (script && fed !== body) this.inner(fed);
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

/** Whether a heredoc's command is a shell, which runs its body. */
function feedsAShell(owner: readonly ShellWord[]): boolean {
	return owner.some((w) => !w.quoted && SHELLS.has(programName(w.text)));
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
