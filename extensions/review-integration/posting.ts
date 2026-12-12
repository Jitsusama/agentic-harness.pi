/**
 * Asking, of a change the tools are bound to, whether anything may be
 * posted on it in the person's name (lib/core/review/posting/posting.ts). Only
 * this side knows the hosts: who wrote the change, who is signed in
 * there, what it touches, and the list the person keeps in the
 * package config.
 *
 * Asked twice. Where a change is first read, and where a draft opens
 * or takes its first words,
 * {@link saidOnRead} gives the one line that says nothing is posted
 * there, so no review is written toward a publish that will be
 * refused; or, where an ask of the person's may reach the change,
 * the line that says first how its review posts. And each tool that would post asks {@link postingFor} before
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
 * a listed author's use neither up. So does a comment or a reply
 * outside a draft, and any act beyond the conversation, that a line
 * they typed asks for ({@link typedAsk}); the tool that goes on such a
 * line tells them so.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type {
	BoundTarget,
	Change,
	ChangeRef,
} from "../../lib/core/review/index.ts";
import {
	asItStands,
	type Marked,
} from "../../lib/core/review/posting/as-shown.ts";
import type { Act } from "../../lib/core/review/posting/asked-acts.ts";
import {
	takesItsOwnYes,
	yesKey,
} from "../../lib/core/review/posting/plain-yes.ts";
import {
	actingOn,
	type Posting,
	postingOn,
} from "../../lib/core/review/posting/posting.ts";
import { reportGuard } from "../../lib/guardian/report.ts";
import { leftOnItsRow, noteWanted } from "../../lib/guardian/wanted.ts";
import { isRecord } from "../../lib/internal/record.ts";
import { noPersonHere } from "../../lib/internal/session/no-person.ts";
import {
	seatsAskSettled,
	startUnasked,
	type Unasked,
} from "../../lib/internal/session/started-ask.ts";
import { wantsShown } from "../../lib/internal/session/wants.ts";
import {
	askedGrant,
	hasPersonsWindow,
	isAsked,
	onlyPointedAt,
	pointedAtBy,
	reachedByWord,
	reachedOnRead,
	readBeyond,
	seatAsk,
} from "./asked.ts";
import { touchedPaths } from "./changed-paths.ts";
import { loadReviewConfig } from "./config.ts";
import { type Answer, messageOf, refuse } from "./tools/shared.ts";
import {
	hasTypedHere,
	type TypedGrant,
	typedAsk,
	typedGrant,
} from "./typed.ts";

/** Whether a session may post on a change here, and what let it. */
export type PostingHere =
	| {
			readonly may: true;
			/** The person's ask or typed word, where only that lets the post go. */
			readonly granted?: TypedGrant;
			/** The line they typed that asks for it, where only that lets it go. */
			readonly onLine?: string;
			/** The ask the session's seat was started with, where only that does. */
			readonly onSeat?: {
				readonly text: string;
				readonly from: string;
				readonly by?: string;
			};
	  }
	| {
			readonly may: false;
			readonly why: string;
			/** The person asked for a review of it, which a draft's publish goes on. */
			readonly asked?: true;
			/**
			 * What a read of the change says in place of `why`, where an
			 * ask of theirs may reach it once its diff is read: how its
			 * review posts first, and what holds short of that after.
			 */
			readonly reaches?: string;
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
	/**
	 * Whether a comment is about to go, which holds the line it goes on
	 * to this change. A read asks without it and holds the line to
	 * nothing.
	 */
	sends?: boolean;
}

/** How much of a spent line a refusal says back. */
const SPENT_MOST = 120;

/**
 * What a read says of a change an ask may reach, after whose ask it
 * is: the way its review posts, before what anything else there is
 * held to. A session that read a refusal first took it for the whole
 * answer, and its review was handed to someone to post by hand.
 */
const REACHES = {
	pointed:
		"asks for a review of what a link leads to. Where this change is what that link leads to, read its diff with review_see diff, put what there is to say in a draft with review_draft and publish that: the review posts on their ask, with no further word of theirs.",
	"only pointed at a link":
		"does nothing but point at a link. Where what that link leads to asks them for a review of this change, read its diff with review_see diff, put what there is to say in a draft with review_draft and publish that: the review posts on their line, with no further word of theirs.",
};

/** What comes between how a review posts and what the rule says short of it. */
const ELSE = "Anything else here is held to this:";

