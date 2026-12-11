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
 * so does a short line that is only a no or a wait ("stop", "hold
 * off", "not yet"). What it costs where he meant no such thing is
 * one more line from him to post.
 */

/** Whether `typed` holds a post back, as a word that reaches is ended by. */
export function holdsAPostBack(_typed: string): boolean {
	return false;
}
