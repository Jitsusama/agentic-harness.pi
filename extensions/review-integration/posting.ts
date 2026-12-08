/**
 * Asking, of a change the tools are bound to, whether anything may be
 * posted on it in the person's name (lib/core/review/posting.ts). Only
 * this side knows the hosts: who wrote the change, who is signed in
 * there, what it touches, and the list the person keeps in the
 * package config.
 *
 * Asked twice. Where a change is first read, and where a draft opens
 * or takes its first words,
 * {@link notPosted} gives the one line that says nothing is posted
 * there, so no review is written toward a publish that will be
 * refused. And each tool that would post asks {@link postingFor} before
 * it reads, gates or sends anything, so the rule holds whatever the
 * model read, and a refusal names the entries of the list that
 * didn't read, so one dropped is heard of where it bites. Nothing is
 * kept between asks: whose change it is and
 * what the list says are read each time, at the cost of the host's
 * two answers, so a list changed or another account signed in holds
 * from the next call.
 *
 * Where the list refuses, a review the person asked for themselves
 * still goes, on that ask (asked.ts), and a draft they were shown on
 * their own typed word (typed.ts): asked last, so their own change and
 * a listed author's use neither up.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type {
	BoundTarget,
	Change,
	ChangeRef,
} from "../../lib/core/review/index.ts";
import {
	actingOn,
	type Posting,
	postingOn,
} from "../../lib/core/review/posting.ts";
import { reportGuard } from "../../lib/guardian/report.ts";
import { isRecord } from "../../lib/internal/record.ts";
import { askedGrant, isAsked } from "./asked.ts";
import { touchedPaths } from "./changed-paths.ts";
import { loadReviewConfig } from "./config.ts";
import { type Answer, messageOf, refuse } from "./tools/shared.ts";
import {
	asItStands,
	type Marked,
	type TypedGrant,
	typedGrant,
} from "./typed.ts";

/** Whether a session may post on a change here, and what let it. */
export type PostingHere =
	| {
			readonly may: true;
			/** The person's ask or typed word, where only that lets the post go. */
			readonly granted?: TypedGrant;
	  }
	| {
			readonly may: false;
			readonly why: string;
			/** The person asked for a review of it, which a draft's publish goes on. */
			readonly asked?: true;
	  };

/**
 * Refuse a post, counted under `guard`, the guard of the tool that
 * would have posted, whatever that guard's mode: no mode lets it by.
 */
export function postRefused(guard: string, label: string, why: string): Answer {
	reportGuard({
		guard,
		kind: "refused",
		title: `Post on ${label} in the person's name`,
		body: why,
	});
	return refuse(why);
}

/** `answer`, with what a typed word says back after it, where it does. */
export function withWord(answer: Answer, word: string | undefined): Answer {
	if (word === undefined) return answer;
	return {
		...answer,
		content: [...answer.content, { type: "text", text: word }],
	};
}

/** What a call asks {@link postingFor} for. */
export interface Asking {
	/** The change as the caller already read it, which saves asking again. */
	read?: Change;
	/** The draft it would publish, where it publishes one. */
	draft?: Marked;
}

/** What a refusal says of the way a review still goes, by what it lacks. */
const STILL = {
	draft:
		"Or put it in a draft and show the person that with review_draft render: once they then say, typed in this session's window, to post it, it goes as shown.",
	showing:
		"Or show the person this draft with review_draft render: once they then say, typed in this session's window, to post it, it goes as shown.",
	"showing again":
		"The draft, or the change it is on, has changed since the person was shown it: show it again with review_draft render, and it goes once they then say to post it.",
	asked:
		"The person asked for a review of this change, and that posts on their ask: put what there is to say in a draft with review_draft and publish that.",
	word: "The draft was shown, and the person has typed nothing since that says to post it: it goes, as shown, once they do, in this session's window.",
};

/** The most of a host's own failure a refusal passes on. */
const UNSAID_MOST = 200;

/** Who is signed in to the change's host, or why the host didn't say. */
export async function signedInTo(
	bound: BoundTarget,
): Promise<{ id?: string; unsaid?: string }> {
	// A proposal is bound to no change yet, so it has no conversation of
	// its own to ask; its host still says who is signed in. Until 8
	// December only the change's was asked, and a proposal in the
	// person's own repository read as another's.
	const viewer =
		bound.conversation?.viewer ?? bound.provider.conversation?.viewer;
	if (viewer === undefined) {
		// Said apart from a host that failed, since asking again won't
		// mend a provider that has no way to answer.
		return {
			unsaid: `the ${bound.provider.id} provider has no way to say who is signed in`,
		};
	}
	try {
		const id = (await viewer(bound.repo))?.id;
		return id === undefined ? {} : { id };
	} catch (error) {
		// A host that won't say is one that can't: the rule then holds as
		// for a change whose author is nobody the person listed, and its
		// reason is passed on, so a passing fault isn't read as the rule.
		const why = messageOf(error).replace(/\s+/g, " ").trim();
		return why === "" ? {} : { unsaid: why.slice(0, UNSAID_MOST) };
	}
}

