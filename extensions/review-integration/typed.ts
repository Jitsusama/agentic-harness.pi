/**
 * The person's own typed word to post on one change.
 *
 * Nothing is posted in the person's name on a change they did not
 * write unless its author is on their list (posting.ts). On 6 December
 * Joel asked a session for "a quality review on each" of two changes by
 * a colleague he would not list, and the rule refused the very reviews
 * he asked for. So a line the person types to this session, naming a
 * change with a word to post (lib/core/review/posting.ts), lets one
 * post go on that change: one `review_say` call, or one publish of a
 * draft. It is said back with the words that opened it and counted
 * under the guard of the tool that posted, as let through.
 *
 * The word is taken only from pi's own input. A mesh message, a steer,
 * a relay and a host's first words reach a session through an
 * extension or the host, and pi marks them so; the words a plain pi's
 * command line gave it are told by that command line. What a session
 * writes itself is never read. A change is named when the provider that
 * hosts it claims the name as that very change, so a link to a thread
 * that speaks of it names nothing.
 *
 * A line is used for a change once a call it let through has sent
 * anything there, and not by one that sent nothing. It is kept for the
 * session's life in this process and no longer: a session started
 * again is told again.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import type { ChangeRef, ReviewProvider } from "../../lib/core/review/index.ts";
import { type TypedWord, wordsToPost } from "../../lib/core/review/posting.ts";
import { type SessionRef, sessionSlot } from "../../lib/core/session/index.ts";
import { reportGuard } from "../../lib/guardian/report.ts";
import { isStartWords } from "../../lib/internal/session/first-prompt.ts";

/** How many typed words to post a session keeps, the newest. */
const MOST_KEPT = 20;

/** A typed word to post, and the changes it has been used for. */
interface Kept extends TypedWord {
	readonly used: Set<string>;
}

/** The words to post the person typed to this session, newest last. */
function kept(session: SessionRef): Kept[] {
	return sessionSlot<Kept[]>("pi:review-typed-words", session, () => []);
}

/** Keep each word to post in what the person types to a session. */
export function hearTypedWords(pi: ExtensionAPI): void {
	pi.on("input", (event, ctx) => {
		if (event.source !== "interactive" || isStartWords(event.text)) return;
		const words = kept(ctx);
		for (const word of wordsToPost(event.text)) {
			words.push({ ...word, used: new Set() });
		}
		if (words.length > MOST_KEPT) words.splice(0, words.length - MOST_KEPT);
	});
}

/** A typed word that lets one post go on a change. */
export interface TypedGrant {
	/**
	 * A call this let through sent something: the word is used for the
	 * change and counted under `guard`, and this is the line said back.
	 */
	used(guard: string, ctx: ExtensionContext): string;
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

/**
 * The newest word the person typed to `session` that names `change`,
 * as `provider` reads names, and is not yet used for it.
 */
export function typedGrant(
	session: SessionRef,
	provider: ReviewProvider,
	change: ChangeRef,
): TypedGrant | undefined {
	const place = placeOf(change);
	const word = [...kept(session)]
		.reverse()
		.find(
			(one) =>
				!one.used.has(place) &&
				one.names.some((name) => names(provider, name, change)),
		);
	if (!word) return undefined;
	// Said whole: a word to post is a line of bounded length.
	const typed = word.line;
	return {
		used(guard, ctx) {
			word.used.add(place);
			reportGuard({
				guard,
				kind: "waved",
				title: `Posted on ${change.label} on the person's typed word`,
				body: typed,
			});
			if (ctx.hasUI) {
				ctx.ui.notify(
					`Posted on ${change.label} because you typed: "${typed}"`,
					"info",
				);
			}
			return `Posted on ${change.label} because the person typed: "${typed}". That line is used for this change: another post here takes another typed line.`;
		},
	};
}