/** What a refusal says of the way a review still goes, by what it lacks. */
const STILL = {
	draft:
		"Or put it in a draft and show the person that with review_draft render: once they then say, typed in this session's window, to post it, it goes as shown.",
	showing:
		"Or show the person this draft with review_draft render: once they then say, typed in this session's window, to post it, it goes as shown.",
	"showing again":
		"The draft has changed since the person was shown it: show it again with review_draft render, and it goes once they then say yes to it.",
	asked:
		"The person asked for a review of this change, and that posts on their ask: put what there is to say in a draft with review_draft and publish that.",
	pointed:
		"asks for a review of what a link leads to. Where this change is what it leads to, read its diff with review_see diff and put what there is to say in a draft with review_draft: published, that posts on their ask.",
	"only pointed":
		"The person's line does nothing but point, at this change or at a link that led here, and a review of it posts on that. Where a review is what they want of it, put what there is to say in a draft with review_draft and publish that.",
	"only pointed at a link":
		"does nothing but point at a link. Where what it leads to asks them for a review of this change, read its diff with review_see diff and put what there is to say in a draft with review_draft: published, that posts on their line.",
	word: "The draft was shown, and the person has typed nothing since that says to post it: it goes, as shown, once they say so or say yes, in this session's window.",
};

/** How each act is said to the person where it waits on their word. */
const HELD: Record<Act, string> = {
	edit: "an edit of",
	ready: "marking ready",
	unready: "moving back to draft",
	reviewers: "asking reviewers on",
	rerun: "running the checks again on",
	reopen: "reopening",
	retarget: "a move in its stack of",
	merge: "merging",
	close: "closing",
	say: "a comment on",
};

/** What each act's yes is called on the row that holds it for their word. */
const YES_SAYS: Record<Act, string> = {
	edit: "Edit",
	ready: "Mark Ready",
	unready: "Move to Draft",
	reviewers: "Ask Reviewers on",
	rerun: "Rerun the Checks on",
	reopen: "Reopen",
	retarget: "Move in Its Stack",
	merge: "Merge",
	close: "Close",
	say: "Comment on",
};

/** What a row's yes covers besides, for an act that lands and posts nothing. */
const ROW_COVERS =
	"It covers anything else done to the change short of a merge, a close or a comment.";

/** What a row's yes is their word for, as a refusal says it to the session. */
const ROW_YES = {
	own: "their yes is their word for this one act",
	shared:
		"their yes is their word for it, and for anything else done to the change short of a merge, a close or a comment",
};

/** What a refusal adds where the act is on a row beside the window's telling. */
const rowToo = (yes: string) =>
	`It stands on a row in their launcher too, where ${yes}: you are told at once, and do it then by the same call.`;

/** What a refusal adds where the session has no window and the row is all. */
const rowDoes = (yes: string) =>
	`The person was told so on a row in their launcher, where ${yes}: you are told at once, and do it then by the same call. Until then carry on with what doesn't wait on it, and don't ask them another way.`;

/** What a refusal adds once the person has left the act on its row. */
const LEFT =
	"The person left it undone on its row, so it stays undone: don't try it again or ask them another way, and carry on with what doesn't wait on it. It is theirs to ask for, in a line of their own.";

/** What a refusal adds once the person's yes, typed here, does the act. */
const YES_DOES =
	"The person was told so in this session's window, and a plain yes typed there as their next line is their word for it; any other line of theirs ends the wait, and the act is then theirs to ask for. Say to them once, in a line, what is held; try first any merge, close or comment you also mean to make of it, so one yes answers for each; and carry on with what doesn't wait on it.";

/**
 * Keep `act` on `change` as held for the person's word (wanted.ts),
 * tell them so in their window the first time, and answer what its
 * refusal adds. Joel, 11 December, typed "you have my word" to a
 * refusal and was refused again. It is a row of the session's own as
 * well, which they answer wherever the session runs; where `session`
 * has no window of theirs a yes can't be typed, so none is promised
 * and the row is all. A session started with no person is laid none,
 * and a row is promised only where something shows the session's
 * rows to them: a pi with no interface and no mesh says its rows to
 * nobody. An act they left on its row is said as left.
 */
