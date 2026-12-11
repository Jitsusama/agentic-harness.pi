/**
 * A question why a review was not posted, which is the person's word
 * to post it.
 *
 * On 11 December Joel typed "why the fuck did you not post?" in the
 * window of a session whose three reviews stood shown and unposted.
 * The line was read as saying not to post, since it holds a no before
 * the word, and he had to type "post it". Nobody asks why a thing was
 * not done who wants it left undone.
 *
 * A post in his name can't be taken back, so the question is read
 * whole and narrowly, as one shape: the line opens with "why", then
 * a verb that says what was or was not done ("did", "haven't",
 * "were"), who or what ("you", "they", "the reviews"), the no, and
 * the word to post, with nothing after it that turns the line or
 * keeps the post for him. A line that merely holds a why and a no is
 * no such question: "this is why you don't post without asking",
 * "why is this so slow, don't post yet", "why do you think I didn't
 * want it posted?". Nor is one that asks whether to post at all
 * ("why should we not post them?"), one of his own post, or one of
 * something that is no review ("why was the fix not sent
 * upstream").
 */

import { APOSTROPHE } from "./says-to-post-a-review.ts";

/** What a line may open with before its question. */
const OPENS =
	"^\\s*(?:(?:and|but|so|ok|okay|wait|hey|hmm|um|uh|well|seriously|sorry)[\\s,.!]+){0,2}";

/** "Why", and what is said between it and the question for weight. */
const WHY =
	"why\\s+(?:(?:the\\s+(?:fuck|hell|heck)|on\\s+earth|in\\s+the\\s+world|exactly)\\s+)?";

/** A verb that says what was done: never one that says what should be. */
const DID = "(?:did|do|does|have|has|had|are|is|were|was)";

/** One of {@link DID} that says it was not, typed well or badly. */
const DID_NOT = `${DID}n${APOSTROPHE}?t`;

/** A no said after who it is said of: "you not", "these still not". */
const NOT = "(?:(?:still|just|even)\\s+)?(?:not|never)\\s+";

/**
 * Who posts, or what is posted: the session, or a review by one of
 * its names. Never the person ("why haven't I posted") nor the
 * person with the session ("why don't we"), and nothing that is no
 * review ("the fix", "the logs", "the build").
 */
const WHO =
	"(?:you|they|it|these|those|this|that|(?:(?:the|my|your|this|that|these|those|all|both|any|of)\\s+){1,3}(?:(?:two|three|four|five|\\d+|other|last|new|second|third)\\s+){0,2}(?:reviews?|approvals?|feedback|verdicts?|findings?|remarks?|comments?|ones?))";

/** What may follow the name of a review: "of it", "I asked for". */
const OF_WHICH =
	"(?:\\s+of\\s+(?:it|them|this|that|these|those))?(?:\\s+(?:i|we)\\s+asked\\s+(?:you\\s+)?for)?";

/** A word between the no and the word to post that changes neither. */
const ONLY =
	"(?:(?:just|even|actually|already|simply|still|ever|yet)\\s+){0,2}(?:(?:get|got|been|being)\\s+)?";

/** The word to post, as an order or as a thing done; not "ship". */
const POST = "(?:post|send|publish|submit)(?:ed|ted)?|sent";

/**
 * A word after the word to post that keeps the post for the person,
 * sends it to them, says to hold, or turns the line: with one, the
 * line is read as it was before this question was heard.
 */
const TURNS = `(?:me|us|i|we|myself|before|until|unless|without|first|but|not|never|no|nothing|dont|cannot|\\w+n${APOSTROPHE}t|wait|hold|stop|leave|keep|cancel|later|when|if|instead|back)\\b`;

/**
 * What may follow the word to post: at most eight plain words and no
 * comma, since what follows one is another thing said ("why did you
 * not post it, wait").
 */
const REST = `(?:\\s+(?!${TURNS})[\\w'\u2019-]+){0,8}\\s*[?!.\u2026]*\\s*$`;

/**
 * The words the person may add after it, which say the review was
 * asked for and turn nothing: "like I asked", "as I told you to".
 */
const AS_ASKED =
	"(?:\\s+(?:like|as)\\s+i\\s+(?:asked|said|told\\s+you(?:\\s+to)?))?";

const WHY_NOT_POSTED = new RegExp(
	`${OPENS}${WHY}(?:${DID_NOT}\\s+${WHO}${OF_WHICH}\\s+|${DID}\\s+${WHO}${OF_WHICH}\\s+${NOT})${ONLY}(?:${POST})\\b(?:\\s+(?:it|them|these|those|this|that|anything))?${AS_ASKED}${REST}`,
	"i",
);

/**
 * Whether one line is a question why a review was not posted, and
 * nothing else: "why did you not post?", "why weren't they posted?",
 * "why haven't the reviews I asked for been sent yet".
 */
export function asksWhyNotPosted(line: string): boolean {
	return WHY_NOT_POSTED.test(line.replace(/[*_]/g, ""));
}
