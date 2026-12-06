/**
 * What is kept of the script files a command runs as they are read
 * into the production cloud gate's judgement: the words a sourced
 * file has, the paths shown as left unread, how a text is read
 * into the runs it names and filled with words.
 */

import type { ScriptRun } from "./cloud-script-steps.ts";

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
