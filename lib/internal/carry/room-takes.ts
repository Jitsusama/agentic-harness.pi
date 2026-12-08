/**
 * What a session holds that a room wouldn't take, judged where it
 * stands, before a carry there ends it. Every room's arrival puts a
 * tree directly within the work broker's trees (arrival-place.ts), and
 * a done file names each tree by where it lies under home, so a tree
 * lying anywhere else here may be refused there, after the session has
 * ended here: it arrives without the tree, or starts nowhere. Asked
 * first, the carry is refused while the session still runs, naming the
 * tree, and nothing has ended.
 *
 * The rule is the arrival's own, run over this machine's home and
 * trees, so the two can't drift, but for one place. A room's arrival
 * now also makes a tree in the trees folder its sessions share
 * (room-tree.ts), and this still passes no tree for there: a room on a
 * harness from before would refuse on arrival what passed here, after
 * the session had ended. It can't see the room, so a room whose
 * broker cuts its trees elsewhere than under home refuses on arrival
 * what passed here. A tree lying outside this machine's home is
 * refused too, the broker's own among them: a done file names it as it
 * stands, which is no place under a room's home.
 *
 * Only the trees a carry takes are judged. One gone from this machine,
 * or on no branch, stays here and is named to no room (stays-here.ts),
 * so it keeps no session from going. Whether a tree is gone is seen at
 * once; whether it is on a branch is git's to say, so only a carry asks
 * it ({@link roomRefusesCarry}), and what is said from afar
 * ({@link refusesRooms}) still names a tree on no branch.
 */

import { homedir } from "node:os";
import type { Exec } from "../../core/exec/index.ts";
import { oneLine } from "../../mesh/one-line.ts";
import { isRoom } from "../away/room.ts";
import { cutTreeDir } from "../work-records.ts";
import { placeRefused, ROOM_CHECKOUT_ROOTS } from "./arrival-place.ts";
import { withinHome } from "./handover.ts";
import { isGone, staysHere } from "./stays-here.ts";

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
 * The trees among `held`, still on this machine, that no room takes
 * where they lie.
 */
function untaken(held: readonly string[], from: LeavingFrom): string[] {
	return held.filter(
		(tree) =>
			!isGone(tree) &&
			(!withinHome(tree, from.home).startsWith("~") ||
				placeRefused(tree, from.home, from.trees, ROOM_CHECKOUT_ROOTS) !==
					undefined),
	);
}

/**
 * `refused` said as one: the first as it lies under home, on one line,
 * and how many more; nothing where there is none.
 */
function named(
	refused: readonly string[],
	from: LeavingFrom,
): string | undefined {
	const first = refused[0];
	if (first === undefined) return undefined;
	const tree = oneLine(withinHome(first, from.home));
	return refused.length === 1 ? tree : `${tree} and ${refused.length - 1} more`;
}

/** Why a carry to the room `to` is refused for `tree`, as {@link named} says it. */
function refusal(to: string, tree: string | undefined): string | undefined {
	return tree === undefined
		? undefined
		: `it holds ${tree}, which ${oneLine(to)} doesn't take`;
}

/**
 * Why a carry to the machine `to` is refused for a tree among `held`
 * that it wouldn't take; nothing where `to` is no room, or takes them
 * all. A tree on no branch is judged as any other: only
 * {@link roomRefusesCarry} asks git which a carry leaves here.
 */
export function roomRefuses(
	to: string,
	held: readonly string[],
	from?: LeavingFrom,
): string | undefined {
	if (!isRoom(to)) return undefined;
	const leaving = from ?? thisMachine();
	return refusal(to, named(untaken(held, leaving), leaving));
}

/**
 * As {@link roomRefuses}, for a carry about to go: a tree it would
 * leave here, being on no branch, is no reason, which `exec` asks git
 * of each tree a room wouldn't take. A machine that is no room is
 * asked nothing, and neither is git nor this machine's folders.
 */
export async function roomRefusesCarry(
	to: string,
	held: readonly string[],
	exec: Exec,
	from?: LeavingFrom,
): Promise<string | undefined> {
	if (!isRoom(to)) return undefined;
	const leaving = from ?? thisMachine();
	const going: string[] = [];
	for (const tree of untaken(held, leaving)) {
		if (!(await staysHere(exec, tree))) going.push(tree);
	}
	return refusal(to, named(going, leaving));
}

/**
 * `why`, a refusal as {@link roomRefuses} says it, said to the person
 * who asked for the carry: with what a room takes and what to do next,
 * since the reason alone names no way on. The reason itself stays as
 * it is, for whoever reads it from a record.
 */
export function toThePerson(why: string): string {
	return `${why}. A room takes only trees the work tool cut, so release that tree or move the work into one it cut, then Carry again`;
}

/**
 * What a session holding `held` says of rooms where it can be read
 * from afar: why a carry to any room would be refused, or nothing
 * where none would. A carry takes its quest's trees with it, all or
 * none, so `quest`, the trees of its quest here, are judged too, and
 * said only where every tree of its own is taken: its own is the one
 * its person can release.
 */
export function refusesRooms(
	held: readonly string[],
	from: LeavingFrom = thisMachine(),
	quest: readonly string[] = [],
): string | undefined {
	const own = named(untaken(held, from), from);
	if (own !== undefined) return `it holds ${own}, which no room takes`;
	const others = named(untaken(quest, from), from);
	return others === undefined
		? undefined
		: `its quest holds ${others}, which no room takes, and a carry takes its quest's trees too`;
}
