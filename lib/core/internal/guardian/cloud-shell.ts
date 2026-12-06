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

import {
	type ReadBudget,
	readAsBash,
	spend,
	sumAsBash,
} from "./cloud-read-budget.ts";
import {
	backtickEnd,
	closing,
	dollarQuote,
	parameterEnd,
} from "./cloud-shell-ends.ts";

export {
	type ReadBudget,
	ReadBudgetSpent,
	spend,
	withinBudget,
} from "./cloud-read-budget.ts";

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

/** How many characters `words` hold, with a space after each. */
export function lengthOf(words: readonly ShellWord[]): number {
	return words.reduce((sum, word) => sum + word.text.length + 1, 0);
}

/**
 * Where a heredoc is named: a dash that strips tabs, then its name,
 * which quotes and backslashes may hold in any mixture.
 */
const HEREDOC =
	/<<(-?)[ \t]*((?:'[^'\n]*'|"[^"\n]*"|\\[^\n]|[^\s'"\\<>;&|()])+)/y;

/** How a heredoc is named, and how much of the text names it. */
interface HeredocNaming {
	readonly length: number;
	/** The line that ends its body: the name without its quoting. */
	readonly name: string;
	readonly stripTabs: boolean;
	/** Whether any of the name is quoted, so its body stands as written. */
	readonly asWritten: boolean;
}

/**
 * Where main named a heredoc: its name whole in one pair of quotes
 * or in none, and no further.
 */
const HEREDOC_AS_MAIN = /<<(-?)[ \t]*(['"]?)([^\s'"<>;&|()]+)\2/y;

/**
 * The heredoc `text` names at `at`, where it names one; `asMain`, the
 * one main took it to name, whose body it read once, as written.
 */
export function heredocNamed(
	text: string,
	at: number,
	asMain = false,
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
	HEREDOC.lastIndex = at;
	const found = HEREDOC.exec(text);
	if (found === null) return undefined;
	const word = found[2] ?? "";
	const name = word.replace(/'([^']*)'|"([^"]*)"|\\(.)/g, "$1$2$3");
	return {
		length: found[0].length,
		name,
		stripTabs: found[1] === "-",
		asWritten: name !== word,
	};
}

/** A heredoc waiting for its body, which starts at the next line. */
interface Heredoc {
	readonly delimiter: string;
	readonly stripTabs: boolean;
	/** Whether its body stands as written, its name being quoted. */
	readonly asWritten: boolean;
	/** The command the heredoc feeds, filled in as it is read. */
	readonly owner: ShellWord[];
}

/** How one reading takes a quote inside `${...}`, and what it met. */
interface Reading {
	/** Whether such a quote is read as one. */
	readonly quotes: boolean;
	/** Whether a quote alone kept one from ending sooner, however deep. */
	torn: boolean;
	/**
	 * Whether it parted from main's reading: a `${` ended past its
	 * first `}`, or a heredoc was named otherwise.
	 */
	parted?: boolean;
	/** Whether it reads as main did ({@link shellAsMain}). */
	readonly asMain?: boolean;
	/**
	 * Whether a `$'...'` and a `$"..."` are read as bash has them,
	 * not as a `$` before a quote.
	 */
	readonly asBash?: boolean;
	/** Whether it met one of them, however deep. */
	met?: boolean;
}

/**
 * Each way `script` is read: the simple commands it runs, in the
 * order they are found. A quote inside `${...}` is one in a script
 * and a character in double quotes or a heredoc's body, and which of
 * them a part was isn't known. So where a quote alone keeps one from
 * ending sooner, however deep, the whole is read a second time with
 * every such quote a character. Each reading stands alone: a folder
 * changed to or a variable set counts for the commands after it in
 * that reading and in no other. A call found and not run only asks.
 *
 * Bash takes a `$'...'` whole for its text and a `$"..."` without
 * its `$`, and these read each as a `$` before a quote. So where one
 * is met the whole is read once more as bash has it
 * ({@link asBashToo}).
 */
export function shellReadings(
	script: string,
	budget?: ReadBudget,
): ShellCommand[][] {
	const { found, asBash } = readingsOf(script, budget);
	return [...found, ...asBash];
}

/** The readings a command's calls are judged from ({@link callReadings}). */
export interface CallReadings {
	/** Those made as ever ({@link shellReadings}'s, but for the last). */
	readonly asEver: ShellCommand[][];
	/** Main's, where one of those parted from it. */
	readonly asMain?: ShellCommand[] | undefined;
	/** Each made once more as bash has a dollar-quoted string, main's too. */
	readonly asBash: ShellCommand[][];
}

/**
 * Each reading a command's calls are judged from: those of
 * {@link shellReadings} and, where one parted from main's, main's
 * too ({@link shellAsMain}). Main ended a `${` at its first `}` and
 * read what stood past it as script, so a call it found there is
 * found still, beside what is read now. Its reading is paid as main
 * paid for it, from a sum of its own as large as `budget` came, so
 * the readings made now are paid no less for it. Main reads a
 * command that holds a dollar-quoted string once more as bash has
 * it, and so is its reading here: where a reading parted from it,
 * or with `always` wherever one was read as bash, and before the
 * others so read.
 */
export function callReadings(
	script: string,
	budget?: ReadBudget,
	always = false,
): CallReadings {
	const came = budget && { left: budget.left };
	const { found, asBash, parted, partedAsBash } = readingsOf(script, budget);
	const asMainToo = parted || partedAsBash || (always && asBash.length > 0);
	if (!asMainToo) return { asEver: found, asBash };
	// Where only the reading as bash parted, main's is the first, which
	// met what that was made for.
	const main: Reading = {
		quotes: false,
		torn: false,
		asMain: true,
		met: !parted,
	};
	const asMain = parted ? shellCommands(script, 0, came, main) : undefined;
	const more = asBashToo(script, budget, main);
	return { asEver: found, asMain, asBash: [...more, ...asBash] };
}

/**
 * The readings of {@link shellReadings}, and whether one made as ever
 * `parted` from main's, or the one made as bash did from main's so
 * read.
 */
function readingsOf(
	script: string,
	budget?: ReadBudget,
): {
	found: ShellCommand[][];
	asBash: ShellCommand[][];
	parted: boolean;
	partedAsBash: boolean;
} {
	// Asked for before a reading spends, to be as large as they may be.
	sumAsBash(budget);
	const first: Reading = { quotes: true, torn: false };
	const found = [shellCommands(script, 0, budget, first)];
	const more: Reading = { quotes: true, torn: false, asBash: true };
	const asBash = asBashToo(script, budget, first, more);
	const partedAsBash = more.parted === true;
	const parted = first.parted === true;
	if (!first.torn) return { found, asBash, parted, partedAsBash };
	const second: Reading = { quotes: false, torn: false };
	found.push(shellCommands(script, 0, budget, second));
	// A quote kept one from ending at its first `}`.
	return { found, asBash, parted: true, partedAsBash };
}

/**
 * `script` read once more where `reading` met a `$'...'` or a
 * `$"..."`, as bash has it: a `$'...'` ended past an apostrophe a
 * backslash stands before and taken for its text, a `$"..."` without
 * its `$`, a `$$` whole, and a backslash inside double quotes kept
 * where bash keeps it. It is read as `reading` was in all else, or as
 * `more` says. The reading before stands as it was, so this only
 * adds. It is paid for from the sum every reading as bash under
 * `budget` is ({@link sumAsBash}), and left out and counted where
 * that runs out ({@link readAsBash}).
 */
function asBashToo(
	script: string,
	budget: ReadBudget | undefined,
	reading: Reading,
	more: Reading = { ...reading, asBash: true, met: false },
): ShellCommand[][] {
	if (!reading.met) return [];
	const found = readAsBash(budget, (sum) =>
		shellCommands(script, 0, sum, more),
	);
	return found ? [found] : [];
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
	const reading: Reading = { quotes: false, torn: false, asMain: true };
	return shellCommands(script, 0, budget, reading);
}

/**
 * The readings main makes of `script`: its own ({@link shellAsMain})
 * and, where that meets a dollar-quoted string, the same once more
 * as bash has one, paid for and counted as {@link asBashToo} says.
 */
export function mainReadings(
	script: string,
	budget?: ReadBudget,
): ShellCommand[][] {
	sumAsBash(budget);
	const main: Reading = { quotes: false, torn: false, asMain: true };
	const first = shellCommands(script, 0, budget, main);
	return [first, ...asBashToo(script, budget, main)];
}

/** Every simple command one `reading` of `script` finds, in order. */
export function shellCommands(
	script: string,
	depth = 0,
	budget?: ReadBudget,
	reading: Reading = { quotes: true, torn: false },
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
	// Whether nothing but the shell's own words stands before a word,
	// so the word is the command's own: kept as the words go by, so no
	// word is looked at twice.
	let leads = true;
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
		if (name === "trap" && !reading.asMain && leads) {
			const code = words.slice(at + 1).find((w) => w.text !== "--");
			if (code && !code.text.startsWith("-")) read(code.text);
		}
		leads &&= /^(then|else|do|\{)$/.test(word.text);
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
		for (const found of shellCommands(
			code,
			this.depth + 1,
			this.budget,
			this.reading,
		)) {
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
	 * it, and as a `$` before a quote in any other.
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
		const reading = this.reading;
		if (reading.asMain) {
			const close = this.script.indexOf("}", this.at);
			const stop = close < 0 ? this.script.length - 1 : close;
			this.add(this.script.slice(this.at, stop + 1), stop + 1 - this.at);
			return;
		}
		const end = parameterEnd(this.script, this.at, reading.quotes);
		if (end !== this.script.indexOf("}", this.at)) reading.parted = true;
		// What a default or a pattern runs is run: `${X:-$(...)}`.
		this.substitutions(this.script.slice(this.at + 2, end));
		// Looked for no farther than its own end, so each is read once.
		const own = this.script.slice(this.at, end);
		if (reading.quotes && !reading.torn)
			reading.torn = parameterEnd(own, 0, false) < own.length;
		this.add(this.script.slice(this.at, end + 1), end + 1 - this.at);
	}

	/** Reads each `$(...)` and backtick pair of `text` no backslash keeps. */
	private substitutions(text: string): void {
		for (let i = 0; i < text.length; i++) {
			if (text[i] === "\\") i += 1;
			else if (text[i] === "$" && text[i + 1] === "(") {
				const end = closing(text, i + 1, this.reading.asBash);
				this.inner(text.slice(i + 2, end));
				i = end;
			} else if (text[i] === "`") {
				const end = backtickEnd(text, i);
				this.inner(text.slice(i + 1, end));
				i = end;
			}
		}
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
		const reading = this.reading;
		const named = heredocNamed(this.script, this.at, reading.asMain);
		const asMain = heredocNamed(this.script, this.at, true);
		if (named?.length !== asMain?.length || named?.name !== asMain?.name)
			reading.parted = true;
		if (!named) {
			this.at += 2;
			return;
		}
		this.heredocs.push({
			delimiter: named.name,
			stripTabs: named.stripTabs,
			asWritten: named.asWritten,
			owner: this.words,
		});
		this.at += named.length;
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
		if (!piped && !feedsAShell(heredoc.owner)) return;
		const body = lines.join("\n");
		// As written, for what the shell that feeds it runs itself, and
		// as the fed shell gets it, a backslash taken off what it keeps.
		this.inner(body);
		if (heredoc.asWritten) return;
		const fed = body.replace(/\\([\\$`\n])/g, (_, kept: string) =>
			kept === "\n" ? "" : kept,
		);
		if (fed !== body) this.inner(fed);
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
