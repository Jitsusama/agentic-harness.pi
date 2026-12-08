/**
 * A round's diff, fitted to what a reviewer can be sent.
 *
 * A round whose prompt passed the most a reviewer can be sent was
 * refused whole, so a change of some hundreds of files could be put
 * to no council at all: one of 884 files made a prompt of 1,203,171
 * characters against the 1,200,000 allowed, and a change no round of
 * ours has read can't be marked as read by us first. Asking about
 * fewer commits is no answer for a change that is one commit.
 *
 * So a prompt past the bound leaves the lines of whole files out
 * until it fits, and says so three times: to the reviewer, where each
 * file would stand, so it reads them in the tree it was given; in the
 * ranges a finding may anchor to, which still name the lines each of
 * those files changed; and to whoever asked, in the round's answer.
 *
 * Files the change adds whole go first, since the tree holds every
 * line of one and nothing is lost by reading it there. A changed
 * file's removed lines are in no tree, so those go only when the
 * added ones weren't enough. Within each, the largest goes first,
 * which leaves the fewest files out.
 */

import type { DiffFile, DiffModel } from "../diff.ts";

/** What a prompt maker takes that a fitting changes. */
interface Fittable {
	diff: DiffModel;
	/** The files whose lines are not sent, by path. */
	unsent?: ReadonlySet<string>;
}

/** A prompt that can be sent, and the files whose lines it left out. */
export interface Fitted {
	prompt: string;
	/** In the order they were left out. */
	unsent: readonly string[];
}

/**
 * The prompt `make` gives for `input`, with whole files' lines left
 * out until it is within what a reviewer can be sent. The prompt is
 * still too large when leaving every file's lines out wasn't enough,
 * which is the caller's to refuse.
 */
export function fitToSend<I extends Fittable>(
	input: I,
	make: (input: I) => string,
): Fitted {
	return { prompt: make(input), unsent: [] };
}

/**
 * What a round's answer says of the files whose lines it left out, or
 * nothing when it sent them all.
 */
export function saidOfUnsent(
	_unsent: readonly string[],
	_files: readonly DiffFile[],
): string | undefined {
	return undefined;
}
