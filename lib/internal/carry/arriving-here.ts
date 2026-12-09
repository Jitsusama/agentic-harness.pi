/**
 * What the machine's pi-carry hands an arrival that only a room ever
 * exercises: the room's shared folders, whether a pi here runs the
 * arriving session by now, and the telling of its trees as they come
 * ([`arrival-tells.ts`](arrival-tells.ts)).
 *
 * No test can stand a room up under the script, whose folders are the
 * machine's own, so each of the three was a line there that could be
 * dropped or turned with every test green: the session's record
 * counted as no pi running where it couldn't be read, which moves a
 * tree from under one; a moved folder told of only as the arrival
 * ends, an hour on; no room at all, which puts nothing aside. Made
 * here from the folders it is given, a test holds each.
 *
 * What it doesn't do: say which folders are the machine's. The script
 * names them, and a script that named the wrong registry would still
 * pass every test here.
 */

import { treeTeller } from "./arrival-tells.ts";
import type { ArrivalLine, Arriving } from "./arrive.ts";
import { runsByRecord } from "./quest-here.ts";

/** The machine's folders an arrival is made from, and how its lines are said. */
export interface ArrivingHere {
	readonly session: string;
	/** The quest workflow's registry of session records. */
	readonly registry: string;
	/** Where sessions' steer inboxes lie. */
	readonly steers: string;
	/** The work broker's records. */
	readonly records: string;
	/** The room's shared folders; nothing on any other machine. */
	readonly room: Arriving["room"];
	/** Says a line where the arrival's lines go. */
	readonly say: (line: ArrivalLine) => void;
	/** Hears of a telling that couldn't be written. */
	readonly warn: (line: string) => void;
}

/** What {@link arrivingHere} makes for an arrival. */
export interface ArrivesHere {
	/** What `arrive` is handed of this machine. */
	readonly arriving: Pick<Arriving, "room" | "runsHere" | "moved" | "say">;
	/** Every line the arrival said, in order. */
	readonly said: ArrivalLine[];
	/**
	 * Tells what is left to tell once the arrival has said its last
	 * line; answers the steers' file names.
	 */
	readonly ended: () => readonly string[];
}

/**
 * What an arrival of `here.session` on this machine is handed. A
 * session's record that can't be read, or that can't say whether its
 * pi runs, counts as a pi running it: the arrival would otherwise put
 * aside a tree that pi works in. A folder moved is told of as its
 * tree came, before the records are asked of it, which may wait on
 * their locks: an arrival killed after that would otherwise leave
 * what the session left here where nothing says. Each line is kept
 * as it is said, for what is left to tell as the arrival ends.
 */
export function arrivingHere(here: ArrivingHere): ArrivesHere {
	const said: ArrivalLine[] = [];
	const { steers, session, records, warn } = here;
	const trees = treeTeller(steers, session, records, warn);
	return {
		arriving: {
			room: here.room,
			runsHere: () => runsByRecord(here.registry, session, true),
			moved: (line) => {
				trees.said(line);
			},
			say: (line) => {
				said.push(line);
				here.say(line);
			},
		},
		said,
		ended: () => trees.ended(said),
	};
}
