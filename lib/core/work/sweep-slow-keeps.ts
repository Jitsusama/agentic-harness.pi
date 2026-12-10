/**
 * What a sweep remembers of another provider's ended tree it kept
 * after a slow judging.
 *
 * A provider judges its tree by reading it, and on a large checkout
 * that read can run out its own clock: at one machine on 10 December
 * a run gave these trees a minute, one tree's status spent all of it,
 * the tree was kept for the read running out, and the next run to
 * reach it would have read the minute again, for good. So a keep whose
 * judging took {@link SLOW_JUDGING_MS} or more is remembered beside
 * the lock at what the tree read as then, and the tree is asked
 * nothing while it reads the same, for {@link SLOW_KEEP_LASTS_MS} at
 * most. That is a day where other verdicts last a week: a slow keep
 * is often a read that ran out, which says nothing of the tree, and
 * what it rests on moves by none of what would make the tree spent.
 *
 * Only a keep is remembered, so the memory can keep a tree and never
 * take one: a tree its provider would since call spent waits until
 * its memory lapses or it moves. What it rests on leaves out the
 * index, which a status rewrites with no work done, the judging's
 * own among them. A quick judging is asked every run,
 * as one that asks a few refs a run moves only by being asked; and a
 * judging that threw is asked again, as a provider whose tools were
 * out of reach may reach them next run.
 */

import { treeMovedAt } from "./in-use.ts";
import type { IdleVerdicts } from "./sweep-idle-kept.ts";

/** The file beside the sweep's lock that keeps them. */
export const OTHERS_KEPT = "others-kept.json";

/** How long a judging takes before its keep is remembered. */
export const SLOW_JUDGING_MS = 20 * 1000;

/** How long a slow keep stands before its tree is asked again. */
export const SLOW_KEEP_LASTS_MS = 24 * 60 * 60 * 1000;

/** A tree a sweep may pass over on a slow keep. */
export interface MaybeKept {
	/** Its folder. */
	path: string;
	/**
	 * When it was last used, by its record and its last ask alone: the
	 * index is no sign here. Not finite where that can't be dated.
	 */
	usedAt: number;
	/** The provider that judges it. */
	providerId: string;
}

/** The memory of slow keeps, and the clock a judging is timed by. */
export interface SlowKeeps {
	/** The verdicts, each a keep at the stamp its tree read as. */
	verdicts: IdleVerdicts;
	/** Awake time, in milliseconds. */
	awake: () => number;
	/** Hears each tree passed over unasked, and why it was kept. */
	passed?: (tree: MaybeKept, why: string) => void;
}

/**
 * What a slow keep of the tree at `path` rests on: when it was last
 * used, as its record and its last ask say, and when it last moved.
 * Nothing for a tree whose use can't be dated, which is asked every
 * run.
 */
function restsOn({ path, usedAt }: MaybeKept): string | undefined {
	if (!Number.isFinite(usedAt)) return undefined;
	return JSON.stringify([usedAt, treeMovedAt(path)]);
}

/**
 * Why `tree` is kept: what an
 * earlier sweep remembered of a slow judging, where the tree reads
 * the same, and otherwise what `ask` says now, remembered in its turn
 * where it kept the tree and was slow. With no `keeps`, what `ask`
 * says. What `ask` throws is thrown, and nothing is remembered of it.
 */
export async function keptBeforeOrAsked(
	keeps: SlowKeeps | undefined,
	tree: MaybeKept,
	ask: () => Promise<string | undefined>,
): Promise<string | undefined> {
	if (keeps === undefined) return ask();
	// Read before the asking, so a tree that moves while it is judged
	// is remembered as it was, and asked again.
	const { path } = tree;
	const stamp = restsOn(tree);
	const before = keeps.verdicts.whyKept(path);
	if (
		stamp !== undefined &&
		before !== undefined &&
		keeps.verdicts.stands(path, stamp)
	) {
		keeps.passed?.(tree, before);
		return before;
	}
	const began = keeps.awake();
	const why = await ask();
	if (
		stamp !== undefined &&
		why !== undefined &&
		keeps.awake() - began >= SLOW_JUDGING_MS
	) {
		keeps.verdicts.kept(path, stamp, why);
	}
	return why;
}
