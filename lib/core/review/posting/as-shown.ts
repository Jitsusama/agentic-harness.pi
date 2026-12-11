/**
 * A draft as the person was shown it: what their word to post is
 * held to.
 *
 * The word is held to the draft's own words: its remarks, its verdict
 * and its summary. Until 11 December it was held to the change's head
 * commit too, so a push by the change's author, or a head the showing
 * could not read and the publish could, made the draft "changed"
 * with not a word of it different: Joel typed "post both" three times
 * for two approvals. The head is kept beside the mark instead, and a
 * review that goes on a later head than it was shown against says so.
 */

import { createHash } from "node:crypto";
import type { Verdict } from "../index.ts";

/** A draft as it stands: which, and a mark of all a publish would send. */
export interface DraftAsShown {
	readonly id: string;
	/** Changes with any item, the verdict or its summary. */
	readonly mark: string;
	readonly verdict?: Verdict;
	/** The head commit of its change as read, where its host said one. */
	readonly head?: string;
}

/** What of a draft its mark covers. */
export interface Marked {
	id: string;
	items: readonly unknown[];
	verdict?: Verdict;
	summary?: string;
}

/**
 * The draft `state` describes, as it stands now on a change whose
 * head commit is `head`, where its host says one.
 */
export function asItStands(state: Marked, head?: string): DraftAsShown {
	const mark = createHash("sha256")
		.update(
			JSON.stringify([state.items, state.verdict ?? null, state.summary ?? ""]),
		)
		.digest("hex");
	return {
		id: state.id,
		mark,
		...(state.verdict === undefined ? {} : { verdict: state.verdict }),
		...(head === undefined ? {} : { head }),
	};
}

/**
 * Whether a draft shown against the head `shown` now stands on
 * another: both read, and not the same. A head either reading could
 * not tell says nothing.
 */
export function headMoved(shown?: string, now?: string): boolean {
	return shown !== undefined && now !== undefined && shown !== now;
}

/** What is said where a review goes on a later head than it was shown against. */
export const MOVED = {
	/** To the person, after what is being posted. */
	told: ". Commits were pushed to it since it was shown.",
	/** To the session, after what was posted. */
	said: " Commits were pushed to the change after the draft was shown, and the review went on the newer head.",
};
