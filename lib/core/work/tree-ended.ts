/**
 * What a sweep says to a provider of a tree whose sessions ended for
 * good, and the word a release may answer by failing: that its tree
 * stands. Apart from the broker, since the record store reads that
 * word too as it ends a removal, and the broker is built on that
 * store.
 */

import type { TreeCallOptions } from "./broker.ts";

/**
 * How the sweep asks of a tree whose sessions it holds ended for good:
 * what may stop the call, and that word. A provider that would do more
 * for a tree nobody will come back to, as put its uncommitted work
 * aside to free it, does so only at a release told so, of a tree its
 * judging was told so of too.
 */
export interface TreeEndedOptions extends TreeCallOptions {
	/**
	 * That every session the tree was cut for ended on this machine for
	 * good, held to what the sweep puts the work of a tree of its own
	 * aside by: the machine's nodes, each asked as a word that may cost
	 * a tree its work must be and answering whole, say every record of
	 * the tree free, each session's leaving watched, and those are the
	 * sessions this machine's records of the tree name, read as the
	 * call is made. Only a sweep that paces its removals says it.
	 *
	 * Said at a judging, nothing holds the tree yet and the nodes were
	 * asked as the run began, so a provider changes nothing in the tree
	 * on it: it may only answer that the tree is spent where it would
	 * free it at its release.
	 *
	 * Said at a release, the records were read again, nothing this
	 * machine can read showed a session or a process in the tree a
	 * moment before, and the sweep has since marked the tree as going,
	 * which refuses it to every session that asks for it. What it can't
	 * show is a session that came back to the tree by its path in that
	 * moment, or one the nodes heard of only after they were asked.
	 *
	 * Left unsaid of a snapshot a live session holds and left unasked,
	 * and of a stopped removal being finished, which is released as it
	 * was before this word: a provider that would rather have the tree
	 * judged again says the tree stands ({@link saysTreeStands}).
	 */
	ended?: boolean;
}

/**
 * Whether a release failed saying its tree stands: an error with
 * `treeStands` set true, as a provider throws where the tree is whole
 * as a tree still, nothing of it removed by this release or by any
 * before it, as where what it meant to do first, putting the tree's
 * work aside, couldn't be done. A provider that can't know what an
 * earlier release of the tree took must not say it. It knows that by
 * a record of its own, kept from before it first changes the tree:
 * the tree a release is handed doesn't always carry its removal's
 * mark, so a removal being finished can't be told by it.
 *
 * The tree is then kept as it stood, its records naming whom they
 * named before the removal began: a sweep judges it again on its next
 * run, and a session finishing the removal as it asks for the tree
 * takes it up as it stands. A removal marked by code from before this
 * word, whose mark doesn't say whom it replaced, stays stopped whatever
 * its release says. Read off the error itself, since a provider loaded
 * from another install shares no class with this one.
 */
export function saysTreeStands(error: unknown): boolean {
	return (
		error instanceof Error && "treeStands" in error && error.treeStands === true
	);
}
