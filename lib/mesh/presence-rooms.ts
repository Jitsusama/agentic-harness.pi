/**
 * What a session says of rooms, as its presence holds it: why a carry
 * to any room would be refused for a tree it holds, in the words the
 * carry itself would refuse with (lib/internal/carry/room-takes.ts).
 *
 * A carry to a room is refused where the session stands, before
 * anything ends, when it holds a tree the room wouldn't take. That
 * refusal is only heard by asking, so whoever chooses which session to
 * move to a room, a node easing its machine among them, would order one
 * carry after another to learn each stays. Said here, it is read from
 * afar with the trees it is about, and written again as they change.
 *
 * It is one line, or absent: absent says nothing either way, as a
 * session whose records can't be read, one on a harness that doesn't
 * say, or one no room would refuse. It can't see a room, so it says
 * only what this machine's own folders show, and the refusal at the
 * ask stays the answer.
 */

import {
	type LeavingFrom,
	refusesRooms,
} from "../internal/carry/room-takes.ts";
import { keptTreesHeldBy } from "../internal/work-records.ts";
import { cutWhole, oneLine } from "./one-line.ts";

/** The most characters of it a presence holds, before the mark of a cut. */
export const REFUSES_ROOMS_CHARS = 300;

/** What a presence read from disk says of rooms, held to its shape. */
export function refusesRoomsSaid(value: unknown): { refusesRooms?: string } {
	if (typeof value !== "string") return {};
	const said = cutWhole(oneLine(value), REFUSES_ROOMS_CHARS);
	return said === "" ? {} : { refusesRooms: said };
}

/**
 * What `session` says of rooms for the trees the broker's records in
 * `dir` say it holds, leaving `from`; nothing with no records. Asked at
 * every publish, and read as the trees themselves are (scope.ts's
 * `heldTreesOf`): never on the thread, what its presence last `said`
 * standing until the process's first reading lands. The trees are
 * judged in the order of their paths, so the one it names doesn't
 * change between two publishes of the same trees.
 */
export function roomsRefusedOf(
	session: string,
	dir: string | undefined,
	said: string | undefined,
	from?: LeavingFrom,
): () => { refusesRooms?: string } {
	if (dir === undefined) return () => ({});
	return () => {
		const held = keptTreesHeldBy(session, dir);
		if (held === undefined) return refusesRoomsSaid(said);
		return refusesRoomsSaid(refusesRooms([...held].sort(), from));
	};
}
