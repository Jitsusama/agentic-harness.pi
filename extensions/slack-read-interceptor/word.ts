/**
 * Word of a Slack thread or channel a session keeps reading.
 */

import type { CarriedWork } from "../../lib/jobs/index.ts";
import type { Taking } from "../../lib/jobs/take-up.ts";
import type { Word, WordDeps, WordEnd } from "../../lib/mesh/unit-word.ts";
import type { SlackRead } from "./reads.ts";

/** The kind a carried watch for word of a thread or channel is written down as. */
export const SLACK_WORD_WORK = "slack-word";

/** The sense a watch of `unit`, a thread or a channel, goes by. */
export function slackSense(unit: string): string {
	return unit;
}

/**
 * Watch for word of what `read` read, telling `ended` why once it is
 * over. Answers why not, where no watcher will take it.
 */
export function watchSlackWord(
	_read: SlackRead,
	_deps: WordDeps,
	_ended: (why: WordEnd) => void,
): Word | string {
	return "not written yet";
}

/** Watch on, here, for the word a move carried in. */
export function takeUpSlackWord(
	_work: CarriedWork,
	_deps: WordDeps,
	_held: (word: Word) => void,
	_ended: (unit: string, why: WordEnd) => void,
): Taking | undefined {
	return undefined;
}
