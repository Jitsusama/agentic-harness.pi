/**
 * What an arrival tells the session it placed about its trees, once it
 * has said its last line: where a tree the session left here before is
 * kept (earlier-tree.ts), and which trees the work tool's records don't
 * name it on (arrival-holds.ts). Both are said whether or not the
 * arrival was whole, since a tree put aside stays so and an arrival
 * started again finds the carried one in its place and says nothing of
 * it. One call tells both, so the arrival's script holds no telling of
 * its own that only a real room would exercise.
 *
 * Neither telling keeps the other from being tried, or the arrival
 * from ending as it would have: one that can't be written is said to
 * `warn` and nothing more.
 *
 * What it doesn't do: tell anybody where the arrival is killed before
 * it gets here, which is after every tree is placed. Its retry finds
 * the carried trees standing and has nothing to say of them.
 */

import { namedOn, tellUnheld } from "./arrival-holds.ts";
import { tellEarlier } from "./earlier-tree.ts";
import { messageOf } from "./message.ts";

/** One line an arrival said, as much of it as the tellings read. */
type Said = Parameters<typeof tellEarlier>[2][number] &
	Parameters<typeof tellUnheld>[2][number];

/**
 * Tells `session`, through its steer inbox under `root`, of the trees
 * its arrival `said` were put aside and of those the records in
 * `records` don't name it on by now. The records are asked again as it
 * tells: another arrival of this carry may have written a tree down
 * since this one found it standing. Answers the steers' file names,
 * for each telling that had something to say and could say it.
 */
export function tellOfTrees(
	root: string,
	session: string,
	said: readonly Said[],
	records: string,
	warn: (line: string) => void,
): readonly string[] {
	const told: (string | undefined)[] = [];
	try {
		told.push(tellEarlier(root, session, said));
	} catch (error) {
		// The arrival ends as it would have; only the telling is lost.
		warn(
			`couldn't tell the session where the trees it left here before are kept: ${messageOf(error)}`,
		);
	}
	try {
		told.push(tellUnheld(root, session, said, namedOn(records, session)));
	} catch (error) {
		// As above: the trees stand either way.
		warn(
			`couldn't tell the session which trees the work tool's records don't name it on: ${messageOf(error)}`,
		);
	}
	return told.filter((name) => name !== undefined);
}
