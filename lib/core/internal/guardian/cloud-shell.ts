/**
 * The simple commands a shell script runs, as the production cloud gate
 * reads them: each command's words, and which of them were quoted.
 *
 * The gate asks only where a cloud program runs, so it has to find every
 * command a script runs, and only those. Commands inside `$( )`,
 * backticks and `( )` subshells run as surely as the rest, as do those
 * after a lone `&`, a line continued with a backslash, a script handed to
 * `bash -c`, `eval` or a shell's heredoc, a quoted command handed to a
 * runner such as `watch` or to `gcloud compute ssh --command`, and every
 * quoted word, heredoc and here-string on a line that pipes into a shell,
 * as `cat <<EOF | bash` does. A quoted word or a heredoc fed to anything
 * else is data: a commit message or a file that mentions `gcloud` runs
 * nothing. Bash takes a `$'...'` whole for its text and a `$"..."`
 * without its `$`, so a command that holds one is read once more with
 * each as bash has it.
 *
 * It is a reader for one judgement, not a shell: where it can't tell,
 * it finds more commands rather than fewer, since a command it finds and
 * shouldn't only asks.
 */

import { ansiDecoded } from "../../../internal/pineapple/ansi-escapes.ts";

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
 * read spends its length here, and each command that hands a script on
 * its words. A reader given a budget stops with `ReadBudgetSpent`
 * once it is spent; one given none reads on, as a session's guard does.
 */
export interface ReadBudget {
	left: number;
	/** What its readings as bash are paid from ({@link sumAsBash}). */
	asBash?: AsBashBudget;
}

/** What readings as bash are paid from, and how many it cut short. */
interface AsBashBudget extends ReadBudget {
	cut: number;
}

/** A reader's budget ran out before its script was read whole. */
export class ReadBudgetSpent extends Error {}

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

/** What `reads` finds, or nothing where its budget ran out first. */
export function withinBudget<Found>(reads: () => Found): Found | undefined {
	try {
		return reads();
	} catch (error) {
		if (error instanceof ReadBudgetSpent) return undefined;
		throw error;
	}
}

function paysAsBash(budget: ReadBudget): budget is AsBashBudget {
	return "cut" in budget;
}

/**
 * The sum every reading as bash under `budget` is paid from, so that
 * none costs the first reading its own and all of them cost no more
 * than it may: as large as `budget` stands when first asked for, and
 * itself for what is read from it.
 */
export function sumAsBash(
	budget: ReadBudget | undefined,
): ReadBudget | undefined {
	if (budget === undefined || paysAsBash(budget)) return budget;
	budget.asBash ??= { left: budget.left, cut: 0 };
	return budget.asBash;
}

/**
 * What `reads` finds, paid from the sum for readings as bash, or
 * nothing where that ran out, which `cutShort` then counts: a caller
 * that hears of it judges what was read as nobody's reading.
 */
export function readAsBash<Found>(
	budget: ReadBudget | undefined,
	reads: (sum: ReadBudget | undefined) => Found,
): Found | undefined {
	const sum = sumAsBash(budget);
	const found = withinBudget(() => reads(sum));
	if (found === undefined && sum !== undefined && paysAsBash(sum)) sum.cut += 1;
	return found;
}

/** How many readings as bash under `budget` ran out and were left out. */
export function cutShort(budget: ReadBudget | undefined): number {
	const sum = sumAsBash(budget);
	return sum !== undefined && paysAsBash(sum) ? sum.cut : 0;
}

/** A heredoc waiting for its body, which starts at the next line. */
interface Heredoc {
	readonly delimiter: string;
	readonly stripTabs: boolean;
	/** The command the heredoc feeds, filled in as it is read. */
	readonly owner: ShellWord[];
}

/** How one reading takes a `$'...'` or a `$"..."`, and whether it met one. */
interface Reading {
	/** Whether it is read as bash has it, and not as a `$` before a quote. */
	readonly asBash: boolean;
	met: boolean;
}

/**
 * Each way `script` is read: as it always was, and where that met a
 * `$'...'` or a `$"..."`, once more as bash has it: a `$'...'` ended
 * past an apostrophe a backslash stands before and taken for its
 * text, a `$"..."` without its `$`, a `$$` whole, and a backslash
 * inside double quotes kept where bash keeps it. The first stands as
 * it was, so the second only adds. It is paid for from the sum for
 * readings as bash, and left out and counted where that runs out.
 */
export function shellReadings(
	script: string,
	budget?: ReadBudget,
): ShellCommand[][] {
	// Asked for before the first reading spends, to be as large as it.
	sumAsBash(budget);
	const first = { asBash: false, met: false };
	const found = shellCommands(script, 0, budget, first);
	if (!first.met) return [found];
	const more = readAsBash(budget, (sum) =>
		shellCommands(script, 0, sum, { asBash: true, met: false }),
	);
	return more ? [found, more] : [found];
}

