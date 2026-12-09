/**
 * What an arrival tells the session it placed about its trees: where a
 * tree the session left here before is kept, or a folder that isn't
 * its own was left (earlier-tree.ts), and which trees the work tool's
 * records don't name it on (arrival-holds.ts). Both are said whether
 * or not the arrival was whole, since a tree put aside stays so and an
 * arrival started again finds the carried one in its place and says
 * nothing of it. One teller tells both, so the arrival's script holds
 * no telling of its own that only a real room would exercise.
 *
 * A folder that was moved is told of as its tree came, not as the
 * arrival ends: every later tree, the notes and the session's
 * placing lie between the two, an hour of them where a tree waits on
 * its origin, and an arrival killed there would leave what the session
 * left on the room where nothing says. It is told of once, by where
 * it stood and where it lies, however often its line is handed over:
 * as it came, before the records are asked of it, and again among
 * the lines said as the arrival ends. A tree the records don't name
 * is told of at the end,
 * since another arrival of the same carry may write it down
 * meanwhile.
 *
 * Neither telling keeps the other from being tried, or the arrival
 * from ending as it would have: one that can't be written is said to
 * `warn` and, for a folder moved, tried once more as the arrival ends.
 *
 * What it doesn't do: tell anybody where the arrival is killed between
 * a folder's move and the answer of the call that moved it, a rename
 * or two and a look at its place. Its retry finds the carried tree
 * standing and has nothing to say of it.
 */

import { namedOn, tellUnheld } from "./arrival-holds.ts";
import { tellEarlier } from "./earlier-tree.ts";
import { messageOf } from "./message.ts";

/** One line an arrival said, as much of it as the tellings read. */
type Said = Parameters<typeof tellEarlier>[2][number] &
	Parameters<typeof tellUnheld>[2][number];

/** What tells a session of its trees as its arrival goes. */
export interface TreeTeller {
	/**
	 * Tells the session of the folder `line` says was moved, at once;
	 * answers the steer's file name, or nothing where it says none or
	 * the telling failed.
	 */
	said(line: Said): string | undefined;
	/**
	 * Tells what is left to tell once the arrival has `said` its last
	 * line: each folder moved that wasn't told of as it was said, and
	 * the trees the records don't name the session on by now. Answers
	 * the steers' file names.
	 */
	ended(said: readonly Said[]): readonly string[];
}

/** What a line says was moved: its tree's place and where each folder lies. */
function movedBy(line: Said): string {
	return JSON.stringify([line.path, line.earlier, line.stranded]);
}

/**
 * A teller for `session`, through its steer inbox under `root`, of the
 * trees its arrival says were put aside and of those the records in
 * `records` don't name it on. The records are asked again as it ends:
 * another arrival of this carry may have written a tree down since
 * this one found it standing.
 */
export function treeTeller(
	root: string,
	session: string,
	records: string,
	warn: (line: string) => void,
): TreeTeller {
	/** The moved folders the session was told of, by {@link movedBy}. */
	const told = new Set<string>();
	const earlier = (said: readonly Said[]): string | undefined => {
		const lines = said.filter((line) => !told.has(movedBy(line)));
		try {
			const name = tellEarlier(root, session, lines);
			for (const line of lines) told.add(movedBy(line));
			return name;
		} catch (error) {
			// The arrival ends as it would have; only the telling is lost.
			warn(
				`couldn't tell the session where the trees it left here before are kept: ${messageOf(error)}`,
			);
			return undefined;
		}
	};
	return {
		said: (line) => earlier([line]),
		ended(said) {
			const names = [earlier(said)];
			try {
				names.push(tellUnheld(root, session, said, namedOn(records, session)));
			} catch (error) {
				// As above: the trees stand either way.
				warn(
					`couldn't tell the session which trees the work tool's records don't name it on: ${messageOf(error)}`,
				);
			}
			return names.filter((name) => name !== undefined);
		},
	};
}
