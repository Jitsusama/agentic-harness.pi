/**
 * What a session holds that a room wouldn't take, judged where it
 * stands, before a carry there ends it. A room's arrival puts a tree
 * directly within the work broker's trees, or makes it in the trees
 * folder its sessions share (arrival-place.ts), and a done file names
 * each tree by where it lies under home, so a tree lying anywhere else
 * here may be refused there, after the session has ended here: it
 * arrives without the tree, or starts nowhere. Asked first, the carry
 * is refused while the session still runs, naming the tree, and
 * nothing has ended.
 *
 * The rule is the arrival's own, so the two can't drift. A place in
 * the broker's trees is judged over this machine's home and trees, as
 * its links lead. A place in a room's shared trees is judged by its
 * name under home alone, `~/world/trees` by a tree's name or as its
 * `src`, since a room's home reaches those trees by that name whatever
 * it leads to here. It can't see the room, so four things a room may
 * still refuse on arrival pass here: a room whose pi-carry is from
 * before its arrival made such trees (unless the carry's order holds
 * the room's own word on that, {@link roomRefusesOrdered}, which the
 * person's own Carry never does), a room whose broker cuts its trees
 * elsewhere than under home, a place where something already
 * stands in the room's shared trees that is neither the tree as
 * carried nor one this session's own arrival left there
 * (earlier-tree.ts), and a tree of a repository the room's store
 * doesn't hold, holds only part of, or holds without a commit the
 * tree needs yet, since a tree there is only made from that store
 * (room-tree.ts). Each surfaces after the session has ended here. A
 * tree lying outside this machine's home is refused too, the broker's
 * own among them: a done file names it as it stands, which is no place
 * under a room's home. One is not: the tree a room's own work tool cut
 * in the trees its sessions share, which its record spells by where it
 * lies on the room's disk. A carry spells that as home's link reaches
 * it (held-once.ts), so it is judged here by that name as one whose
 * record came so. The broker's own in a hidden folder of those trees
 * keep their spelling and are refused as before: another room keeps
 * its broker's trees elsewhere and takes no hidden name.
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
import {
	placeRefused,
	ROOM_CHECKOUT_ROOTS,
	roomSharesPlace,
} from "./arrival-place.ts";
import { type RoomTreesSaid, roomTreesSaid } from "./arrival-takes.ts";
import { withinHome } from "./handover.ts";
import { heldOnce } from "./held-once.ts";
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
 * where they lie. A folder its records spell two ways is one tree,
 * judged by its spelling under home (held-once.ts), as the carry
 * names it, and so is one home's link to a room's shared trees
 * reaches, though no record spells it so.
 */
function untaken(held: readonly string[], from: LeavingFrom): string[] {
	return heldOnce(held, from.home).filter((tree) => {
		if (isGone(tree)) return false;
		const named = withinHome(tree, from.home);
		if (!named.startsWith("~")) return true;
		if (roomSharesPlace(named)) return false;
		return (
			placeRefused(tree, from.home, from.trees, ROOM_CHECKOUT_ROOTS) !==
			undefined
		);
	});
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
 * The machine a carry goes to, with the room's word on what its
 * pi-carry takes where the order that asked the carry held one.
 */
export type Going = { readonly to: string; readonly takes?: string };

/**
 * As {@link roomRefusesCarry}, for a carry whose order may hold the
 * room's own word on what its pi-carry takes (`going.takes`,
 * arrival-takes.ts). Where it holds one, a tree the carry takes that
 * is bound for the room's shared trees is refused too, unless the
 * word says its arrival makes such a tree: it gives a session that
 * stays, running, rather than one ended here whose arrival refused
 * its tree, and it costs every such carry to a room that declared
 * nothing, whatever pi-carry it has, until its declaration is
 * written. An order with no word is judged by the room's name alone,
 * as every carry was. A tree in the broker's trees is never judged by
 * the word: every pi-carry puts one there.
 */
export async function roomRefusesOrdered(
	going: Going,
	held: readonly string[],
	exec: Exec,
	from?: LeavingFrom,
): Promise<string | undefined> {
	const byName = await roomRefusesCarry(going.to, held, exec, from);
	if (byName !== undefined || going.takes === undefined) return byName;
	if (!isRoom(going.to)) return undefined;
	const said = roomTreesSaid(going.takes);
	if (said === "made") return undefined;
	const leaving = from ?? thisMachine();
	const shared: string[] = [];
	for (const tree of heldOnce(held, leaving.home)) {
		if (!roomSharesPlace(withinHome(tree, leaving.home))) continue;
		if (!(await staysHere(exec, tree))) shared.push(tree);
	}
	const tree = named(shared, leaving);
	if (tree === undefined) return undefined;
	return `it holds ${tree}, which ${oneLine(going.to)} makes in the trees its sessions share only with a pi-carry that says so, and ${WORD_SAID[said]}`;
}

/**
 * How a refusal ends for each word that doesn't say such a tree is
 * made. A room that declared none and a word that can't be read are
 * mended in different places, the room's declaration and whatever
 * wrote the word, so each is said as itself, with the verb that
 * prints the line. A word that can't be read says both places the
 * fault may lie, since the harness can't tell them apart: the copy
 * its node made, or a pi-carry of another making than this reader.
 * One that says none is made says what else may have said so: a line
 * printed before the room's shared trees stood says none are made,
 * and is mended by printing it again.
 */
const WORD_SAID: Record<Exclude<RoomTreesSaid, "made">, string> = {
	unsaid:
		"the room declared nothing of its pi-carry: `pi-carry takes`, run there, prints what to declare",
	unread:
		"what came as the room's word is no line this harness reads, which lies with the node's copy of the word or with a pi-carry there of another making than this harness: `pi-carry takes`, run there, prints the line to hold it against",
	"not made":
		"the room's pi-carry says it makes none, as a line printed before the room's shared trees stood does: `pi-carry takes`, run there again, prints what holds now",
};

/**
 * `why`, a refusal as {@link roomRefuses} says it, said to the person
 * who asked for the carry: with what a room takes and what to do next,
 * since the reason alone names no way on. The reason itself stays as
 * it is, for whoever reads it from a record. A tree a carry's arrival
 * made here is released by nothing (arrival-holds.ts), so the way on
 * it names for one is what a carry leaves behind: a tree on no
 * branch, or gone from where it lay (stays-here.ts).
 */
export function toThePerson(why: string): string {
	return `${why}. A room takes only a tree the work tool cut, or one at ~/world/trees by its name or as its src. Move its work into one of those and release that tree; one a carry made here nothing releases, and a carry leaves it here, keeping no session back, once it is on no branch (\`git switch --detach\` in it) or its folder is moved away. Then Carry again`;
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
