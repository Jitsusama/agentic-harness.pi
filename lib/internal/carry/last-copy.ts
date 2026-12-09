/**
 * The snapshots a carry must not place for, since placing would take
 * the last copy of their work on this machine out.
 *
 * A carry takes its owner's earlier done file out with the bundle or
 * patch it names, and writes its own. Where that earlier file names
 * work of a snapshot the work tool still pins, and git reads no tree
 * there, as where the checkout the snapshot was cut from has gone
 * since, this carry can't take the work again, so the earlier bundle
 * or patch may be all that is left of it here. Such a tree is refused
 * rather than left (carry-away.ts's carryTreeAway), and no carry of
 * that owner's places anything while it stands so, whichever carry
 * tried the tree or none ({@link lastCopiesOf}).
 *
 * Git is what says so, asked of each such snapshot, tried or not: the
 * tree's `.git` is written by whatever ran in it and read here less
 * exactly than git reads it, and a disk that can't say whether the
 * checkout stands says nothing of the work. Only a tree read in the
 * snapshot itself ends the hold: git walks up, so a tree above would
 * answer for a snapshot that lost its own, and a git that was stopped
 * read nothing. What is read here only words the why: the checkout is
 * gone ({@link WAY_ON}), it isn't known to be ({@link UNREAD_WAY_ON}),
 * or git never ran to its end, which a carry tried again answers.
 *
 * What that gives the person: work a session did in a snapshot is not
 * deleted from this machine by the carry after the one that took it,
 * whether or not that one arrived anywhere. What it costs: the carry
 * is kept here until someone acts, so each why names what ends it
 * ({@link WAY_ON}).
 */

import { realpathSync } from "node:fs";
import type { Exec } from "../../core/exec/index.ts";
import { codesShown, cutMiddle, plainQuotes } from "../../mesh/one-line.ts";
import type { TreeCarried } from "./carry-away.ts";
import {
	doneFileOf,
	type Handover,
	readHandover,
	underHome,
} from "./handover.ts";
import { heldOnce } from "./held-once.ts";
import { goneCheckoutOf, standing } from "./stays-here.ts";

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

/** How a carry's pins read its owner's earlier done file. */
export interface PinsReading {
	/** Reads the done file; a test says otherwise. */
	readonly read?: (done: string) => Handover | undefined;
}

/**
 * `pinned` as a carry of `owner`'s into `into` weighs them. A carry
 * takes its owner's earlier done file out with what it names, and no
 * other's: so only that file's bundle or patch of a snapshot can go
 * with this carry, and where the snapshot's checkout has gone since,
 * that may be the last copy of its work on this machine. Each is
 * spelled as the carry spells the trees it takes too (held-once.ts),
 * so a snapshot the records name where it lies on a room's disk is
 * the tree the carry asks of; every spelling the records gave stays
 * beside that one, since a carry may be handed any of them. Each is
 * spelled alone: a carry handed one spelling asks by what that one
 * folds to, which the fold of them all may let go.
 */
export function pinsOf(
	pinned: readonly string[],
	into: string,
	home: string,
	owner: string,
	{ read = readHandover }: PinsReading = {},
): Pins {
	const all = new Set([
		...pinned,
		...pinned.flatMap((one) => heldOnce([one], home)),
	]);
	const done = doneFileOf(into, owner);
	let worked: readonly string[] | undefined;
	return {
		pinned: (path) => all.has(path),
		done,
		worked: () => {
			if (all.size === 0) return [];
			// Read once: a fenced command can write the done file, as large
			// as one may be, and it is asked after for each pinned tree git
			// gives up on. Each tree once too: git is asked, and a refusal
			// said, for every tree it names. Spelled as the pins are, since
			// a done file from before a carry spelled a room's tree under
			// home names it where it lies on the room's disk.
			worked ??= heldOnce(
				(read(done)?.trees ?? []).flatMap((tree) =>
					tree.bundle === undefined && tree.patch === undefined
						? []
						: [underHome(tree.path, home)],
				),
				home,
			);
			return worked;
		},
	};
}

/** The most said of a path read from the tree, or from git asked of it. */
const MOST_CHECKOUT_SAID = 240;

/**
 * A path the tree's own files choose, as it is said: a gone checkout's,
 * or the tree git reads above it. On one line, bounded, and in quotes
 * it can't close, so whatever wrote the tree's `.git` words nothing of
 * the sentence around it, which tells its reader what to mend or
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
 * What ends a carry being kept here for a snapshot git reads no tree
 * in while its checkout isn't known to be gone: a folder stands where
 * the checkout was that isn't it, or the disk can't say. Whatever
 * keeps git from reading it is mended, which loses nothing; else the
 * folder is removed, as for one whose checkout is gone.
 */