/** Every simple command one reading of `script` finds, in order. */
function shellCommands(
	script: string,
	depth: number,
	budget: ReadBudget | undefined,
	reading: Reading,
): ShellCommand[] {
	if (depth > DEEPEST) return [];
	spend(budget, script.length + 1);
	const reader = new Reader(script, depth, budget, reading);
	reader.read();
	return reader.commands.flatMap((command) => [
		command,
		...scriptsWithin(command, depth, budget, reading),
	]);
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
	depth: number,
	budget: ReadBudget | undefined,
	reading: Reading,
): ShellCommand[] {
	const found: ShellCommand[] = [];
	// One at a time: a script may hold more commands than a call takes
	// as arguments.
	const read = (script: string) => {
		for (const within of shellCommands(script, depth + 1, budget, reading)) {
			found.push(within);
		}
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

	constructor(
		script: string,
		depth: number,
		budget: ReadBudget | undefined,
		reading: Reading,
	) {
		this.script = script;
		this.depth = depth;
		this.budget = budget;
		this.reading = reading;
	}

	read(): void {
		const s = this.script;
		while (this.at < s.length) {
			const c = s[this.at] ?? "";
			const next = s[this.at + 1] ?? "";
			if (c === "\\") this.escaped(next);
			else if (c === "'") this.singleQuoted();
			else if (c === '"') this.doubleQuoted();
			else if (c === "$" && next === "(") this.substitution(this.at + 1);
			else if (c === "$" && next === "{") this.parameter();
			else if (c === "$" && next === "$" && this.reading.asBash)
				this.add("$$", 2);
			else if (c === "$" && (next === "'" || next === '"'))
				this.dollarQuoted(next);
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

	private endWord(): void {
		if (this.inWord && this.target === undefined)
			this.words.push({ text: this.text, quoted: this.quoted });
		else if (this.inWord && this.target === "string") {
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
		this.piped = pipedNext;
	}

	/** Commands found in a part of the script read as a script of its own. */
	private inner(code: string): void {
		// One at a time: a script may hold more commands than a call
		// takes as arguments.
		const { depth, budget, reading } = this;
		for (const found of shellCommands(code, depth + 1, budget, reading)) {
			this.commands.push(found);
		}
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
	 * it, and as a `$` before a quote in the first.
	 */
	private dollarQuoted(quote: string): void {
		this.reading.met = true;
		if (!this.reading.asBash) this.add("$", 1);
		else if (quote === '"') this.at += 1;
		else {
			const { end, text } = dollarQuote(this.script, this.at + 1);
			this.quoted = true;
			this.add(text, end + 1 - this.at);
		}
	}

	private doubleQuoted(): void {
		const s = this.script;
		let i = this.at + 1;
		while (i < s.length && s[i] !== '"') {
			if (s[i] === "\\" && i + 1 < s.length) {
				this.text += this.backslashed(s[i + 1] ?? "");
				i += 2;
			} else if (s[i] === "$" && s[i + 1] === "(") {
				const end = closing(s, i + 1, this.reading.asBash);
				this.inner(s.slice(i + 2, end));
				this.text += "$(…)";
				i = end + 1;
			} else if (s[i] === "`") {
				const end = backtickEnd(s, i);
				this.inner(s.slice(i + 1, end));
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

	/**
	 * What a backslash before `next` leaves inside double quotes: `next`
	 * alone, or as bash has it, which keeps the backslash before all but
	 * these.
	 */
	private backslashed(next: string): string {
		if (!this.reading.asBash || '$`"\\'.includes(next)) return next;
		return `\\${next}`;
	}

	private substitution(open: number): void {
		const end = closing(this.script, open, this.reading.asBash);
		this.inner(this.script.slice(open + 1, end));
		this.add("$(…)", end + 1 - this.at);
	}

	private parameter(): void {
		const end = this.script.indexOf("}", this.at);
		const stop = end < 0 ? this.script.length - 1 : end;
		this.add(this.script.slice(this.at, stop + 1), stop + 1 - this.at);
	}

	private backticks(): void {
		const end = backtickEnd(this.script, this.at);
		this.inner(this.script.slice(this.at + 1, end));
		this.add("$(…)", end + 1 - this.at);
	}

	private subshell(): void {
		const end = closing(this.script, this.at, this.reading.asBash);
		this.endCommand(false);
		this.inner(this.script.slice(this.at + 1, end));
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
		for (const heredoc of this.heredocs) this.heredocBody(heredoc, piped);
		this.heredocs = [];
		this.lineStart = this.commands.length;
	}

	/** `<<WORD`, `<<-WORD` or `<<'WORD'`: its body starts at the next line. */
	private heredoc(): void {
		this.endWord();
		const rest = this.script.slice(this.at);
		const named = /^<<(-?)[ \t]*(['"]?)([^\s'"<>;&|()]+)\2/.exec(rest);
		if (!named) {
			this.at += 2;
			return;
		}
		this.heredocs.push({
			delimiter: named[3] ?? "",
			stripTabs: named[1] === "-",
			owner: this.words,
		});
		this.at += named[0].length;
	}

	/**
	 * Reads a heredoc's body, as a script when a shell is fed it, or its
	 * line pipes into one.
	 */
	private heredocBody(heredoc: Heredoc, piped: boolean): void {
		const s = this.script;
		const lines: string[] = [];
		while (this.at < s.length) {
			const end = s.indexOf("\n", this.at);
			const stop = end < 0 ? s.length : end;
			const line = s.slice(this.at, stop);
			this.at = stop + 1;
			const bare = heredoc.stripTabs ? line.replace(/^\t+/, "") : line;
			if (bare === heredoc.delimiter) break;
			lines.push(bare);
		}
		if (piped || feedsAShell(heredoc.owner)) this.inner(lines.join("\n"));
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
 * Where the `)` that closes the `(` at `open` is, past nested pairs and
 * quotes; the script's end when none does. With `asBash`, a `$'...'`
 * is a quote that ends where bash ends it; a `$$` starts none.
 */
function closing(s: string, open: number, asBash: boolean): number {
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

/** Where the backtick that closes the one at `open` is. */
function backtickEnd(s: string, open: number): number {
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
 * The `$'...'` whose first apostrophe is at `open` as bash has it:
 * where it ends, past each apostrophe a backslash stands before,
 * and its text, each backslash's form read as bash reads it.
 */
function dollarQuote(s: string, open: number): { end: number; text: string } {
	const end = endOf(s, open, "'", true);
	return { end, text: ansiDecoded(s.slice(open + 1, end)) };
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
