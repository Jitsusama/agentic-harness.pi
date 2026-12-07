/**
 * The person's own ask for a review is the word that posts it.
 *
 * Nothing is posted in the person's name on a change they did not
 * write unless its author is on their list (posting.ts). That rule came
 * of sessions posting unasked. On 6 December Joel asked for "a quality
 * review on each" of two changes by a colleague he would not list; the
 * reviews were ready within the hour and then waited on him twice more,
 * to be shown and for a word to post: "why do we have stuff blocking me
 * from getting shit done?" The guard exists to stop a session posting
 * with no word from him, and his ask is that word. So a line he types
 * in the session's window that names a change and asks for a review of
 * it (lib/core/review/posting.ts) lets that session publish its review
 * of that change when it is ready, with whatever verdict it reached,
 * with no showing and no second word, and tells him what went.
 *
 * What the program holds it to, since the session's own word for any
 * of it would be the model's:
 *
 * - The change he named, and no other: by its link, or as its host
 *   labels it. Words that name no change grant nothing.
 * - Once: one review published for each ask of each change. A remark
 *   sent outside a draft is no review and goes on no ask.
 * - The head read is the head posted on: the session read the change's
 *   diff with `review_see` at the head the change still has. After a
 *   push it reads again, which asks nothing of him.
 * - He is told after, in his window: the verdict, how many remarks,
 *   and the link. It is counted under the publishing guard.
 * - The ask is one this process heard itself, as typed.ts hears a line:
 *   pi's own input, in a window a person has, not a steer, a relay or
 *   a subagent's. It is never read from the session's log, which the
 *   session's own shell can write.
 *
 * The words a session was started with count as an ask too, outside a
 * subagent, whose words are its parent's: a cell started for a review
 * he asked for elsewhere has only those. They are the starter's
 * account of what he said, kept until his launcher's own record of the
 * line can be asked instead.
 *
 * An ask lapses after {@link ASKED_FOR_MS} and is forgotten when the
 * session becomes another or pi starts again.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { ChangeRef, Verdict } from "../../lib/core/review/index.ts";
import {
	isNamed,
	type NamedChange,
	reviewsAskedFor,
} from "../../lib/core/review/posting.ts";
import { sessionSlot } from "../../lib/core/session/index.ts";
import { reportGuard } from "../../lib/guardian/report.ts";
import { count } from "../../lib/ui/count.ts";

/** How long an ask stands: a review asked for today, not last week's. */
const ASKED_FOR_MS = 24 * 60 * 60 * 1000;

/** The most of his line said back, so a long one doesn't fill a notice. */
const LINE_MOST = 200;

/** The most asks kept, the oldest let go first. */
const ASKS_MOST = 50;

/** The most of a commit's id said in a refusal. */
const HEAD_MOST = 12;

/** Where an ask was heard: typed in the window, or what pi was started with. */
type AskedIn = "typed" | "start";

/** One ask for a review, of each change it named. */
interface Ask {
	readonly text: string;
	readonly source: AskedIn;
	readonly at: number;
	readonly names: readonly NamedChange[];
	/** The changes, by label, a review has been sent to on it. */
	readonly used: Set<string>;
}

/** What a session was asked to review, and what it has read. */
interface Asked {
	asks: Ask[];
	/** Each change's head, by label, as of this session's last read of its diff. */
	read: Map<string, string>;
}

/** What `session` was asked and has read, kept for its life in this process. */
function asked(session: ExtensionContext): Asked {
	return sessionSlot<Asked>("pi:review-asked", session, () => ({
		asks: [],
		read: new Map(),
	}));
}

/** Whether a window here is a person's: one to show in and type in. */
export function hasPersonsWindow(ctx: ExtensionContext): boolean {
	return ctx.hasUI && !process.env.SUBAGENT_RUN_ID;
}

/**
 * Keep `text` as an ask where it names a change and asks for a review
 * of it. The caller has told whose words these are.
 */
export function noteAsk(
	session: ExtensionContext,
	text: string,
	source: AskedIn,
): void {
	const names = reviewsAskedFor(text);
	if (names.length === 0) return;
	const state = asked(session);
	state.asks.push({
		text: text.trim(),
		source,
		at: Date.now(),
		names,
		used: new Set(),
	});
	if (state.asks.length > ASKS_MOST) state.asks.shift();
}

/** Forget what `session` was asked and read, as it becomes another session. */
export function forgetAsks(session: ExtensionContext): void {
	const state = asked(session);
	state.asks.length = 0;
	state.read.clear();
}

/** The session read `change`'s diff with the tool, at `head`. */
export function noteRead(
	session: ExtensionContext,
	change: ChangeRef,
	head: string | undefined,
): void {
	if (head !== undefined) asked(session).read.set(change.label, head);
}

