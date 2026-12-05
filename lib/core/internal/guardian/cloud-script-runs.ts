/**
 * What is kept of the script files a command runs as they are read
 * into the production cloud gate's judgement: the words a sourced
 * file has, the paths shown as left unread, and what tells a reading
 * with a run's words from the reading as it stands.
 */

import { runKey, type ScriptRun } from "./cloud-script-steps.ts";
import { handsOn, splitWords } from "./cloud-script-words.ts";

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
 * Whether the runs a file makes read with `words`, `filled`, are the
 * runs it makes as it stands, `bare`, with those words filled in and
 * nothing more: one for one in the order found, each the same file
 * read the same way from the same folder, with the words the shell
 * hands it ({@link handsOn}), a sourced file handed none having the
 * file's own. The words then hid no run, added none, moved none and
 * put none in another's place.
 */
export function alike(
	filled: readonly ScriptRun[],
	bare: readonly ScriptRun[],
	words: readonly string[],
): boolean {
	if (filled.length !== bare.length) return false;
	const where = (run: ScriptRun) =>
		`${run.folder}\0${runKey({ ...run, args: [] })}`;
	const split = splitWords(words);
	return bare.every((run, at) => {
		const made = filled[at];
		if (made === undefined || where(made) !== where(run)) return false;
		const handed = run.by === "source" && run.args.length === 0;
		return handed
			? made.args.length === words.length &&
					made.args.every((word, index) => word === words[index])
			: handsOn(run.args, split, made.args);
	});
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
