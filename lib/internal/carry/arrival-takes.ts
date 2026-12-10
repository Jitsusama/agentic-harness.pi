/**
 * What a machine's pi-carry says its arrival takes, in one line, and
 * how a machine a session would leave reads that line. A leaving
 * machine can't see a room: a room laid with a pi-carry from before
 * its arrival made a tree in the trees its sessions share
 * (arrival-place.ts) refuses such a tree on arrival, once the session
 * has ended where it ran, so it arrives without the tree or starts
 * nowhere. So a room says what its pi-carry takes: whoever lays one
 * there writes the line `pi-carry takes` prints into the room's
 * declaration, the room's node copies it into the order of each carry
 * bound there (the steer's `takes`, lib/mesh/steer-who.ts), and the
 * session judges its own trees by it while it still runs
 * (room-takes.ts).
 *
 * The line is JSON: `takes`, the number 1, the shape this reader
 * knows; and `roomTrees`, whether an arrival here makes a tree in a
 * room's shared trees, which it does only on a room's disk. Whatever
 * else it holds is passed over, so a later pi-carry may say more. A
 * reader vouches for nothing it can't read: a word of another number,
 * one that is no such line, and one longer than any pi-carry prints
 * are none that says such a tree is made. They are told apart from
 * the word a node writes for a room that declared none
 * ({@link UNSAID}), and from an empty line, since what mends them
 * lies with whatever wrote the word and not in the room's
 * declaration.
 *
 * The line is the room's own claim, checked against nothing. Whatever
 * can write a room's declaration, or a session's inbox, can write any
 * word, as it can write the order itself: a false yes sends a carry on
 * as it went before any word was asked for, and a false no keeps a
 * session running where it is.
 */

import { type RoomDisk, roomShared } from "../paths.ts";

/** What stands for a room that declared nothing of its pi-carry. */
export const UNSAID = "unsaid";

/** What an order keeps for a word that came and couldn't be kept. */
export const UNREAD = "unread";

/** Longer than any line a pi-carry prints, so no word of one. */
const MOST = 400;

/** What a room's word says of a tree in the trees its sessions share. */
export type RoomTreesSaid = "made" | "not made" | "unsaid" | "unread";

/**
 * The line `pi-carry takes` prints on the machine whose disk is
 * `disk`, this one's by default: what this pi-carry's arrival takes
 * there.
 */
export function takesSaid(disk?: Pick<RoomDisk, "isFolder">): string {
	return JSON.stringify({
		takes: 1,
		roomTrees: roomShared(disk) !== undefined,
	});
}

/**
 * A steer's `takes` as an order keeps it: the room's word as it was
 * written, or {@link UNREAD} where what came is no string or runs
 * past any line a pi-carry prints. The node asked and something
 * answered, so it never reads as a node that wrote no word.
 */
export function takesKept(takes: unknown): string {
	return typeof takes === "string" && takes.length <= MOST ? takes : UNREAD;
}

/**
 * What `said`, a room's word as an order holds it, says of a tree
 * bound for the room's shared trees: made, not made, nothing, as a
 * room that declared none says and an empty line does, or a word
 * this reader can't read and so vouches for nothing by. The word for
 * none is read past the space around it, as the line is: a word
 * copied out of a file comes with the file's line end.
 */
export function roomTreesSaid(said: string): RoomTreesSaid {
	const word = said.trim();
	if (word === UNSAID || word === "") return "unsaid";
	if (said.length > MOST) return "unread";
	let line: unknown;
	try {
		line = JSON.parse(said);
	} catch {
		// No JSON is no line, as the word for one an order couldn't keep.
		return "unread";
	}
	if (typeof line !== "object" || line === null) return "unread";
	if (!("takes" in line) || line.takes !== 1) return "unread";
	if (!("roomTrees" in line) || typeof line.roomTrees !== "boolean") {
		return "unread";
	}
	return line.roomTrees ? "made" : "not made";
}
