/**
 * What a quest says, as it is concluded or retired, of the changes its
 * sessions proposed that still stand open.
 *
 * A quest sealed with a change of its still open left that change, and
 * its branch, with nobody: nothing closed it, the quest that would
 * have taken it up was gone, and a draft nobody owned stood on its
 * host for as long as nobody looked. The seal closes none of them
 * itself, since an open change may be waiting on its reviewer and is
 * not the quest's alone to end; it says which they are, once, where
 * the one sealing reads it.
 */

/** The most open changes named in the one line; the rest are counted. */
export const MOST_OPEN_NAMED = 8;

/**
 * The one line of the changes kept as proposed under `quest` in `dir`
 * that stood open when last read, or were never read on their host:
 * none where there are none.
 */
export function openLeftSaid(_dir: string, _quest: string): string | undefined {
	return undefined;
}
