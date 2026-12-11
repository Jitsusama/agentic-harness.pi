/**
 * Ending the branch a merge just landed, in the merge's own act.
 *
 * A merged change's branch stood on its remote and in the checkout
 * until a sweep came for it, and no sweep reads a remote: on 11
 * December one repository held 218 branches there, 198 of them cut by
 * agents, nearly all merged long before. The tool that ends a branch's
 * work takes the branch away as it does; a sweep is the backstop.
 */

import type { Exec } from "../exec/index.ts";

/** A change that has just merged, as the act that merged it knows it. */
export interface MergedChange {
	/** The branch the change proposed, as its host names it. */
	readonly branch: string;
	/** The commit its head was at as it merged, whole, where that was read. */
	readonly head: string | undefined;
	/** The branch it merged into. */
	readonly base: string;
	/** Its repository as its host names it: an owner, a slash, a name. */
	readonly repo: string;
	/** Whether this machine's record says a tool here put the change up. */
	readonly proposedHere: boolean;
	/**
	 * How many open changes are based on the branch or propose it too,
	 * or nothing where that couldn't be read.
	 */
	readonly holding: () => Promise<number | undefined>;
}

/** What became of a merged change's branch, with the one line said of it. */
export interface BranchEnding {
	/** Whether it went from the remote in this act. */
	readonly remote: boolean;
	/** Whether the checkout's own went in this act. */
	readonly local: boolean;
	/** The one line said of it. */
	readonly said: string;
}

/** End the branch `change` proposed, in `checkout`, saying what became of it. */
export async function endMergedBranch(
	_exec: Exec,
	_checkout: string | undefined,
	_change: MergedChange,
): Promise<BranchEnding> {
	return { remote: false, local: false, said: "" };
}
