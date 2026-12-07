/**
 * The person's own typed word to post on one change.
 *
 * Nothing is posted in the person's name on a change they did not
 * write unless its author is on their list (posting.ts). On 6 December
 * Joel asked a session for "a quality review on each" of two changes by
 * a colleague he would not list, and the rule refused the very reviews
 * he asked for. So a line the person types to this session, asking for
 * a post on a change it names (lib/core/review/posting.ts), lets one
 * post go on that change: one `review_say` call, or one publish of a
 * draft. They are told in their window that the line was heard; the
 * post is said back with the words that opened it and counted under
 * the guard of the tool that posted, as let through.
 *
 * The word is taken only from what a person typed into the session's
 * own window. pi marks a mesh message, a steer, a relay and a host's
 * first words as not its own input. What pi's command line started it
 * with, a message or a file's text, comes through the same door as a
 * typed line, so the first input of a pi started with either is never
 * heard, nor a later word of that command line, where no run has yet
 * started in the process: past that the start prompt has had its turn,
 * as when a session takes this code by a reload. Nothing is heard in a
 * session with no window, in a subagent, under the harness's header or
 * in another's steer, whatever pi calls it. What a session writes
 * itself is never read. A change is named when the provider that hosts
 * it claims the name as that very change, so a link elsewhere that
 * speaks of it names nothing.
 *
 * A line is claimed for a change by the call it lets through, so two
 * calls asking at once get one post, and used once that call tries a
 * send: a send that failed may have landed. A call that tried none
 * gives it back. A later line that says not to takes it back, it
 * lapses after {@link TYPED_FOR_MS}, and it is forgotten when the
 * session becomes another or pi starts again.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import type {
	ChangeRef,
	ReviewProvider,
	Verdict,
} from "../../lib/core/review/index.ts";
import { type TypedWord, typedWords } from "../../lib/core/review/posting.ts";
import {
	hosted,
	type SessionRef,
	sessionSlot,
} from "../../lib/core/session/index.ts";
import { reportGuard } from "../../lib/guardian/report.ts";
import { isPersonsOwnText } from "../../lib/internal/session/driven.ts";
import { startPrompts } from "../../lib/internal/session/first-prompt.ts";
import { firstPromptSlot } from "../../lib/internal/session/first-prompt-slot.ts";

/** How many typed lines about posting a session keeps, the newest. */
const MOST_KEPT = 20;

/** How long a typed word stands: a working day's review, not a week's. */
const TYPED_FOR_MS = 12 * 60 * 60 * 1000;

/** A typed line about posting, and the changes it is spent on. */
interface Kept extends TypedWord {
	/** When it was typed. */
	readonly at: number;
	/** The changes a call has tried a send on by it. */
	readonly used: Set<string>;
	/** The changes a call under way holds it for. */
	readonly claimed: Set<string>;
}

/** What a session has heard its person type about posting. */
interface Heard {
	/** Newest last. */
	words: Kept[];
	/** What the command line started pi with, until each has passed. */
	start?: { first: boolean; later: string[] };
}

/** What `session` has heard, kept for its life in this process. */
function heard(session: SessionRef): Heard {
	return sessionSlot<Heard>("pi:review-typed-words", session, () => ({
		words: [],
	}));
}

/**
 * Whether this input, which pi calls its own, is what its command line
 * started it with: the first input of a pi started with a message or a
 * file, and each later message once. A host hands a conversation its
 * first words itself, marked as such.
 */
function isStartPrompt(state: Heard, text: string): boolean {
	if (hosted()) return false;
	if (state.start === undefined) {
		// Loaded into a pi whose first prompt has had its run, as a reload
		// onto this is, nothing typed from here on is its command line's.
		const given = firstPromptSlot().ran
			? { first: false, later: [] }
			: startPrompts();
		state.start = { first: given.first, later: [...given.later] };
		if (given.first) return true;
	}
	const at = state.start.later.indexOf(text);
	if (at < 0) return false;
	state.start.later.splice(at, 1);
	return true;
}

/** Keep what the person types to a session about posting on a change. */
export function hearTypedWords(pi: ExtensionAPI): void {
	pi.on("input", (event, ctx) => {
		if (event.source !== "interactive") return;
		const state = heard(ctx);
		// Asked of every input, heard or not, so the first is told from
		// the second.
		if (isStartPrompt(state, event.text)) return;
		if (
			!ctx.hasUI ||
			process.env.SUBAGENT_RUN_ID ||
			!isPersonsOwnText(event.text)
		) {
			return;
		}
		for (const word of typedWords(event.text)) {
			state.words.push({
				...word,
				at: Date.now(),
				used: new Set(),
				claimed: new Set(),
			});
			const named = word.names.join(" and ");
			ctx.ui.notify(
				word.says === "post"
					? `Heard: one post may go on ${named} on this line.`
					: `Heard: nothing is posted on ${named} on an earlier line of yours.`,
				"info",
			);
		}
		const over = state.words.length - MOST_KEPT;
		if (over > 0) state.words.splice(0, over);
	});
}

