/**
 * The words of a line that say a review is to be posted, before one
 * is written: "land a new review", "review it and post it". On 10
 * December Joel's "land a new review" began the run that wrote a
 * review and showed it, and its publish waited for a second line,
 * since the word he gave came before there was a draft. Such a line
 * is his word for the review its run writes, so what counts as one
 * is held narrowly here: the verb takes the review itself, the
 * review names nothing else, and nothing in the line keeps the post
 * for him. A post made against his word can't be taken back, and
 * one not made costs him a line. Whose line it is, and which draft
 * it reaches, is the caller's (posting.ts, and typed.ts in the
 * review extension).
 */

/** An apostrophe as it is typed, well or badly. */
export const APOSTROPHE = "['\u2019\u2018`;]";

/**
 * What makes the word before it the name of something else, which
 * is landed or shipped in its own right: "the review fixes", "the
 * review-integration change".
 */
const NAMES_ANOTHER =
	"(?![-/])(?!\\s+(?:fix(?:es)?|changes?|mends?|follow-?ups?|patch(?:es)?|commits?|work|integration|tools?|gate|branch)\\b)";

/**
 * A review as the thing a verb before it takes: "a new review",
 * "your feedback". Only words that say which review may stand
 * between, three at the most, so the verb's own object is the
 * review: "it once the review" and "this and review" are not, and
 * nor is a review that only names what is taken ({@link NAMES_ANOTHER}).
 */
const THE_REVIEW = `(?:(?:a|an|the|your|my|our|this|that|new|another|fresh|full|whole|second|final|updated|code)\\s+){0,3}(?:reviews?|feedback)\\b${NAMES_ANOTHER}`;

/**
 * A review said to be landed, which posts it: "land a new review".
 * The word alone says nothing to post, since a change is landed too,
 * and so is one landed after, before or pending a review. "Landing"
 * and "lands" speak of a landing and say to make none, as "posting"
 * says to post nothing.
 */
export const LANDS_A_REVIEW = `land\\s+${THE_REVIEW}`;

/** A verb that posts, as it stands before what it posts. */
const POSTS = "(?:post|send|publish|submit|ship)";

/**
 * A verb that posts a review asked for before it. Not "ship": "review
 * it and ship it" ships the change.
 */
const THEN_POSTS = "(?:post|send|publish|submit)";

/** What is sent to the person, which posts nothing: "back to me". */
const TO_THEM = "(?!\\s+(?:(?:back|over)\\s+)*to\\s+(?:me|us)\\b)";

/**
 * A review said to be posted: the verb takes the review ("post a
 * review of it", "land your feedback"), or a review is asked and
 * then posted ("review it and post it", "write up your feedback,
 * then send it"), with nothing that ends a sentence between and at
 * most eighty letters. Not where it is sent to the person ("send me
 * your feedback", "and send it back to me"), which posts nothing,
 * nor where the review is what is mended first ("address the review
 * feedback and post it"). A word to post and a word for a review
 * that merely share a line say nothing of posting one: "go ahead
 * and review it".
 */
const POSTS_A_REVIEW = new RegExp(
	`\\b(?:${POSTS}|land)\\s+${THE_REVIEW}\\b${TO_THEM}` +
		`|(?<!\\b(?:address|fix|resolve|handle|apply|answer|mend)(?:es|ed|ing)?\\s+(?:[\\w'\u2019-]+\\s+){0,3})\\b(?:reviews?|feedback)\\b[^.;:!?]{0,80}?\\b(?:and|then)\\s+(?:then\\s+)?${THEN_POSTS}\\s+(?:it|them|that|those)\\b${TO_THEM}`,
	"i",
);

/**
 * A post said to be needless or kept from, in words {@link NO} holds
 * none of: "no need to post a review", "rather than post one".
 */
const POSTS_NONE = new RegExp(
	`\\b(?:no\\s+need\\s+to|need\\s+not|needn${APOSTROPHE}?t|without|instead\\s+of|rather\\s+than|hold\\s+off\\s+on|avoid|skip)\\s+(?:[\\w'\u2019-]+\\s+){0,2}?(?:${POSTS}|land)(?:ing)?\\b`,
	"i",
);

/**
 * The person saying they post it themselves: "I'll post the review
 * myself", "I'm going to post it", "let me send it", "should I post
 * it?". At most four words stand between them and the verb, and
 * never "you": "I want you to post a review" is said to the session.
 */
const POSTS_IT_THEMSELVES = new RegExp(
	`\\b(?:i|we)(?:${APOSTROPHE}(?:ll|d|m|re|ve))?\\s+(?:(?!you\\b)[\\w'\u2019-]+\\s+){0,4}?(?:${POSTS}|land)\\b` +
		`|\\blet\\s+(?:me|us)\\s+(?:${POSTS}|land)\\b` +
		"|\\b(?:myself|ourselves)\\b",
	"i",
);

/**
 * A post said to wait on the person: "once I've read it", "when I
 * say", "show me the draft before", "run it by me", "I want to see
 * it first", "wait for my ok". Not "let me know", which asks to be
 * told of a post made.
 */
const WAITS_ON_THEM =
	/\b(?:once|after|when|if|unless|until|before|pending)\s+(?:i|we|my|our)\b|\b(?:show(?:ing)?|ask(?:ing)?)\s+(?:me|us)\b|\blet\s+(?:me|us)\s+(?!know\b)|\btell(?:ing)?\s+(?:me|us)\s+(?:first|before)\b|\b(?:by|past)\s+(?:me|us)\b|\bcheck\s+with\s+(?:me|us)\b|\b(?:wait|hold)\s+for\b|\b(?:i|we)\s+(?:want|need|wish|have|would\s+like)\s+to\s+(?:see|read|look|check|approve)\b/i;

/** A line with the marks of emphasis round its words left out. */
const plain = (line: string) => line.replace(/[*_]/g, "");

/**
 * Whether one line says a review is posted ({@link POSTS_A_REVIEW})
 * and doesn't say the post is needless. Whether the line asks for a
 * review at all is the caller's to tell.
 */
export function saysAReviewIsPosted(line: string): boolean {
	const said = plain(line);
	return POSTS_A_REVIEW.test(said) && !POSTS_NONE.test(said);
}

/**
 * Whether one line keeps a post for the person: they post it
 * themselves, or it waits on them.
 */
export function keepsThePost(line: string): boolean {
	const said = plain(line);
	return POSTS_IT_THEMSELVES.test(said) || WAITS_ON_THEM.test(said);
}
