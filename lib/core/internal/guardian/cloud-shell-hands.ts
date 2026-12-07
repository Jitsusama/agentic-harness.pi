/**
 * A command as the reader in `cloud-shell.ts` hands it over, and what
 * it hands on: the program a word names, the shells a script may be
 * fed to, and the scripts a command's words hand to another shell.
 */

import { type ReadBudget, spend } from "./cloud-read-budget.ts";
import { alike } from "./cloud-shell-beside.ts";
import { type HeredocNaming, RUNNERS } from "./cloud-shell-ends.ts";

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

/** A heredoc waiting for its body, which starts at the next line. */
export interface Heredoc extends HeredocNaming {
	/** The command the heredoc feeds, filled in as it is read. */
	readonly owner: ShellWord[];
}

/** Shells whose `-c` string, heredoc or here-string is a script. */
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh", "fish"]);

/** A command's word in command position, by its last path part. */
export function programName(word: string): string {
	return word.slice(word.lastIndexOf("/") + 1);
}

/** Whether a heredoc's command is a shell, which runs its body. */
export function feedsAShell(owner: readonly ShellWord[]): boolean {
	return owner.some((w) => !w.quoted && SHELLS.has(programName(w.text)));
}

/**
 * Whether a command runs what a file among its words holds, as a
 * shell does, and `source` or `.`: a `<( )` there writes its script.
 */
export function runsItsFile(words: readonly ShellWord[]): boolean {
	const runs = (w: ShellWord) => !w.quoted && /^(source|\.)$/.test(w.text);
	return feedsAShell(words) || words.some(runs);
}

/**
 * The scripts a command hands to another shell: a shell's `-c` string,
 * `eval`'s words, and a runner's quoted word, as `watch 'gcloud ...'`.
 * Each is read as a script.
 */
export function scriptsWithin(
	command: ShellCommand,
	budget: ReadBudget | undefined,
	handed: (script: string, deeper?: number) => readonly ShellCommand[],
	asMain = false,
): ShellCommand[] {
	const found: ShellCommand[] = [];
	// One at a time: a script may hold more commands than a call takes
	// as arguments.
	const read = (script: string) => {
		evalled = 0;
		for (const within of handed(script)) found.push(within);
	};
	// How many of the last found an `eval` among these words said,
	// with nothing said between, and how many an `eval` these words
	// held so far. The words after a later `eval` end the words after
	// the one before, which bash runs one script deeper, so they are
	// read from there: as the one before had them read, down to where
	// a script is read flat. What that finds is left out only where
	// it is the end of what stands, each alike and in its place, so
	// nothing found moves or goes. Said again each time, ten in a row
	// found one command a thousand times, each read on by whoever
	// asked.
	let evalled = 0;
	let evals = 0;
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
			const rest = words.slice(at + 1).map((w) => w.text);
			const said = handed(rest.join(" "), evals);
			evals += 1;
			const from = found.length - said.length;
			const stands =
				said.length <= evalled &&
				said.every((one, nth) => alike(one, found[from + nth] ?? one));
			if (!stands) {
				for (const one of said) found.push(one);
				evalled += said.length;
			}
		}
		// `trap 'script' EXIT` runs its first word when the signal comes.
		if (name === "trap" && !asMain && leads) {
			const code = words.slice(at + 1).find((w) => w.text !== "--");
			if (code && !code.text.startsWith("-")) read(code.text);
		}
		leads &&= /^(then|else|do|\{)$/.test(word.text);
		if (word.quoted && runner) read(word.text);
		if (RUNNERS.has(name)) runner = true;
	}
	return found;
}

/** What a command handed on, and the depth of the reader that first opened it. */
interface Said {
	readonly found: readonly ShellCommand[];
	readonly depth: number;
}

/** What each command of a reading handed on, as it stands after it. */
const SAID = new WeakMap<object, WeakMap<ShellCommand, Said>>();

/**
 * What a command hands on, as {@link scriptsWithin} reads it, or
 * nothing where it hands no script on. A reader is passed the
 * commands of the scripts inside it, each opened there already and
 * followed by what it handed on, and opens each again, since a
 * script is read for more from higher up. It is read then from as
 * deep as it was first, which is as deep as bash runs it, so the
 * same words are found but for what a higher reader reads beside
 * them. What that finds is left out only where the very commands it
 * handed on before stand next after it among the reader's own, as
 * many, each alike and in its place: a command worded the same that
 * came another way is no such one. Said again each time, ten
 * `eval`s seven `$( )` deep said one command forty thousand times.
 */
export function handedBy(
	command: ShellCommand,
	budget: ReadBudget | undefined,
	handed: (script: string, deeper?: number) => readonly ShellCommand[],
	reading: { readonly asMain?: boolean },
	reader: { readonly commands: readonly ShellCommand[] },
	at: number,
	depth: number,
): readonly ShellCommand[] | undefined {
	const said = SAID.get(reading) ?? new WeakMap<ShellCommand, Said>();
	SAID.set(reading, said);
	const before = said.get(command);
	const sunk = Math.max(0, (before?.depth ?? depth) - depth);
	let hands = false;
	const found = scriptsWithin(
		command,
		budget,
		(script, deeper = 0) => {
			hands = true;
			return handed(script, deeper + sunk);
		},
		reading.asMain,
	);
	if (!hands) return undefined;
	const stands =
		before?.found.length === found.length &&
		before.found.every(
			(one, nth) =>
				one === reader.commands[at + 1 + nth] && alike(one, found[nth] ?? one),
		);
	if (stands) return [];
	said.set(command, { found, depth: depth + sunk });
	return found;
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
