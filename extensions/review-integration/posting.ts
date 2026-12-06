/**
 * Asking, of a change the tools are bound to, whether anything may be
 * posted on it in the person's name (lib/core/review/posting.ts). Only
 * this side knows the hosts: who wrote the change, who is signed in
 * there, what it touches, and the list the person keeps in the
 * package config.
 *
 * Asked twice. Where a change is first read and where a draft opens,
 * {@link notPosted} gives the one line that says nothing is posted
 * there, so no review is written toward a publish that will be
 * refused. And each tool that would post asks {@link postingFor} before
 * it reads, gates or sends anything, so the rule holds whatever the
 * model read. Nothing is kept between asks: whose change it is and
 * what the list says are read each time, at the cost of the host's
 * two answers, so a list changed or another account signed in holds
 * from the next call.
 */

import type { BoundTarget, Change } from "../../lib/core/review/index.ts";
import { type Posting, postingOn } from "../../lib/core/review/posting.ts";
import { changedPaths } from "./changed-paths.ts";
import { loadReviewConfig } from "./config.ts";

/** Who is signed in to the change's host, where the host says. */
async function signedInTo(bound: BoundTarget): Promise<string | undefined> {
	try {
		return (await bound.conversation?.viewer?.(bound.repo))?.id;
	} catch {
		// A host that won't say is one that can't: the rule then holds as
		// for a change whose author is nobody the person listed.
		return undefined;
	}
}

/**
 * Whether a session may post on what `bound` names. A target nothing
 * hosts has nowhere to post, so there is nothing to refuse. `read` is
 * the change as the caller already read it, which saves asking again.
 */
export async function postingFor(
	bound: BoundTarget,
	read?: Change,
): Promise<Posting> {
	if (bound.target.kind !== "change" || !bound.conversation) {
		return { may: true };
	}
	const [proposal, signedIn, loaded] = await Promise.all([
		read ?? bound.proposal(),
		signedInTo(bound),
		loadReviewConfig(),
	]);
	if (!proposal) {
		return {
			may: false,
			why: "This change couldn't be read, so who wrote it can't be told, and nothing is posted here.",
		};
	}
	return postingOn(
		{
			author: proposal.author.id,
			signedIn,
			repo: bound.repo.key,
			paths: () => changedPaths(bound),
		},
		loaded.config.posting ?? [],
	);
}

/**
 * The line a first read of a change, or a draft opening on it, says
 * where nothing may be posted there, and nothing where posting is
 * allowed. A read never fails for it: where it can't be judged at all
 * the read says what it always said, and the tools that post still ask.
 */
export async function notPosted(
	bound: BoundTarget | undefined,
	read?: Change,
): Promise<string | undefined> {
	if (!bound) return undefined;
	try {
		const posting = await postingFor(bound, read);
		return posting.may ? undefined : posting.why;
	} catch {
		// Unjudged, the read says what it always said.
		return undefined;
	}
}
