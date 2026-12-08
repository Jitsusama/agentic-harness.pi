/**
 * What a session holds that a room wouldn't take, judged where it
 * stands, before a carry there ends it. A room's arrival puts a tree
 * only directly within the work broker's trees (arrival-place.ts), and
 * a done file names each tree by where it lies under home, so a tree
 * lying anywhere else here is refused there, after the session has
 * ended here: it arrives without the tree, or starts nowhere. Asked
 * first, the carry is refused while the session still runs, naming the
 * tree, and nothing has ended.
 *
 * The rule is the arrival's own, run over this machine's home and
 * trees, so the two can't drift: what widens where a room puts a tree
 * widens what may leave for one. It can't see the room, so a room whose
 * broker cuts its trees elsewhere than under home refuses on arrival
 * what passed here.
 */

import { homedir } from "node:os";
import { oneLine } from "../../mesh/one-line.ts";
import { isRoom } from "../away/room.ts";
import { cutTreeDir } from "../work-records.ts";
import { placeRefused, ROOM_CHECKOUT_ROOTS } from "./arrival-place.ts";
import { withinHome } from "./handover.ts";

/** The machine a session would leave: its home and the broker's trees. */
export interface LeavingFrom {
	readonly home: string;
	readonly trees: string;
}

/** This machine, as a session on it would leave it. */
function thisMachine(): LeavingFrom {
	return { home: homedir(), trees: cutTreeDir() };
}

/**
 * The trees among `held` no room takes, said as one: the first as it
 * lies under home, on one line, and how many more; nothing where a room
 * takes them all.
 */
function untaken(
	held: readonly string[],
	from: LeavingFrom,
): string | undefined {
	const refused = held.filter(
		(tree) =>
			placeRefused(tree, from.home, from.trees, ROOM_CHECKOUT_ROOTS) !==
			undefined,
	);
	const first = refused[0];
	if (first === undefined) return undefined;
	const named = oneLine(withinHome(first, from.home));
	return refused.length === 1
		? named
		: `${named} and ${refused.length - 1} more`;
}

/**
 * Why a carry to the machine `to` is refused for a tree among `held`
 * that it wouldn't take; nothing where `to` is no room, or takes them
 * all.
 */
export function roomRefuses(
	to: string,
	held: readonly string[],
	from: LeavingFrom = thisMachine(),
): string | undefined {
	if (!isRoom(to)) return undefined;
	const tree = untaken(held, from);
	return tree === undefined
		? undefined
		: `it holds ${tree}, which ${oneLine(to)} doesn't take`;
}

/**
 * What a session holding `held` says of rooms where it can be read
 * from afar: why a carry to any room would be refused, or nothing
 * where none would.
 */
export function refusesRooms(
	held: readonly string[],
	from: LeavingFrom = thisMachine(),
): string | undefined {
	const tree = untaken(held, from);
	return tree === undefined
		? undefined
		: `it holds ${tree}, which no room takes`;
}
