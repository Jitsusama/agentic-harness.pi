/**
 * What a line that points at a link leads to, as far as a program can
 * say it.
 *
 * A line of the person's that points at a message names no change:
 * which change the message means is the session's reading
 * (posting.ts). Two things about it a program can still tell without
 * that reading: which links the line holds, and whether a call the
 * session made was a read of one of them, so that what the call was
 * answered with is what the link leads to. A change such an answer
 * names is one the pointed message itself names, whoever's words the
 * session was following when it read the change.
 *
 * A read of a link holds the link in what it was given. A chat
 * message's link is seldom given whole: its reader takes the channel
 * and the time the link spells, so a call given both is a read of it
 * too, by the message's own time or its thread's.
 *
 * The call is the session's, so this holds nothing against a session
 * that sets out to forge an answer: it bounds what another's words
 * can lead one to, not what one can do.
 */

/** The changes `answer` names, each by the key a change is kept by. */
export function changesNamedIn(_answer: string): string[] {
	return [];
}

/** The links `typed` holds that are no change's. */
export function linksPointedAt(_typed: string): string[] {
	return [];
}

/** Whether a call given `input` is a read of one of `links`. */
export function readsALink(
	_input: unknown,
	_links: readonly string[],
): boolean {
	return false;
}
