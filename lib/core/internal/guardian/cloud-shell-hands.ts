/**
 * A command as the reader in `cloud-shell.ts` hands it over, and what
 * it hands on: the program a word names, the shells a script may be
 * fed to, and the scripts a command's words hand to another shell.
 */

import { type ReadBudget, spend } from "./cloud-read-budget.ts";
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

/** Each command's words as one text, made once: some hold thousands. */
const WORDED = new WeakMap<ShellCommand, string>();

/** A command as its words say it, to tell one said again by. */
function worded(one: ShellCommand): string {
	const made = WORDED.get(one);
	if (made !== undefined) return made;
	const text = `${one.piped}\n${one.words.map((w) => `${w.quoted}\t${w.text}`).join("\n")}`;
	WORDED.set(one, text);
	return text;
}

/**
 * The scripts a command hands to another shell: a shell's `-c` string,
 * `eval`'s words, and a runner's quoted word, as `watch 'gcloud ...'`.
 * Each is read as a script.
 */
export function scriptsWithin(
	command: ShellCommand,
	budget: ReadBudget | undefined,
	handed: (script: string) => readonly ShellCommand[],
	asMain = false,
): ShellCommand[] {
	const found: ShellCommand[] = [];
	// One at a time: a script may hold more commands than a call takes
	// as arguments.
	const read = (script: string) => {
		for (const within of handed(script)) found.push(within);
	};
	const words = command.words;
	// What an `eval` among these words found: the words after a later
	// one end the words after the first, so what a later one finds
	// again is said once. Said each time, ten in a row found one
	// command a thousand times, each read on by whoever asked.
	const evalled = new Set<string>();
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
			const fresh = handed(rest.join(" ")).filter(
				(one) => !evalled.has(worded(one)),
			);
			for (const one of fresh) found.push(one);
			for (const one of fresh) evalled.add(worded(one));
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

/** What each command of a reading has said it hands on, so far. */
const SAID = new WeakMap<object, WeakMap<ShellCommand, ShellCommand[]>>();

/** A reader's commands as a set, made once. */
const HELD = new WeakMap<readonly ShellCommand[], Set<ShellCommand>>();

/**
 * What a command hands on, as {@link scriptsWithin} reads it, or
 * nothing where it hands no script on. A reader is passed the
 * commands of the scripts inside it, each already opened there and
 * said with what it handed on. It opens each again, since a script
 * is read for more from a reader higher up; but where all a command
 * said before stands among this reader's own, it says only what it
 * had not said, each as often as it now stands more than before.
 * Said again each time, ten `eval`s seven `$( )` deep said one
 * command forty thousand times.
 */
export function handedBy(
	command: ShellCommand,
	budget: ReadBudget | undefined,
	handed: (script: string) => readonly ShellCommand[],
	reading: { readonly asMain?: boolean },
	reader: { readonly commands: readonly ShellCommand[] },
): readonly ShellCommand[] | undefined {
	let hands = false;
	const found = scriptsWithin(
		command,
		budget,
		(script) => {
			hands = true;
			return handed(script);
		},
		reading.asMain,
	);
	if (!hands) return undefined;
	const said = SAID.get(reading) ?? new WeakMap<ShellCommand, ShellCommand[]>();
	SAID.set(reading, said);
	const held = HELD.get(reader.commands) ?? new Set(reader.commands);
	HELD.set(reader.commands, held);
	const before = said.get(command) ?? [];
	if (!before.every((one) => held.has(one))) {
		said.set(command, found);
		return found;
	}
	const times = new Map<string, number>();
	for (const one of before)
		times.set(worded(one), (times.get(worded(one)) ?? 0) + 1);
	const fresh = found.filter((one) => {
		const left = times.get(worded(one)) ?? 0;
		times.set(worded(one), left - 1);
		return left < 1;
	});
	said.set(command, [...before, ...fresh]);
	return fresh;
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
