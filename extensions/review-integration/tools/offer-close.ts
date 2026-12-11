/**
 * `review_offer close` and `reopen`: what becomes of a closed change's
 * branch, and putting it back as the change is opened again.
 *
 * Apart from `offer.ts` because a close ends a branch's work as a
 * merge does, and shares with the merge what is asked of the forge
 * before a branch goes (`endedChange` in offer-merge.ts).
 */

import type { BoundTarget, Change } from "../../../lib/core/review/index.ts";
import {
	type ClosedChange,
	endClosedBranch,
	restoreClosedBranch,
} from "../../../lib/core/work/closed-ending.ts";
import type { BranchEnding } from "../../../lib/core/work/merged-ending.ts";
import { branchEndExec } from "../commands.ts";
import { endedChange } from "./offer-merge.ts";
import type { hostedChange } from "./shared.ts";

type Hosted = NonNullable<ReturnType<typeof hostedChange>>;

/** The change read back, or nothing where it can't be read now. */
async function readAgain(bound: BoundTarget): Promise<Change | null> {
	try {
		return await bound.proposal();
	} catch {
		// Unread, so nothing of its branch is known: it is left as it is.
		return null;
	}
}

/** The change as the closing and the reopening know it. */
function closedChange(
	bound: BoundTarget,
	change: Hosted,
	read: Change,
): ClosedChange {
	return {
		...endedChange(bound, change, read),
		keptUnder: bound.provider.authoring?.keptHead?.(change),
	};
}

/**
 * End the branch the closed change proposed, on origin
 * (lib/core/work/closed-ending.ts), or nothing where its provider
 * doesn't say a branch is this tool's to end, or the change reads as
 * anything but closed: one that merged is the merge's to end.
 */
export async function endClosedBranchOf(
	bound: BoundTarget,
	change: Hosted,
	checkout: string,
): Promise<BranchEnding | undefined> {
	if (bound.capabilities.authoring?.endsMergedBranch !== true) return undefined;
	const read = await readAgain(bound);
	if (!read?.head) {
		return {
			remote: false,
			local: false,
			said: "Its branch stays, since the change couldn't be read again to name it.",
		};
	}
	if (read.state !== "closed") return undefined;
	return await endClosedBranch(
		branchEndExec,
		checkout,
		closedChange(bound, change, read),
	);
}

/**
 * Put the branch of the change about to be opened again back on
 * origin where it went, saying the one line of it, or nothing where
 * the branch is there, the change can't be read, or its provider says
 * a branch is not this tool's to end, and so none went by it.
 */
export async function restoreBranchOf(
	bound: BoundTarget,
	change: Hosted,
	checkout: string,
): Promise<string | undefined> {
	if (bound.capabilities.authoring?.endsMergedBranch !== true) return undefined;
	const read = await readAgain(bound);
	if (!read?.head) return undefined;
	return await restoreClosedBranch(
		branchEndExec,
		checkout,
		closedChange(bound, change, read),
	);
}
