/**
 * A room's command as the production-cloud guard reads it, and the
 * guard's judgement of it within what is read of a stranger's words.
 * The ask is another machine's, so its words are chosen by whoever
 * runs there: a row of `eval` a few dozen long costs the guard
 * minutes and gigabytes read with no bound, on the machine the person
 * works at, before anybody is shown it.
 */

import {
	MOST_OWN_READING,
	readWithin,
} from "../../core/internal/guardian/cloud-read-budget.ts";
import {
	type CloudJudgement,
	judgeProductionCloud,
} from "../../core/internal/guardian/production-cloud-gate.ts";

/** A word a shell reads as it is written, with no quoting. */
const BARE_WORD = /^[A-Za-z0-9_@%+=:,./-]+$/;

/** What an ask is told whose words cost more to read than is read. */
export const COSTS_MORE =
	"its command nests to more reading than is read of one here, so what it would do can't be read";

/**
 * The command a shell would run as `argv`: each word as it is, or
 * inside single quotes where a shell would read it as anything else.
 * So the guard reads the words the daemon will run, and a word that is
 * a script for `sh -c` is still read as one.
 */
export function commandOf(argv: readonly string[]): string {
	return argv
		.map((word) =>
			BARE_WORD.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`,
		)
		.join(" ");
}

/**
 * Whether the guard finds a change to production in `command`, with
 * the projects `beside` counted as named in it; or nothing where its
 * words cost more to read than {@link MOST_OWN_READING}, which a
 * caller refuses as unread and never takes for no change.
 */
export function changeWithin(
	command: string,
	judged: CloudJudgement,
	beside: readonly string[] = [],
): boolean | undefined {
	const read = readWithin(MOST_OWN_READING, (budget) =>
		judgeProductionCloud(
			command,
			{ ...judged, budget, asWritten: true },
			beside,
		),
	);
	return "unread" in read ? undefined : read.found !== null;
}
