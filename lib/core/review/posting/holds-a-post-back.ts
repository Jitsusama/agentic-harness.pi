/**
 * A line of the person's that holds a post back, read broadly, for
 * a word of theirs that reaches later reviews.
 *
 * His word for one review of a change reaches the session's later
 * reviews of it for a day, so a no that is not heard lets a review
 * go in his name after he typed not to. The lines that take a review
 * back elsewhere are read narrowly, since there a miss cost nothing:
 * every later review waited for a line of his. Here a miss posts.
 * So this errs the other way: any sentence that holds a no or a wait
 * beside a word for a review or its sending holds the post back, and
 * so does a short one that says to stop or wait ("stop", "hold off",
 * "not yet"). What it costs where he meant no such thing is one
 * more line from him to post.
 */

/** A no or a wait, in any of the ways a sentence holds one. */
const NO_OR_WAIT =
	/\b(?:not|never|stop|hold|wait|pause|before|until|unless|without|no more|nothing|cannot|ask me|show me|(?:do|does|did|is|are|was|were|have|has|had|wo|would|should|could|ca|must)n['\u2019]?t)\b/i;

/** A review, or the sending of one. */
const OF_A_REVIEW =
	/\b(?:post|send|sent|review|approv|publish|submit|comment|feedback)/i;

/** Words that say to stop or wait whatever they are said of. */
const STOPS =
	/\b(?:stop|wait|pause|hold (?:off|on|it|that)|not yet|no more)\b/i;

/** The most words of a sentence that stops with no word for a review. */
const SHORT_MOST = 6;

/** Whether `typed` holds a post back, as a word that reaches is ended by. */
export function holdsAPostBack(typed: string): boolean {
	return typed.split(/[.!?;]+(?:\s+|$)|\n+/).some((sentence) => {
		if (!NO_OR_WAIT.test(sentence)) return false;
		if (OF_A_REVIEW.test(sentence)) return true;
		const words = sentence.trim().split(/\s+/).length;
		return words <= SHORT_MOST && STOPS.test(sentence);
	});
}