const UNREAD_WAY_ON =
	"Mend what keeps git from reading it, which loses nothing, and carry again. Otherwise it is for a person, not the session, to remove the snapshot's folder by hand, once that carry has arrived or its work is fetched from what it left beside that file: removing it drops anything changed in it since that carry. Then carry again.";

/**
 * How git ends when it ran and gave up of itself, as on a folder it
 * reads no tree in: and on any other fatal error, so it says only that
 * git ran, never why it gave up.
 */
export const GIT_GAVE_UP = 128;

/** What a snapshot is kept for, where the done file of `pins` names work of it. */
const lastCopyOf = (pins: Pins) =>
	`since ${codesShown(pins.done)} names work of it from an earlier carry, which may be the last copy on this machine.`;

/**
 * Why a snapshot git read no tree in is refused where its checkout
 * isn't known to be gone and the done file of `pins` names work of it:
 * git gave up there, or read only the tree `above` it.
 */
export function refusedAsUnread(pins: Pins, above?: string): string {
	const read =
		above === undefined
			? "git couldn't read it as a tree, and the checkout it was cut from isn't known to be gone."
			: `It lies inside another tree, ${checkoutSaid(above)}, not a tree of its own: git reads none in it.`;
	return `${read} No carry places while it stands so, ${lastCopyOf(pins)} ${UNREAD_WAY_ON}`;
}

/**
 * Why a snapshot is refused where git ended `code` before it said
 * whether it reads a tree there, as one stopped or never started
 * does, and the done file of `pins` names work of it. Nothing is known
 * to be wrong with the snapshot, so the way on is the carry again and
 * never its folder.
 */
export function refusedAsUnfinished(pins: Pins, code: number): string {
	return `git didn't run to its end there (it ended ${code}), so whether it reads a tree in it isn't known. No carry places meanwhile, ${lastCopyOf(pins)} Carry again.`;
}

/**
 * Why a carry that never tried the snapshot at `path` is kept from
 * placing: git ended `ended` before it answered, or else it reads no
 * tree there.
 */
function keptFor(pins: Pins, path: string, ended?: number): string {
	const names = `${codesShown(pins.done)} names work of ${codesShown(path)} from an earlier carry`;
	const costs =
		"so this carry would take what may be the last copy of that work on this machine out with it.";
	if (ended !== undefined) {
		return `${names}, a snapshot git didn't run to its end in now (it ended ${ended}), ${costs} Carry again.`;
	}
	const gone = goneCheckoutOf(path);
	return gone === undefined
		? `${names}, a snapshot git reads no tree in now, though the checkout it was cut from isn't known to be gone, ${costs} ${UNREAD_WAY_ON}`
		: `${names}, a snapshot whose checkout, ${checkoutSaid(gone)}, is gone since, ${costs} ${WAY_ON}`;
}

/** Whether `top`, the tree git read from `path`, is the folder at `path` itself. */
export function isOwnTree(top: string, path: string): boolean {
	try {
		return realpathSync(top) === realpathSync(path);
	} catch {
		// One of them can't be resolved, so git read no tree known to be it.
		return false;
	}
}

/**
 * The snapshots a carry must not place for: each its owner's earlier
 * done file names work of, pinned still, that git reads no tree in.
 * Placing takes that done file out with the bundle or patch it names,
 * whichever carry tried the tree, or none: the quest's follows a
 * session's that left the tree here, and a session that let it go
 * names it no more. Asked before staging with the trees `yetToTry`,
 * which are passed over, and after it with the `trees` staged, none
 * left to try. Answers each as it was refused, or refused here with
 * why, and all of them, so the way on is followed once. One git
 * carried, or left for being on no branch, is none, and nor is one
 * whose own folder is gone: git read a tree there, or there is no
 * snapshot left to weigh.
 */
export async function lastCopiesOf(
	exec: Exec,
	pins: Pins,
	trees: readonly TreeCarried[],
	yetToTry: readonly string[] = [],
): Promise<TreeCarried[]> {
	const held: TreeCarried[] = [];
	for (const path of pins.worked()) {
		if (!pins.pinned(path) || yetToTry.includes(path)) continue;
		const tried = trees.find((one) => one.path === path);
		if (tried !== undefined && tried.kind !== "refused") continue;
		if (standing(path).kind === "gone") continue;
		// As a tree is first asked for as it is carried (carryTreeAway).
		const asked = await exec("git", [
			"-C",
			path,
			"rev-parse",
			"--show-toplevel",
		]);
		// git -C walks up: a tree above is none read in the snapshot.
		if (asked.code === 0 && isOwnTree(asked.stdout.trim(), path)) continue;
		const ended =
			asked.code === 0 || asked.code === GIT_GAVE_UP ? undefined : asked.code;
		held.push(
			tried ?? { kind: "refused", path, why: keptFor(pins, path, ended) },
		);
	}
	return held;
}