/**
 * Whether `session` may post on what `bound` names. A target nothing
 * hosts has nowhere to post, so there is nothing to refuse. A change
 * that can't be read is posted on by nobody, whatever was typed.
 */
export async function postingFor(
	bound: BoundTarget,
	session: ExtensionContext,
	asking: Asking = {},
): Promise<PostingHere> {
	if (bound.target.kind !== "change" || !bound.conversation) {
		return { may: true };
	}
	const proposal = asking.read ?? (await bound.proposal());
	if (!proposal) {
		return {
			may: false,
			why: "This change couldn't be read, so who wrote it can't be told, and nothing is posted here.",
		};
	}
	const listed = await byTheList(bound, proposal);
	if (listed.may) return listed;
	// What goes on the person's word is a draft the tool showed them.
	const change = bound.target.change;
	if (asking.draft === undefined) {
		return isAsked(session, change, proposal.url)
			? { may: false, why: `${listed.why} ${STILL.asked}`, asked: true }
			: { may: false, why: `${listed.why} ${STILL.draft}` };
	}
	// The person's own ask for a review of this change is their word.
	const ask = askedGrant(session, {
		change,
		...(proposal.url === undefined ? {} : { url: proposal.url }),
		...(proposal.headCommit === undefined ? {} : { head: proposal.headCommit }),
		...(asking.draft.verdict === undefined
			? {}
			: { verdict: asking.draft.verdict }),
		remarks: asking.draft.items.filter(
			(item) => isRecord(item) && item.kind === "finding",
		).length,
	});
	if (ask !== undefined && "done" in ask) return { may: true, granted: ask };
	// As it stands on the head just read, which is the head it goes on.
	const draft = asItStands(asking.draft, proposal.headCommit);
	const typed = typedGrant(session, change, draft);
	if ("done" in typed) return { may: true, granted: typed };
	return {
		may: false,
		why: `${listed.why} ${ask?.unread ?? STILL[typed.lacks]}`,
	};
}

/** {@link postingFor}'s answer by whose change it is and the list alone. */
async function byTheList(
	bound: BoundTarget,
	proposal: Change,
): Promise<Posting> {
	const [who, loaded] = await Promise.all([
		signedInTo(bound),
		loadReviewConfig(),
	]);
	const posting = await postingOn(
		{
			author: proposal.author.id,
			signedIn: who.id,
			...(who.unsaid === undefined ? {} : { unsaid: who.unsaid }),
			repo: bound.repo.key,
			paths: () => touchedPaths(bound),
		},
		loaded.config.posting ?? [],
	);
	const unread = loaded.problems.filter((problem) =>
		problem.startsWith("review.posting"),
	);
	if (posting.may || unread.length === 0) return posting;
	return {
		may: false,
		why: `${posting.why} The list didn't read whole: ${unread.join(" ")}`,
	};
}

/**
 * Whether a session may act on the hosted change `bound` names beyond
 * its conversation, as `review_offer` does: only where it is the
 * signed-in person's own, the list not asked.
 */
export async function actingFor(bound: BoundTarget): Promise<Posting> {
	const [proposal, who] = await Promise.all([
		bound.proposal(),
		signedInTo(bound),
	]);
	return actingAs(proposal, who);
}

/** {@link actingFor}'s answer for a change as read and who is signed in. */
function actingAs(
	proposal: Change | null | undefined,
	who: { id?: string; unsaid?: string },
): Posting {
	if (!proposal) {
		return {
			may: false,
			why: "This change couldn't be read, so who wrote it can't be told, and nothing is done to it here.",
		};
	}
	return actingOn({
		author: proposal.author.id,
		signedIn: who.id,
		...(who.unsaid === undefined ? {} : { unsaid: who.unsaid }),
	});
}

/**
 * Whether a session may act on each of these changes of `bound`'s
 * host, as retargeting a stack moves several at once. Each is read
 * from the host itself, since a stack's listing may name no author,
 * and the first that is not the person's own refuses them all, named
 * by its label.
 */
export async function actingForEach(
	bound: BoundTarget,
	refs: readonly ChangeRef[],
): Promise<Posting> {
	const who = await signedInTo(bound);
	for (const ref of refs) {
		// One that can't be read names no author, and is refused as such.
		const proposal = await bound.provider.changes
			?.fetch(ref)
			.catch(() => undefined);
		const acting = actingAs(proposal, who);
		if (!acting.may) return { may: false, why: `${ref.label}: ${acting.why}` };
	}
	return { may: true };
}

/**
 * The line a first read of a change, or a draft opening on it, says
 * where nothing may be posted there, and nothing where posting is
 * allowed. A read never fails for it: where it can't be judged at all
 * the read says what it always said, and the tools that post still ask.
 */
export async function notPosted(
	bound: BoundTarget | undefined,
	session: ExtensionContext,
	read?: Change,
): Promise<string | undefined> {
	if (!bound) return undefined;
	try {
		const posting = await postingFor(bound, session, read ? { read } : {});
		// A review the person asked for is written toward a publish that
		// goes, so a read of its change says no refusal.
		return posting.may || posting.asked ? undefined : posting.why;
	} catch {
		// Unjudged, the read says what it always said.
		return undefined;
	}
}
