/**
 * What a command hands on, for the reader in `cloud-shell.ts`: the
 * program a word names, the shells a script may be fed to, and the
 * scripts a command's words hand to another shell.
 */

import { type ReadBudget, spend } from "./cloud-read-budget.ts";
import type { ShellCommand, ShellWord } from "./cloud-shell.ts";
import { RUNNERS } from "./cloud-shell-ends.ts";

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
