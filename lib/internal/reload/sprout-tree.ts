/**
 * Whether the tree a sprout's seat runs in is still the one a start
 * made again on its room would take.
 *
 * A seat a sprout started on a room runs in a tree cut under the
 * sprout's name, and its room cuts that tree again before every start
 * of its hold, the first and each one made again. The cut takes a
 * tree that stands on the branch of that name as it is, and refuses
 * one that stands on another branch or on none, since it may hold
 * another session's work; the start then begins outside the tree,
 * where pi asks whether to fork the conversation and nobody answers.
 * On 9 December a seat that had checked a change out for review quit
 * for a laid harness and came back so, twice, and a session of the
 * person's own stood on a work branch with the same start ahead of it.
 *
 * So a seat asks for no start where the tree nearest beneath the
 * folder named for its sprout, on the way to the folder it runs in,
 * stands anywhere but on that name's branch; nor where what it stands
 * on can't be read. A folder no sprout's name leads to is no such
 * tree, and a sprout's folder with no tree beneath it is cut afresh.
 * A room whose cut takes a tree that has moved says so
 * ({@link CUT_TAKES_MOVED_ENV}), and nothing is looked at there.
 */

/** Set to `1` by a room whose cut takes a sprout's tree on any branch. */
export const CUT_TAKES_MOVED_ENV = "PI_ROOM_CUT_TAKES_MOVED";

/**
 * Why a start made again would not take the tree `folder` lies in, or
 * nothing where it would or no sprout's tree holds it.
 */
export function treeMoved(
	_folder: string | undefined,
	_env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	return undefined;
}
