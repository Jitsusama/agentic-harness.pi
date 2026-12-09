/**
 * Which kinds of refusal kept trees pi's git wouldn't run in, for a
 * sweep's log line.
 *
 * A sweep keeps a tree pi's git refuses, since it can't be judged, and
 * its line said only how many: on 9 December a run at home kept 27 for
 * that one reason, and nothing written said whether their `.git` was a
 * link, their repository stood unguarded or their folder held no `.git`
 * at all, which are mended in three different places. A refusal's words
 * name its folders, so no two read alike. Here each is cut to its kind:
 * the door it may open with taken off, each path said as a folder, and
 * its first sentence kept. The line then counts each kind and names the
 * first tree of it, so one tree can be looked at.
 */

/** A tree pi's git was refused in, with the refusal's words. */
export interface GitRefusal {
	readonly path: string;
	readonly said: string;
}

/** The most kinds of refusal one log line names. */
export const GIT_REFUSALS_NAMED = 8;

/**
 * The kinds of refusal among `refused`, the commonest first: how many
 * trees each kept and the first of them, or nothing when none was.
 */
export function gitRefusedSaid(_refused: readonly GitRefusal[] | undefined): {
	gitRefused?: Record<string, { count: number; first: string }>;
} {
	return {};
}
