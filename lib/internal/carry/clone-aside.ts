/**
 * The folder an arriving tree is cloned into beside its place, before it
 * is renamed in: taken only where nothing stands at its name, so what is
 * taken out after is a folder the arrival made, and said, never thrown,
 * where the disk won't let it go. The same holds of a folder an arrival
 * made for a tree to lie in and then put nothing in.
 */

import { mkdirSync, rmdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { removeNamedIn, removeTree } from "../files/remove-tree.ts";
import { type HeldFolder, saidOfHeld } from "./held-folder.ts";
import { checkoutSaid } from "./last-copy.ts";
import { messageOf } from "./message.ts";

/** What a clone left beside a tree's place asks of whoever reads it. */
const BESIDE =
	"take it out by hand, since no arrival takes out a clone it didn't make";

/**
 * Makes the empty folder an arrival clones into, refusing a name that
 * something already stands at: why where it can't, or nothing.
 */
export function claimed(cloning: string): string | undefined {
	try {
		mkdirSync(dirname(cloning), { recursive: true });
		mkdirSync(cloning);
		return undefined;
	} catch (error) {
		return `Its clone couldn't be made at ${cloning}: ${messageOf(error)}`;
	}
}

/**
 * Takes out a clone this arrival made itself, answering where it is
 * left and why where the disk refuses, as a busy or unwritable folder
 * does, so a refused tree is said rather than thrown out of the arrival.
 * What is left asks `asking` of whoever reads it.
 */
export function letGoOf(
	clone: string,
	asking: string = BESIDE,
): string | undefined {
	try {
		removeTree(clone);
		return undefined;
	} catch (error) {
		return `its clone is left at ${clone}, since it couldn't be taken out: ${messageOf(error)}; ${asking}`;
	}
}

/**
 * Takes out a clone this arrival put in the folder held as `into`
 * under `name`, where it isn't to stay: it is removed where it lies,
 * by a removal started in that very folder and told its name alone
 * (remove-tree.ts). Removing it by its place's name would remove
 * whatever that name leads to by then, with the arrival's rights, and
 * a fenced command can put a link at any folder above it.
 *
 * It is not moved back to where arrivals make their clones first: a
 * fenced command may have put a folder of its own under the name by
 * then, or hold the tree open, and no fenced command reaches that
 * folder, where other arrivals' clones are read by git outside every
 * fence. What goes is what the name holds in the held folder by then,
 * which a command under the fence could remove itself; where that is
 * no longer the clone, the clone lies on under the name it was given.
 * Answers where it is left and why where it can't be removed.
 */
export function takenOutOf(into: HeldFolder, name: string): string | undefined {
	try {
		removeNamedIn(into.at, name);
		return undefined;
	} catch (error) {
		const lies = into.lies();
		const where =
			lies === undefined
				? `as ${checkoutSaid(name)} in the folder it was put in, which lies nowhere that can be named by now`
				: `at ${checkoutSaid(join(lies, name))}`;
		const why = saidOfHeld(into, lies ?? "the folder it was put in", error);
		return `its clone is left ${where}, since it couldn't be taken out: ${why}; ${BESIDE}`;
	}
}

/**
 * Takes out the folder an arrival made for a tree it then couldn't put
 * there, where nothing else came to lie in it; says where it is left
 * where the disk won't let it go.
 */
export function emptied(folder: string): string | undefined {
	try {
		rmdirSync(folder);
		return undefined;
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		// A tree, or another's work, came to lie in it: theirs now.
		if (code === "ENOTEMPTY" || code === "ENOENT") return undefined;
		return `the folder it made at ${folder} is left empty, since it couldn't be taken out: ${messageOf(error)}`;
	}
}

/** `why`, then what was `left` behind, where anything was. */
export function andLeft(why: string, ...left: (string | undefined)[]): string {
	const said = left.filter((one) => one !== undefined);
	if (said.length === 0) return why;
	const stopped = /[.!?]$/.test(why) ? why : `${why}.`;
	return `${stopped} And ${said.join(", and ")}.`;
}
