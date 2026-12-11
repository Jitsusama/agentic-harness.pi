/**
 * Ending the branch of a change closed unmerged, in the close's own
 * act, and putting it back as the change is opened again.
 */

import type { Exec } from "../exec/index.ts";
import type { BranchEnding, MergedChange } from "./merged-ending.ts";

/** A change that was just closed unmerged, as the act that closed it knows it. */
export interface ClosedChange extends MergedChange {
	/**
	 * The ref on origin its host keeps the change's head under whatever
	 * becomes of its branch, or nothing where its host keeps none.
	 */
	readonly keptUnder: string | undefined;
}

/** End the branch `change` proposed. Not built yet: every branch stays. */
export async function endClosedBranch(
	_exec: Exec,
	_checkout: string | undefined,
	change: ClosedChange,
): Promise<BranchEnding> {
	return {
		remote: false,
		local: false,
		said: `Its branch ${change.branch} stays, since ending a closed change's branch is not built.`,
	};
}

/** Put the branch `change` proposed back on origin. Not built yet. */
export async function restoreClosedBranch(
	_exec: Exec,
	_checkout: string | undefined,
	_change: ClosedChange,
): Promise<string | undefined> {
	return undefined;
}
