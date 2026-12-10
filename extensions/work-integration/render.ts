/**
 * How the working layer draws itself.
 *
 * Geometry, not emoji, for the same reason the review tools use
 * it: a glyph that renders as a coloured square on one terminal
 * and a blank box on another is not a signal. Squares here rather
 * than the review tools' diamonds, because a tree is a place on
 * disk and a change is a thing said about one.
 */

import { displayPath } from "../../lib/ui/path.ts";

/** Glyphs for the working layer. */
export const GLYPH = {
	// Squares: a tree, which is a place. Filled is one that exists
	// and is held, hollow is one merely named.
	tree: "\u25a0",
	named: "\u25a1",

	// A snapshot is pinned rather than checked out, so it reads as
	// a point instead of an area.
	snapshot: "\u25a4",

	// State of the work inside a tree, in the same family as the tree
	// itself but smaller, since it describes what is inside one rather
	// than being one. A tree with changes in it is the one case a caller
	// must not be allowed to overlook.
	//
	// These were an open and a filled circle, which quests use for a
	// status. That made a filled circle mean both a concluded quest and a
	// tree with uncommitted work in it: good news and the one thing here
	// you must not miss, wearing the same face.
	clean: "\u25ab",
	dirty: "\u25aa",

	// A stack, borrowed from the review tools on purpose: a stack of
	// branches and a stack of changes are the same idea seen from two
	// sides, and giving them separate marks would say they are not.
	// The glyph check permits this because both domains call it a stack;
	// what it refuses is one mark meaning two different things.
	stack: "\u2261",

	// Hatched, because it is neither of the other two answers. A branch
	// whose remote is gone while trunk does not contain it is what a
	// squash merge looks like and also what losing work looks like, and
	// nothing here can tell them apart. Marking that as a refusal would
	// say the tools decided, and marking it as removable would decide
	// for the caller; a caution is not a weaker refusal.
	undecided: "\u25a8",

	// Refusals, matching the review tools so the two surfaces do
	// not disagree about what a refusal looks like.
	refused: "\u2298",
} as const;

/** One held tree, as a line. */
export function treeLine(
	held: {
		/**
		 * The tree's identity, whose `shareable` is what tells a snapshot from a
		 * worktree. This listing used to draw every held tree with the worktree mark,
		 * including the snapshots, while the answer that cut one drew it with the
		 * snapshot mark: one tree with two appearances depending on which verb was
		 * speaking. The distinction is worth the same care as `cutHere` below and for
		 * the same reason, since a snapshot is pinned and shared and a worktree has
		 * somebody's work in it.
		 */
		identity: { key: string; shareable?: boolean };
		path: string;
		providerId: string;
	},
	/**
	 * Whether it is this session's own: one it cut or took up, one whose
	 * record names this process, or one whose record names this session
	 * and no process.
	 *
	 * Said because the two cases want different care. A tree from an earlier
	 * session may have somebody's uncommitted work in it that this session knows
	 * nothing about, so it is the one to read `status` on before touching, and a
	 * listing that presents both identically is the reason nobody would.
	 */
	cutHere = true,
): string {
	const from = cutHere ? "" : " · from an earlier session";
	const mark = held.identity.shareable ? GLYPH.snapshot : GLYPH.tree;
	return `${mark} ${held.identity.key}${from}\n   ${displayPath(held.path)} · ${held.providerId}`;
}
