/**
 * Putting an ended tree's work aside whole, so the tree may go.
 *
 * Not written yet: the tests beside this say what it is to do.
 */

import type { Exec } from "../exec/index.ts";

/** The copy of a tree's index as it was, kept beside it while it is staged. */
export const INDEX_BEFORE = "index.before-aside";

/** What to put aside, and where from. */
export interface AsideAsk {
	tree: string;
	gitDir: string;
	main: string;
	path: string;
	why: string;
	stillSince: number;
	now: number;
	mostBytes?: number;
}

/** A tree's work, put aside. */
export interface PutAside {
	ref: string;
	commit: string;
	head: string;
	branch?: string;
	work: string;
	files: number;
	restore: string[][];
}

/** Why a tree's work was not put aside. */
export interface NotAside {
	kept: string;
	settles?: true;
}

/** Put the work of the tree `ask` names aside, or say why not. */
export async function putAside(
	_exec: Exec,
	_ask: AsideAsk,
): Promise<PutAside | NotAside> {
	return { kept: "nothing puts a tree's work aside yet" };
}
