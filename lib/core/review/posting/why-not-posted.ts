/**
 * A question why something was not posted, which is the person's
 * word to post it.
 *
 * On 11 December Joel typed "why the fuck did you not post?" in the
 * window of a session whose three reviews stood shown and unposted.
 * The line was read as saying not to post, since a no was let through
 * only where it came straight after "why", and he had to type "post
 * it". Nobody asks why a thing was not done who wants it left undone,
 * so the no of such a question turns nothing down, wherever in the
 * question it stands; and one that says "posted" where another says
 * "post" asks the same. What stays unheard is a why of the person's
 * own post ("why I should not post this"), of a post made ("why
 * wasn't I told this was posted") and of what is sent to them.
 */

import { APOSTROPHE } from "./says-to-post-a-review.ts";

/** A word of a line, with the space after it. */
const WORD = "[\\w'\u2019-]+\\s+";

/**
 * A word that makes the question one of whether to post at all:
 * "why should we not", "why would you not".
 */
const OF_WHETHER = `(?:should|would|shouldn${APOSTROPHE}?t|wouldn${APOSTROPHE}?t|must|ought)\\b`;

/**
 * What stands before a no that a why-question asks about, read back
 * from the no: "why", then at most five words of the question, none
 * of them {@link OF_WHETHER} or the person ("why I should not post
 * this" is of their own post). "Why don't you", "why did you not" and
 * "why the hell have you still not" all ask why not.
 */
export const WHY_ASKED = `\\bwhy\\s+(?:(?!i\\b|${OF_WHETHER})${WORD}){0,5}`;

/** A word that says no, inside such a question. */
const NOT = `(?:not|never|\\w+n${APOSTROPHE}?t)`;

/**
 * A word that begins another clause, so what follows it is no longer
 * what the question's no is said of: "why wasn't I asked before this
 * got posted", "why didn't you tell me these were posted".
 */
const ANOTHER_CLAUSE =
	"(?:before|after|when|until|unless|if|because|since|while|and|but|or|was|were|is|are|has|have|had|did|do|does)\\b";

/** What was not done, where it is a post: not "shipped", which a change is. */
const POSTED = "(?:posted|sent|published|submitted)";

/** What is sent to the person, which posts nothing. */
const TO_THEM =
	"(?!\\s+(?:me|us)\\b)(?!\\s+(?:(?:back|over)\\s+)*to\\s+(?:me|us)\\b)";

/**
 * "Why", the question's words, a no, and then what was not posted:
 * "why were the reviews not posted", "why haven't these been sent".
 * At most eight words stand before the no and six after it, none of
 * them beginning another clause, and the person is not who posts
 * ("why haven't I posted", "why have I not sent it").
 */
const WHY_NOT_POSTED = new RegExp(
	`\\bwhy\\s+(?!(?:${WORD})?i\\b)(?:(?!${OF_WHETHER})${WORD}){0,8}?${NOT}\\s+(?:(?!${ANOTHER_CLAUSE})${WORD}){0,6}?${POSTED}\\b${TO_THEM}`,
	"i",
);

/**
 * Whether one line asks why something was not posted, in words that
 * hold no bare word to post: "why weren't they posted?". One that
 * holds the bare word ("why did you not post?") is heard by that
 * word, its no let through by {@link WHY_ASKED}.
 */
export function asksWhyNotPosted(line: string): boolean {
	return WHY_NOT_POSTED.test(line.replace(/[*_]/g, ""));
}