/** A review about to be published, as far as an ask is held to it. */
export interface Reviewed {
	readonly change: ChangeRef;
	/** The change's page, where its host gives one. */
	readonly url?: string;
	/** Its head commit now, where its host says one. */
	readonly head?: string;
	readonly verdict?: Verdict;
	/** How many remarks on the change's lines the review holds. */
	readonly remarks: number;
}

/** The newest ask that still stands for `change`, with no review sent on it. */
function standing(
	session: ExtensionContext,
	change: ChangeRef,
	url: string | undefined,
): Ask | undefined {
	const since = Date.now() - ASKED_FOR_MS;
	const here = { label: change.label, ...(url === undefined ? {} : { url }) };
	return asked(session)
		.asks.filter(
			(ask) =>
				ask.at > since &&
				!ask.used.has(change.label) &&
				ask.names.some((named) => isNamed(named, here)),
		)
		.at(-1);
}

/** Whether the person's ask for a review of `change` stands in `session`. */
export function isAsked(
	session: ExtensionContext,
	change: ChangeRef,
	url?: string,
): boolean {
	return standing(session, change, url) !== undefined;
}

/** What a review of this verdict is, said to a person. */
function called(verdict: Verdict | undefined): string {
	if (verdict === "approve") return "an approval";
	if (verdict === "request-changes") return "a request for changes";
	return "a review";
}

/** A person's ask that lets one review be published, for one call. */
export interface AskedGrant {
	/** The call is about to try a send: the ask is used from here. */
	sending(): void;
	/**
	 * The call is over, `landed` of its sends known to have landed. Of
	 * an ask no send was tried on nothing is said. One that was is
	 * counted under `guard`, and this is the line said back.
	 */
	done(guard: string, landed: number): string | undefined;
}

/** An ask that stands, held until the session reads the change as it is. */
export interface Unread {
	/** What the session reads first, said to it. */
	readonly unread: string;
}

/**
 * The person's ask that lets `ctx`'s session publish this review now;
 * what it must read first where the change moved since it read; or
 * nothing where they asked for no review of this change here. Nothing
 * of an ask is spent until the call says it is
 * {@link AskedGrant.sending}, so a plan leaves it whole.
 */
export function askedGrant(
	ctx: ExtensionContext,
	review: Reviewed,
): AskedGrant | Unread | undefined {
	const { change } = review;
	const ask = standing(ctx, change, review.url);
	if (ask === undefined) return undefined;
	const read = asked(ctx).read.get(change.label);
	if (review.head !== undefined && read !== review.head) {
		const last =
			read === undefined
				? "this session has not read its diff with review_see"
				: `this session last read its diff at ${read.slice(0, HEAD_MOST)}`;
		return {
			unread: `The person asked for a review of this change, and it posts on that ask once this session has read the change as it stands: it is at ${review.head.slice(0, HEAD_MOST)} now, and ${last}. Read it with review_see diff, bring the draft up to it, and publish again: nothing more is asked of the person.`,
		};
	}
	const what = `${called(review.verdict)} on ${change.label}`;
	const line = `"${ask.text.slice(0, LINE_MOST)}"`;
	const why =
		ask.source === "typed"
			? `because you asked for a review of it: ${line}`
			: "because this session was started with words asking for a review of it";
	const where = review.url === undefined ? "" : `: ${review.url}`;
	const remarks =
		review.remarks === 0 ? "no remarks" : count(review.remarks, "remark");
	const went = `Posted ${what}, with ${remarks} on its lines${where}`;
	const tells = (words: string) => {
		if (hasPersonsWindow(ctx)) ctx.ui.notify(words, "info");
	};
	return {
		sending() {
			ask.used.add(change.label);
			tells(`Posting ${what}, ${why}`);
		},
		done(guard, landed) {
			if (!ask.used.has(change.label)) return undefined;
			const again =
				"another post here takes a new ask of theirs, or a showing and their word to post";
			if (landed === 0) {
				return `The person's ask for a review of ${change.label} is used, though nothing is known to have landed: a send that failed may have. So ${again}.`;
			}
			reportGuard({
				guard,
				kind: "waved",
				title: `Posted ${what} on the person's own ask for a review`,
				body: ask.text,
			});
			tells(went);
			return ask.source === "typed"
				? `Posted ${what} because the person asked for a review of it: ${line}. They were told in their window what went. That ask has had its review: ${again}.`
				: `Posted ${what} because this session was started with words asking for a review of it. Tell the person what posted: the verdict, how many remarks, and its link${where}. That ask has had its review: ${again}.`;
		},
	};
}
