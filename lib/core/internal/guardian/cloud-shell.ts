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
 * nothing.
 *
 * It is a reader for one judgement, not a shell: where it can't tell,
 * it finds more commands rather than fewer, since a command it finds and
 * shouldn't only asks.
 */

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

/** The heredoc `text` names at `at`, where it names one. */
export function heredocNamed(
	text: string,
	at: number,
): HeredocNaming | undefined {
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
 */
export function shellReadings(
	script: string,
	budget?: ReadBudget,
): ShellCommand[][] {
	const first: Reading = { quotes: true, torn: false };
	const found = shellCommands(script, 0, budget, first);
	if (!first.torn) return [found];
	const second: Reading = { quotes: false, torn: false };
	return [found, shellCommands(script, 0, budget, second)];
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

	constructor(
		script: string,
		depth: number,
		budget: ReadBudget | undefined,
		reading: Reading,
		braced = false,
	) {
		this.script = script;
		this.depth = depth;
		this.budget = budget;
		this.reading = reading;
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
	 * read: bash takes one for a closing brace where a command could
	 * start, and ends the whole at the first that closes no
	 * `{ ...; }` inside it.
	 */
	private closes(): boolean {
		return this.braced && !this.inWord && this.words.length === 0;
	}

	/** Steps over the `}` of a `{ ...; }` inside a `${ command; }`. */
	private stepOut(): void {
		this.open -= 1;
		this.at += 1;
	}

	private endWord(): void {
		if (this.braced && !this.quoted && this.text === "{") this.open += 1;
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

	private doubleQuoted(): void {
		const s = this.script;
		let i = this.at + 1;
		while (i < s.length && s[i] !== '"') {
			const ran = s[i] === "$" ? this.ran(s, i) : undefined;
			if (s[i] === "\\" && i + 1 < s.length) {
				this.text += s[i + 1];
				i += 2;
			} else if (ran !== undefined) {
				this.text += "$(…)";
				i = ran + 1;
			} else if (s[i] === "`") {
				const end = backtickEnd(s, i);
				this.inner(ticked(s.slice(i + 1, end), true));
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

	/** A `$`: what it runs where it runs something, or what it names. */
	private dollar(next: string): void {
		const ran = this.ran(this.script, this.at);
		if (ran !== undefined) this.add("$(…)", ran + 1 - this.at);
		else if (next === "{") this.parameter();
		else this.add("$", 1);
	}

	/**
	 * Reads what the `$` at `at` of `text` runs, and says where that
	 * ends: a `$(...)`, or the `${ command; }` and `${| command; }` of
	 * bash 5.3, past each line a backslash ends between the `$` and
	 * its bracket, which bash joins first. Nothing where it runs none.
	 */
	private ran(text: string, at: number): number | undefined {
		const open = pastJoins(text, at + 1);
		if (text[open] === "(") {
			const end = closing(text, open);
			this.inner(text.slice(open + 1, end));
			return end;
		}
		const first = pastJoins(text, open + 1);
		if (text[open] !== "{" || !/^[ \t\n|]/.test(text.slice(first))) return;
		return this.inBraces(text, first + 1);
	}

	/**
	 * Reads the commands of a `${ command; }` whose inside starts at
	 * `from` of `text`, and says where its `}` is. Paid for by what
	 * it read; past the deepest reading only its end is looked for.
	 */
	private inBraces(text: string, from: number): number {
		if (this.depth >= DEEPEST)
			return from - 2 + parameterEnd(`\${${text.slice(from)}`, 0);
		const { depth, budget, reading } = this;
		const inside = text.slice(from);
		const reader = new Reader(inside, depth + 1, budget, reading, true);
		reader.read();
		spend(budget, reader.at + 1);
		// One at a time, as `inner` adds them.
		for (const found of reader.commands) this.commands.push(found);
		return from + reader.at;
	}

	private parameter(): void {
		const reading = this.reading;
		const end = parameterEnd(this.script, this.at, reading.quotes);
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
			else if (text[i] === "$") i = this.ran(text, i) ?? i;
			else if (text[i] === "`") {
				const end = backtickEnd(text, i);
				this.inner(ticked(text.slice(i + 1, end)));
				i = end;
			}
		}
	}

	private backticks(): void {
		const end = backtickEnd(this.script, this.at);
		this.inner(ticked(this.script.slice(this.at + 1, end)));
		this.add("$(…)", end + 1 - this.at);
	}

	private subshell(): void {
		const end = closing(this.script, this.at);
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
		const named = heredocNamed(this.script, this.at);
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
	 * Reads a heredoc's body: as a script when a shell is fed it, or its
	 * line pipes into one, and for what the shell that writes it runs
	 * itself, whatever is fed it (`cat <<EOF` with a line `$(gcloud
	 * projects delete x)` runs the delete before cat reads a word).
	 */
	private heredocBody(heredoc: Heredoc, piped: boolean): void {
		const body = this.bodyLines(heredoc).join("\n");
		const script = piped || feedsAShell(heredoc.owner);
		const from = this.commands.length;
		// As written, for what the shell that feeds it runs itself, and
		// as the fed shell gets it, a backslash taken off what it keeps.
		if (script) this.inner(body);
		if (heredoc.asWritten) return;
		const fed = body.replace(/\\([\\$`])/g, "$1");
		if (script && fed !== body) this.inner(fed);
		this.written(body, from);
	}

	/**
	 * The lines of a heredoc's body, to the one that is its name. Under
	 * an unquoted name bash first joins a line a lone backslash ends to
	 * the next, and looks for the name, and for the tabs a dash
	 * strips, in the line so joined (measured on bash 5.3: `x \` above
	 * the name's line ends no body, and `EO\` above `F` ends one).
	 */
	private bodyLines(heredoc: Heredoc): string[] {
		const lines: string[] = [];
		while (this.more()) {
			let line = this.line();
			while (!heredoc.asWritten && JOINED.test(line) && this.more())
				line = line.slice(0, -1) + this.line();
			const bare = heredoc.stripTabs ? line.replace(/^\t+/, "") : line;
			if (bare === heredoc.delimiter) break;
			lines.push(bare);
		}
		return lines;
	}

	/** Whether any of the script is left. */
	private more(): boolean {
		return this.at < this.script.length;
	}

	/** Takes the line at hand, and steps past its end. */
	private line(): string {
		const end = this.script.indexOf("\n", this.at);
		const stop = end < 0 ? this.script.length : end;
		const line = this.script.slice(this.at, stop);
		this.at = stop + 1;
		return line;
	}

	/**
	 * What the shell that writes an unquoted heredoc's `body` runs
	 * itself: each `$(...)` and backtick pair no backslash keeps, and
	 * what a `${...}` default runs, inside the body's quotes and after
	 * a `#` in it too, since neither is a quote or a comment to that
	 * shell (measured on bash 5: `bash <<EOF` with `echo '$(id)'` or
	 * `# $(id)` runs id). A command the body's own reading found since
	 * `from` is the same call, and is counted once.
	 */
	private written(body: string, from: number): void {
		const found = new Set(this.commands.slice(from).map(said));
		const start = this.commands.length;
		this.substitutions(body);
		const ran = this.commands.splice(start);
		// One at a time, as `inner` adds them.
		for (const one of ran) if (!found.has(said(one))) this.commands.push(one);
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

/** A line a lone backslash ends, which bash joins to the next. */
const JOINED = /(?:^|[^\\])(?:\\\\)*\\$/;

/** A command as its words, each marked where it is quoted, to tell one from another. */
function said(command: ShellCommand): string {
	return JSON.stringify(command.words.map((w) => [w.text, w.quoted]));
}

/** Whether a heredoc's command is a shell, which runs its body. */
function feedsAShell(owner: readonly ShellWord[]): boolean {
	return owner.some((w) => !w.quoted && SHELLS.has(programName(w.text)));
}

/**
 * Where the `)` that closes the `(` at `open` is, past nested pairs and
 * quotes; the script's end when none does.
 */
function closing(s: string, open: number): number {
	let deep = 0;
	for (let i = open; i < s.length; i++) {
		const c = s[i];
		if (c === "\\") i += 1;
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

/**
 * Where the `}` that closes the `${` at `open` is, past the ones
 * inside it, escapes and, where `quotes` are read, each quote that
 * closes: `'...'`, `"..."` and `$'...'`. A quote nothing closes is
 * a character, as an apostrophe is in a heredoc's body. The script's
 * end when no `}` closes it.
 */
export function parameterEnd(s: string, open: number, quotes = true): number {
	let deep = 0;
	for (let i = open; i < s.length; i++) {
		const c = s[i];
		const ansi = c === "$" && s[i + 1] === "'";
		if (c === "\\") i += 1;
		else if (quotes && (ansi || c === "'" || c === '"')) {
			const end = ansi ? endOf(s, i + 1, "'", true) : endOf(s, i, c);
			if (end < s.length) i = end;
		} else if (c === "$" && s[i + 1] === "{") deep += 1;
		else if (c === "}") {
			deep -= 1;
			if (deep === 0) return i;
		}
	}
	return s.length;
}

/**
 * Where `s` goes on from `at`, past each line a backslash ends there:
 * bash joins such a line to the next before it reads either.
 */
function pastJoins(s: string, at: number): number {
	let i = at;
	while (s[i] === "\\" && s[i + 1] === "\n") i += 2;
	return i;
}

/**
 * What a backtick pair runs of its `inside`: bash takes a backslash
 * off a backslash, a `$` and a backtick there, and off a double quote
 * too where the pair stands in double quotes, so one pair holds
 * another.
 */
function ticked(inside: string, quoted = false): string {
	return inside.replace(quoted ? /\\([\\$`"])/g : /\\([\\$`])/g, "$1");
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
