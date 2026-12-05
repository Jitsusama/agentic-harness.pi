/**
 * What the reader in `cloud-shell.ts` finds beside its own reading of
 * a line: how one call is told from another, where the calls a
 * heredoc's writing shell makes are put among the line's commands, how
 * far a reading beside a text has got, and which braces open and close
 * a group inside a `${ command; }`.
 */

import type { ShellCommand, ShellWord } from "./cloud-shell.ts";

/**
 * How far into a text the readings beside it have got: the commands
 * of a `${ command; }`, what a `$( )` holds past a bracket that
 * closes nothing to bash, and what a `$` a backslash joins to its
 * bracket runs. None is started again before there, so no stretch is
 * read over and over. A reader keeps one for its whole script, so a
 * reading that ran past a quoted word's end isn't made again by the
 * next word; a default or a heredoc's body, which ends it, has its
 * own.
 */
export interface Past {
	braces: number;
	bracket: number;
	joined: number;
}

/** A record of nothing read yet, but braces as far as `braces`. */
export function nonePast(braces = 0): Past {
	return { braces, bracket: 0, joined: 0 };
}

/** The words that end a compound command, after which one could start. */
const CLOSERS = new Set(["fi", "done", "esac"]);

/** The words a command may follow in the same command's words. */
const LEADS = new Set([
	..."if then else elif while until do ! time { coproc".split(" "),
]);

/**
 * Whether a `}` after these words of a command closes something in a
 * `${ command; }`: bash takes one for a closing brace where a command
 * could start, which is also right after the unquoted word that ends
 * a compound one.
 */
export function closesAfter(words: readonly ShellWord[]): boolean {
	const [only, more] = words;
	if (more !== undefined) return false;
	return !only || (!only.quoted && CLOSERS.has(only.text));
}

/**
 * Whether a `{` after these words of a command opens a group: where a
 * command could start, which is also after a word that leads one, as
 * `then {`, and after a function's name.
 */
export function opensGroup(words: readonly ShellWord[]): boolean {
	const [first, ...rest] = words;
	if (first && !first.quoted && first.text === "function")
		return rest.length === 1;
	return words.every((w) => !w.quoted && LEADS.has(w.text));
}

/**
 * A command as what is judged of it: whether a pipe feeds it, and its
 * words, each marked where it is quoted.
 */
export function said(command: ShellCommand): string {
	const words = command.words.map((w) => [w.text, w.quoted]);
	return JSON.stringify([command.piped, words]);
}

/**
 * Puts each list of `puts` before the command at the place it is
 * kept under, among `commands` from `start` on: one pass over them,
 * however many lists there are. A place past the last command puts
 * its list last.
 */
export function putBefore(
	commands: ShellCommand[],
	start: number,
	puts: ReadonlyMap<number, readonly ShellCommand[]>,
): void {
	const line = commands.splice(start);
	// One at a time: a line may hold more commands than a call takes.
	for (const [i, one] of line.entries()) {
		for (const put of puts.get(start + i) ?? []) commands.push(put);
		commands.push(one);
	}
	for (const put of puts.get(start + line.length) ?? []) commands.push(put);
}
