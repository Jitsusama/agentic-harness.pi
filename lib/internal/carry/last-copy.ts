/**
 * The snapshots a carry must not place for, since placing would take
 * the last copy of their work on this machine out.
 *
 * A carry takes its owner's earlier done file out with the bundle or
 * patch it names, and writes its own. Where that earlier file names
 * work of a snapshot the work tool still pins, and the checkout the
 * snapshot was cut from has gone since, git reads no tree there: this
 * carry can't take the work again, so the earlier bundle or patch may
 * be all that is left of it here. Such a tree is refused rather than
 * left (carry-away.ts's carryTreeAway), and no carry of that owner's
 * places anything while it stands so, whichever carry tried the tree
 * or none ({@link lastCopiesOf}).
 *
 * What that gives the person: work a session did in a snapshot is not
 * deleted from this machine by the carry after the one that took it,
 * whether or not that one arrived anywhere. What it costs: the carry
 * is kept here until someone acts, so each why names what ends it
 * ({@link WAY_ON}).
 */

import { codesShown, cutMiddle, plainQuotes } from "../../mesh/one-line.ts";
import type { TreeCarried } from "./carry-away.ts";
import { doneFileOf, readHandover, underHome } from "./handover.ts";
import { goneCheckoutOf } from "./stays-here.ts";

/**
 * The snapshots the work tool pinned, as one owner's carry weighs
 * leaving each here, and what that owner's earlier carry holds.
 */
export interface Pins {
	/** Whether the work tool pinned the tree at `path` as a snapshot. */
	readonly pinned: (path: string) => boolean;
	/** The owner's earlier done file, which says where its work lies. */
	readonly done: string;
	/**
	 * The trees that done file names a bundle or a patch of. Read once,
	 * where first asked: only a carry with a snapshot among its pins
	 * asks, and one whose done file can't be read is told of none.
	 */
	readonly worked: () => readonly string[];
}

/**
 * `pinned` as a carry of `owner`'s into `into` weighs them. A carry
 * takes its owner's earlier done file out with what it names, and no
 * other's: so only that file's bundle or patch of a snapshot can go
 * with this carry, and where the snapshot's checkout has gone since,
 * that may be the last copy of its work on this machine.
 */
export function pinsOf(
	pinned: readonly string[],
	into: string,
	home: string,
	owner: string,
): Pins {
	const all = new Set(pinned);
	const done = doneFileOf(into, owner);
	let worked: readonly string[] | undefined;
	return {
		pinned: (path) => all.has(path),
		done,
		worked: () => {
			if (all.size === 0) return [];
			worked ??= (readHandover(done)?.trees ?? []).flatMap((tree) =>
				tree.bundle === undefined && tree.patch === undefined
					? []
					: [underHome(tree.path, home)],
			);
			return worked;
		},
	};
}

/** The most of a gone checkout's path said: it is read from the tree. */
const MOST_CHECKOUT_SAID = 240;

/**
 * A gone checkout's path as it is said: on one line, bounded, and in
 * quotes it can't close, so whatever wrote the tree's `.git` words
 * nothing of the sentence around it, which tells its reader what to
 * remove.
 */
export const checkoutSaid = (gone: string) =>
	`"${plainQuotes(codesShown(cutMiddle(gone, MOST_CHECKOUT_SAID)))}"`;

/**
 * What ends a carry being kept here for a snapshot's last copy, said
 * after the done file that names its work. The work tool's release
 * runs git in the tree, which reads none there, so it never lets such
 * a snapshot go, and the why first sent whoever followed it back to
 * the same refusal. Two things end it. A checkout that only moved, or
 * whose volume isn't mounted, reads as gone: put back, git reads the
 * snapshot again and nothing is lost, so that comes first. Else its
 * folder is removed: the snapshot is weighed no more, and the next
 * carry takes the earlier work out as it does any tree's its owner no
 * longer holds. Whether the earlier carry arrived is nothing a carry
 * can tell, and an ordered carry hands its refusal to the session's
 * model as a turn, so the removal is said as a person's to do.
 */
const WAY_ON =
	"If that checkout only moved or isn't mounted, put it back where it was, which loses nothing, and carry again. Otherwise it is for a person, not the session, to remove the snapshot's folder by hand, once that carry has arrived or its work is fetched from what it left beside that file: the work tool can't release a snapshot whose checkout is gone, and removing it drops anything changed in it since that carry. Then carry again.";

/**
 * Why a snapshot git read no tree in is refused rather than left here:
 * its checkout, `gone`, is gone, and the done file of `pins` names
 * work of it.
 */
export function refusedAsLastCopy(pins: Pins, gone: string): string {
	return `git couldn't read it as a tree: the checkout it was cut from, ${checkoutSaid(gone)}, is gone. It is refused rather than left here, since ${codesShown(pins.done)} names work of it from an earlier carry, which may be the last copy on this machine. ${WAY_ON}`;
}

/**
 * The snapshots a carry must not place for: each its owner's earlier
 * done file names work of, pinned still, whose checkout is gone.
 * Placing takes that done file out with the bundle or patch it names,
 * whichever carry tried the tree, or none: the quest's follows a
 * session's that left the tree here, and a session that let it go
 * names it no more. Asked before staging with the trees `yetToTry`,
 * which are passed over, and after it with the `trees` staged, none
 * left to try. Answers each as it was refused, or refused here with
 * why, and all of them, so the way on is followed once. One git
 * carried, or left for being on no branch, is none: git read a tree
 * there, whatever its `.git` is read to name here.
 */
export function lastCopiesOf(
	pins: Pins,
	trees: readonly TreeCarried[],
	yetToTry: readonly string[] = [],
): TreeCarried[] {
	return pins.worked().flatMap((path): TreeCarried[] => {
		if (!pins.pinned(path) || yetToTry.includes(path)) return [];
		const tried = trees.find((one) => one.path === path);
		if (tried !== undefined && tried.kind !== "refused") return [];
		const gone = goneCheckoutOf(path);
		if (gone === undefined) return [];
		if (tried !== undefined) return [tried];
		return [
			{
				kind: "refused",
				path,
				why: `${codesShown(pins.done)} names work of ${codesShown(path)} from an earlier carry, a snapshot whose checkout, ${checkoutSaid(gone)}, is gone since, so this carry would take what may be the last copy of that work on this machine out with it. ${WAY_ON}`,
			},
		];
	});
}
