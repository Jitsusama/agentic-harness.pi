/**
 * What is kept of the script files a command runs as they are read
 * into the production cloud gate's judgement: the words a sourced
 * file has, the paths shown as left unread, how a text is read
 * into the runs it names and filled with words, what tells a reading
 * with a run's words that hides a grave call of the file as it
 * stands, and what tells one whose words aren't surely the words
 * its file is handed.
 */

import { moved, type ScriptRun, type Steps } from "./cloud-script-steps.ts";
import { rewords } from "./cloud-script-words.ts";

/**
 * The runs a text names from a folder, the text read once for all;
 * as `by` runs them where it is given, a sourced one with its words.
 */
export type RunsOf = (
	text: string,
	folder: string,
	by?: ScriptRun,
) => ScriptRun[];

/** Whether a text runs no file, whatever folder it is read in. */
export type RunsNone = (text: string) => boolean;

/** A text as words make it, filled once for the same words. */
export type Fills = (
	text: string,
	words: readonly string[],
) => string | undefined;

/** How many unread paths are kept to show. */
const MOST_UNREAD = 8;

/** Keeps `path` among the unread to show, as far as they are shown. */
export function leftUnread(unread: string[], path: string): void {
	if (unread.length < MOST_UNREAD && !unread.includes(path)) unread.push(path);
}

/**
 * `run` as `by` runs it: a file sourced with no words of its own has
 * the words of the script that sources it.
 */
export function sourcedBy<Run extends { by?: string; args: readonly string[] }>(
	by: Run,
	run: Run,
): Run {
	return run.by === "source" && run.args.length === 0
		? { ...run, args: by.args }
		: run;
}

/**
 * A path that names no one file: a variable or a substitution,
 * which is read as one, a pattern or a list in braces.
 */
const UNNAMED = /[$*?[{]/;

/**
 * Whether a file that isn't read leaves the words of the others in
 * doubt: one sourced may set the words of the file that sources it,
 * and one whose path names no one file may be any.
 */
export function unnamed(run: { by?: string; path: string }): boolean {
	return run.by === "source" || UNNAMED.test(run.path);
}

/**
 * A word that moves what a text runs next to another folder, read
 * from the letters alone, so a longer word that holds them counts.
 */
const MOVES = /cd|pushd|popd/;

/**
 * Whether a file sourced, read as `text`, leaves the one that
 * sources it in doubt: it may change that file's words
 * ({@link rewords}), or the folder what it runs next is read in.
 */
export function unsettles(run: { by?: string }, text: string): boolean {
	return run.by === "source" && (rewords(text) || MOVES.test(text));
}

/**
 * Whether a file's text as a run's words `made` it surely does what
 * the file, which `stands` so, does run with them: it keeps the
 * words it is run with, and moves where the file as it stands
 * moves, by plain `cd`s alone.
 */
export type Sure = (made: string, stands: string) => boolean;

/**
 * {@link Sure} of texts read into `steps`: where each moves
 * ({@link moved}), or nothing where it may change its words
 * ({@link rewords}), looked through once however many readings make
 * the text.
 */
export function sureBy(steps: (text: string) => Steps): Sure {
	const looks = new Map<string, string | undefined>();
	const look = (text: string): string | undefined => {
		if (!looks.has(text))
			looks.set(text, rewords(text) ? undefined : moved(steps(text)));
		return looks.get(text);
	};
	return (made, stands) =>
		look(made) !== undefined && look(made) === look(stands);
}

/**
 * Whether a script read with its words, which found the `filled`
 * grave calls, hides one of those it holds as it `stands`: it found
 * fewer, or lacks one that holds no parameter, which no word changes.
 */
export function hides(
	filled: readonly string[],
	stands: readonly string[],
): boolean {
	if (stands.length > filled.length) return true;
	const found = new Set(filled);
	return stands.some((call) => !call.includes("$") && !found.has(call));
}