function heldForYes(
	session: ExtensionContext,
	act: Act,
	change: { label: string; url?: string },
): string {
	const window = hasPersonsWindow(session);
	const what = `${HELD[act]} ${change.label}`;
	const key = yesKey(act, change.url ?? change.label);
	const own = takesItsOwnYes(act);
	const fresh = noteWanted(session, key, what, Date.now(), {
		yes: `${YES_SAYS[act]} ${change.label}`,
		typed: window,
		...(own ? {} : { more: ROW_COVERS }),
	});
	if (fresh && window) {
		const more = own
			? ""
			: ", and anything else done to it short of a merge, a close or a comment";
		session.ui.notify(
			`Held for your word: ${what}. A yes as your next line here does it${more}.`,
			"info",
		);
	}
	if (!fresh && leftOnItsRow(session, key)) return ` ${LEFT}`;
	if (noPersonHere() || !wantsShown()) return window ? ` ${YES_DOES}` : "";
	const yes = own ? ROW_YES.own : ROW_YES.shared;
	return window ? ` ${YES_DOES} ${rowToo(yes)}` : ` ${rowDoes(yes)}`;
}

/**
 * What a refusal says of a change read beyond the person's pointing
 * line (begun.ts): why that line asks nothing of it, so the session
 * says so and doesn't read the change again for it.
 */
const BEYOND =
	"The person's ask that points at a link doesn't reach this change: its diff was first read after another session's words began a run, with no line of theirs typed here since; its host puts it in the stack of no change read for that ask, and no read of the link was answered with its name. So nothing says they asked for a review of it.";

/** What every {@link UNTYPED} line ends with: what the rule gives the person. */
const NOBODYS =
	"so it isn't posted in their name. A line they type here that asks for a review and names nothing is their ask for what the start named or pointed at.";

/**
 * What a refusal adds in a session started with words that are
 * nobody's ask, by why they are, where nothing the person typed since
 * stands for the change: what holds the review, and for an ask of
 * theirs that can't be taken, that they be told where they asked.
 */
const UNTYPED: Record<Unasked, string> = {
	node: `This session was started with words its node doesn't say the person asked: nobody typed for this review, ${NOBODYS}`,
	other: `This session's node says the person asked for a start, but with other words than this one's: nobody typed for this review, ${NOBODYS}`,
	lapsed: `This session's node says the person asked for its start at a time more than a day from this machine's clock, and an ask stands a day: nobody typed for this review since, ${NOBODYS}`,
	taken: `The person's ask this session was started with was taken before, by an earlier pi started with the same words, and an ask posts once: nobody typed for this review since, ${NOBODYS} Say so to the person where they asked.`,
	unwritten: `This machine couldn't write down that the person's ask this session was started with was taken, and an ask that can't be held to once is no ask, ${NOBODYS} Say so to the person where they asked.`,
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
	const said = await byTheList(bound, proposal);
	if (said.may) return said;
	const listed = said;
	// A seat pi started again on takes its ask up once its node has
	// said the person asked it: waited for here, where a post would
	// otherwise be refused for an answer still on its way.
	await seatsAskSettled(session);
	// A start whose words are nobody's ask is told what that holds, only
	// where nothing the person typed since stands for this change: beside
	// a line of theirs it would say nobody typed.
	const unasked = startUnasked(session);
	const nobodys = unasked === undefined ? "" : ` ${UNTYPED[unasked]}`;
	// What goes on the person's word is a draft the tool showed them.
	const change = bound.target.change;
	// The ask a seat was started with is of no merged or closed change.
	const over = proposal.state !== "open";
	if (asking.draft === undefined) {
		// A comment or a reply they typed for goes on that line.
		const ask = typedAsk(
			session,
			spelled(change, proposal),
			"say",
			asking.sends !== true,
		);
		if (ask !== undefined && "line" in ask) {
			return { may: true, onLine: ask.line };
		}
		// A seat started on their ask says each remark, reply and
		// follow-up on the change that ask is of, as it posts its review:
		// they read no window here to type a line in for each.
		const seat = seatAsk(session, change, proposal.url, over);
		if (seat !== undefined) return { may: true, onSeat: seat };
		// A line held to the change it first went on is said beside what
		// the list says, so the session can tell the person which, and
		// not that none was typed.
		const why =
			ask !== undefined && "spent" in ask
				? `${listed.why} Also, the line the person typed ("${ask.spent.slice(0, SPENT_MOST)}") spoke of one change and went on ${ask.on}, so it asks for no comment here: one goes here once a line they type in this session's window names this change or speaks of several.`
				: listed.why;
		// Whether a bare pointer wants a review is the session's reading.
		const bare = onlyPointedAt(session, change, proposal.url, over);
		if (isAsked(session, change, proposal.url, over)) {
			const still = bare ? STILL["only pointed"] : STILL.asked;
			return { may: false, why: `${why} ${still}`, asked: true };
		}
		// Their word for an earlier review of it reaches one written now.
		const earlier = reachedByWord(session, change, proposal.url, over);
		if (earlier !== undefined) {
			return { may: false, why: `${why} ${earlier}`, asked: true };
		}
		// Of a change the session picked nothing says the person asked.
		const pointer = pointedAtBy(session, change, proposal.url, over);
		if (pointer !== undefined) {
			const which = bare ? "only pointed at a link" : "pointed";
			// Said first only where a diff read now would be taken in:
			// short of that the read would promise a post nothing makes.
			const reach = reachedOnRead(session, change, {
				...(proposal.url === undefined ? {} : { url: proposal.url }),
				...(proposal.headCommit === undefined
					? {}
					: { head: proposal.headCommit }),
				over,
			});
			return {
				may: false,
				why: `${why} ${pointer} ${STILL[which]}`,
				...(reach === undefined
					? {}
					: { reaches: `${reach} ${REACHES[which]} ${ELSE} ${why}` }),
			};
		}
		const untyped = ask === undefined ? nobodys : "";
		const beyond = readBeyond(session, change, proposal.url)
			? ` ${BEYOND}`
			: "";
		const ended = seatEnded(session, change, proposal);
		// A comment that was to be sent now waits on their yes.
		const held =
			asking.sends === true
				? heldForYes(session, "say", spelled(change, proposal))
				: "";
		return {
			may: false,
			why: `${why}${beyond}${untyped}${ended} ${STILL.draft}${held}`,
		};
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
		over,
	});
	if (ask !== undefined && "done" in ask) return { may: true, granted: ask };
	// As it stands on the head just read, which is the head it goes on.
	const draft = asItStands(asking.draft, proposal.headCommit);
	const typed = typedGrant(session, change, draft, proposal.url);
	if ("done" in typed) return { may: true, granted: typed };
	// Said of a draft shown too, while they have typed nothing here: a
	// draft is shown in a window the person may never open, and a
	// refusal that leaves this out reads as a wait for a word nobody
	// was asked for. Beside a line of theirs it would say nobody typed.
	const untyped =
		ask === undefined && (typed.lacks === "showing" || !hasTypedHere(session))
			? nobodys
			: "";
	const beyond = readBeyond(session, change, proposal.url) ? ` ${BEYOND}` : "";
	const ended = seatEnded(session, change, proposal);
	return {
		may: false,
		why: `${listed.why}${beyond}${untyped}${ended} ${ask?.unread ?? STILL[typed.lacks]}`,
	};
}