/** Forget what `session` heard, as it becomes another session. */
export function forgetTypedWords(session: SessionRef): void {
	heard(session).words.length = 0;
}

/** A typed word that lets one post go on a change, held for one call. */
export interface TypedGrant {
	/** The call is about to try a send: the word is used from here. */
	sending(): void;
	/**
	 * The call is over, `landed` of its sends known to have landed. A
	 * word no send was tried on is given back, and nothing is said. One
	 * that was is counted under `guard`, and this is the line said back.
	 */
	done(
		guard: string,
		ctx: ExtensionContext,
		landed: number,
	): string | undefined;
}

/** What a typed word would have to say for a verdict it doesn't. */
export interface Lacking {
	readonly lacks: "approve" | "request changes";
}

/** One change's place among every host's, in any case. */
function placeOf(change: ChangeRef): string {
	return `${change.repo.key}#${change.id}`.toLowerCase();
}

/** Whether `provider` claims `name` as this very change. */
function names(
	provider: ReviewProvider,
	name: string,
	change: ChangeRef,
): boolean {
	try {
		const claimed = provider.claimReference(name);
		return claimed !== null && placeOf(claimed) === placeOf(change);
	} catch {
		// A name its provider can't read names nothing.
		return false;
	}
}

/** What `word` lacks to let a review of this `verdict` go, if anything. */
function lacking(
	word: Kept,
	verdict: Verdict | undefined,
): Lacking | undefined {
	if (verdict === "approve" && !word.approves) return { lacks: "approve" };
	if (verdict === "request-changes" && !word.requestsChanges) {
		return { lacks: "request changes" };
	}
	return undefined;
}

/**
 * The newest line the person typed to `session` that names `change`,
 * as `provider` reads names, asks for a post of this `verdict` and is
 * free; or what such a line lacks; or nothing. A line that takes the
 * word back ends the search: nothing typed before it counts.
 */
function standing(
	session: SessionRef,
	provider: ReviewProvider,
	change: ChangeRef,
	verdict: Verdict | undefined,
): Kept | Lacking | undefined {
	const place = placeOf(change);
	const since = Date.now() - TYPED_FOR_MS;
	let lacks: Lacking | undefined;
	for (const word of [...heard(session).words].reverse()) {
		if (word.at <= since) break;
		if (!word.names.some((name) => names(provider, name, change))) continue;
		if (word.says === "stop") break;
		if (word.used.has(place) || word.claimed.has(place)) continue;
		const short = lacking(word, verdict);
		if (short === undefined) return word;
		lacks ??= short;
	}
	return lacks;
}

/**
 * Whether a typed word stands for a post of this `verdict` on `change`,
 * asked by a call that posts nothing itself: a plan, or a first read.
 */
export function typedStands(
	session: SessionRef,
	provider: ReviewProvider,
	change: ChangeRef,
	verdict?: Verdict,
): boolean | Lacking {
	const word = standing(session, provider, change, verdict);
	if (word === undefined) return false;
	return "lacks" in word ? word : true;
}

/**
 * The typed word that lets a call post on `change` now, claimed for
 * it until the call says it is {@link TypedGrant.done}.
 */
export function typedGrant(
	session: SessionRef,
	provider: ReviewProvider,
	change: ChangeRef,
	verdict?: Verdict,
): TypedGrant | Lacking | undefined {
	const word = standing(session, provider, change, verdict);
	if (word === undefined || "lacks" in word) return word;
	const place = placeOf(change);
	word.claimed.add(place);
	return {
		sending() {
			word.used.add(place);
		},
		done(guard, ctx, landed) {
			word.claimed.delete(place);
			if (!word.used.has(place)) return undefined;
			if (landed === 0) {
				return `The line the person typed for ${change.label} is used, though nothing is known to have landed: a send that failed may have. Another post here takes another typed line.`;
			}
			reportGuard({
				guard,
				kind: "waved",
				title: `Posted on ${change.label} on the person's typed word`,
				body: word.line,
			});
			if (ctx.hasUI) {
				ctx.ui.notify(
					`Posted on ${change.label} because you typed: "${word.line}"`,
					"info",
				);
			}
			return `Posted on ${change.label} because the person typed: "${word.line}". That line is used for this change: another post here takes another typed line.`;
		},
	};
}