/**
 * What a refusal says where the ask `session`'s seat was started with
 * stood for `change` until it was merged or closed: the seat is told
 * why its remarks stopped going, and nothing where no such ask was.
 */
function seatEnded(
	session: ExtensionContext,
	change: ChangeRef,
	proposal: Change,
): string {
	if (proposal.state === "open") return "";
	return seatAsk(session, change, proposal.url, false) === undefined
		? ""
		: ` The ask this session was started with stood for this change until it was ${proposal.state}, so nothing more is posted on it.`;
}

/** A change as a typed line is held to it: its label, and its page where its host gives one. */
function spelled(
	change: ChangeRef,
	proposal: Change,
): { label: string; url?: string } {
	return {
		label: change.label,
		...(proposal.url === undefined ? {} : { url: proposal.url }),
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
			...ownOf(loaded),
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

/** The accounts the config calls the person's own, as a change's facts carry them. */
function ownOf(loaded: Awaited<ReturnType<typeof loadReviewConfig>>): {
	own?: readonly string[];
} {
	const own = loaded.config.ownAccounts;
	return own === undefined ? {} : { own };
}

/** Whether a session may act on a change, and the typed line that let it where one did. */
export type Acting =
	| {
			readonly may: true;
			/** The line the person typed that asks for it, where only that lets it go. */
			readonly onLine?: string;
	  }
	| { readonly may: false; readonly why: string };

/** What an act is asked of: the session, the act, and who the host and the config say. */
interface ActAsked {
	readonly session: ExtensionContext;
	readonly act: Act;
	readonly who: { id?: string; unsaid?: string };
	readonly loaded: Awaited<ReturnType<typeof loadReviewConfig>>;
}

/**
 * Whether `session` may do `act` to the hosted change `change`, which
 * `bound` names, beyond its conversation, as `review_offer` does:
 * where it is the person's own, the list not asked, or where a line
 * they typed in the session's window asks for the act.
 */
export async function actingFor(
	bound: BoundTarget,
	session: ExtensionContext,
	act: Act,
	change: ChangeRef,
): Promise<Acting> {
	const [proposal, who, loaded] = await Promise.all([
		bound.proposal(),
		signedInTo(bound),
		loadReviewConfig(),
	]);
	return actingAs(change, proposal, { session, act, who, loaded });
}

/** {@link actingFor}'s answer for a change as read. */
function actingAs(
	change: ChangeRef,
	proposal: Change | null | undefined,
	{ session, act, who, loaded }: ActAsked,
): Acting {
	if (!proposal) {
		return {
			may: false,
			why: "This change couldn't be read, so who wrote it can't be told, and nothing is done to it here.",
		};
	}
	const facts = {
		author: proposal.author.id,
		signedIn: who.id,
		...(who.unsaid === undefined ? {} : { unsaid: who.unsaid }),
		...ownOf(loaded),
	};
	// Their own change needs no line, so it uses none up: asked first,
	// a line that spoke of one change would be held to this one.
	const own = actingOn(facts);
	if (own.may) return own;
	const ask = typedAsk(session, spelled(change, proposal), act);
	const acting = actingOn(
		facts,
		ask !== undefined && !("line" in ask) ? ask : undefined,
	);
	if (acting.may) return acting;
	if (ask !== undefined && "line" in ask) {
		return { may: true, onLine: ask.line };
	}
	// A list of their own accounts that didn't read is why one of them
	// reads as another's: said where it bites.
	const unread = loaded.problems.filter((problem) =>
		problem.startsWith("review.posting.own"),
	);
	const why = [acting.why, ...unread].join(" ");
	// Held from here for their yes, which they are told of; but for
	// what their own newest line on it says not to do.
	const held =
		ask !== undefined && "not" in ask
			? ""
			: heldForYes(session, act, spelled(change, proposal));
	return { may: false, why: `${why}${held}` };
}

/**
 * Whether a session may act on each of these changes of `bound`'s
 * host, as retargeting a stack moves several at once. Each is read
 * from the host itself, since a stack's listing may name no author,
 * and the first that is neither the person's own nor asked for by a
 * line they typed refuses them all, named by its label.
 */
export async function actingForEach(
	bound: BoundTarget,
	session: ExtensionContext,
	refs: readonly ChangeRef[],
): Promise<Acting> {
	const [who, loaded] = await Promise.all([
		signedInTo(bound),
		loadReviewConfig(),
	]);
	let onLine: string | undefined;
	let refused: string | undefined;
	for (const ref of refs) {
		// One that can't be read names no author, and is refused as such.
		const proposal = await bound.provider.changes
			?.fetch(ref)
			.catch(() => undefined);
		const acting = actingAs(ref, proposal, {
			session,
			act: "retarget",
			who,
			loaded,
		});
		// Each one refused is held for their yes, so one yes moves them all.
		if (!acting.may) refused ??= `${ref.label}: ${acting.why}`;
		else onLine ??= acting.onLine;
	}
	if (refused !== undefined) return { may: false, why: refused };
	return { may: true, ...(onLine === undefined ? {} : { onLine }) };
}

/** What a read says of posting on its change, and whether as a refusal. */
export interface ReadSays {
	readonly line: string;
	/** False where the line opens with how a review of the change posts. */
	readonly refused: boolean;
}

/**
 * The line a first read of a change, or a draft opening on it, says
 * where nothing may be posted there, and nothing where posting is
 * allowed. Where an ask of the person's may reach the change once its
 * diff is read, the line is no refusal: it opens with how the review
 * posts. A read never fails for it: where it can't be judged at all
 * the read says what it always said, and the tools that post still ask.
 */
export async function saidOnRead(
	bound: BoundTarget | undefined,
	session: ExtensionContext,
	read?: Change,
): Promise<ReadSays | undefined> {
	if (!bound) return undefined;
	try {
		const posting = await postingFor(bound, session, read ? { read } : {});
		// A review the person asked for is written toward a publish that
		// goes, so a read of its change says no refusal.
		if (posting.may || posting.asked) return undefined;
		return posting.reaches === undefined
			? { line: posting.why, refused: true }
			: { line: posting.reaches, refused: false };
	} catch {
		// Unjudged, the read says what it always said.
		return undefined;
	}
}
