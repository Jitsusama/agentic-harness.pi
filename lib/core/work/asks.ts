/**
 * What a session's asks have made of each tree it holds, since the
 * tree was last cut.
 *
 * A session reaches a tree by more than one road: a tool asks for it,
 * a change attached to it sends readers there by path, and whatever
 * gives a tree back by itself, as a review round does at its end, must
 * know whether another road took the tree up meanwhile. The record on
 * disk dates each ask, but two asks may share a millisecond and another
 * session's ask dates it too, so the session counts its own.
 *
 * The count is the session's, not one broker's. A session's broker is
 * made again when the session starts again in its process, while a
 * round begun before reads on and gives back through the older one, so
 * a count kept by each would let that round take a tree the newer was
 * asked for. What is counted is kept plain ({@link AskTally}) by
 * whoever keeps the session's state, and each broker counts into it.
 *
 * Giving a tree back by itself is judged and marked in one step with
 * nothing awaited between ({@link AskCount.leave}), and then takes the
 * tree's turn among its cuts: an ask made a moment later waits for the
 * tree to go and cuts it afresh, where it was once handed a tree on
 * its way out. Each cutting of a tree has a number of its own, so a
 * tree that went and was cut again by another road is never mistaken
 * for the one a reader counted.
 */

import type { ReleaseOutcome, TreeBroker, TreeCallOptions } from "./broker.ts";
import { inTurn } from "./in-turn.ts";
import { treeIdentity } from "./tree.ts";

/** What a session's asks made of one tree. */
export interface TreeAsks {
	/**
	 * Which cutting of the tree is counted: another number once the
	 * tree was given back or went, and 0 where nothing is counted.
	 */
	readonly life: number;
	/**
	 * How many of the session's asks the tree answered since it was
	 * last cut: each time it was handed out, and each dated use.
	 */
	readonly answered: number;
	/** Whether one of those asks cut it, rather than taking up one that stood. */
	readonly cut: boolean;
	/** How many asks of the session, for any tree, are under way now. */
	readonly underWay: number;
}

/** What one asker made of a tree: how many asks, and of which cutting. */
export interface AsksMade {
	readonly life: number;
	readonly asks: number;
}

/**
 * A session's count as it is kept: plain, so it outlives the broker,
 * and the copy of this module, that counted into it.
 */
export interface AskTally {
	/** Each counted tree, by its path. */
	readonly trees: Map<string, { life: number; answered: number; cut: boolean }>;
	/** Each tree being given back by itself, and what settles once it has gone or stayed. */
	readonly leaving: Map<string, { gone: Promise<void>; done: () => void }>;
	/** The turns the cuts and give-backs of each tree take, by its key. */
	readonly turns: Map<string, Promise<unknown>>;
	underWay: number;
	lives: number;
}

/** A tally that has seen no ask. */
export function emptyAskTally(): AskTally {
	return {
		trees: new Map(),
		leaving: new Map(),
		turns: new Map(),
		underWay: 0,
		lives: 0,
	};
}

/** A session's count of its own asks. */
export interface AskCount {
	/** An ask began, and may yet be handed any tree. */
	begun(): void;
	/** An ask ended, handed a tree or not. */
	ended(): void;
	/** The tree at `path` answered an ask, which cut it or took it up. */
	answered(path: string, cut: boolean): void;
	/** The tree at `path` was given back or went, so its next cutting is counted anew. */
	forget(path: string): void;
	/** What the asks so far made of the tree at `path`. */
	of(path: string): TreeAsks;
	/**
	 * Whether the tree at `path` may be given back by an asker that
	 * made `by` of it, marking it leaving where so, in one step: an ask
	 * cut it, every ask this cutting answered was the asker's, none is
	 * under way, and it isn't leaving already.
	 */
	leave(path: string, by: AsksMade): boolean;
	/** The tree at `path` has gone, or stayed after all: whoever waited goes on. */
	left(path: string): void;
	/** What settles once the tree at `path` has left, while it is leaving. */
	leaving(path: string): Promise<void> | undefined;
	/** The turns the cuts and give-backs of each tree take, by its key. */
	readonly turns: Map<string, Promise<unknown>>;
}

/**
 * A count into `tally`, or into one that has seen no ask.
 *
 * `stands` says whether the session's asks are still made to this
 * tally. Where its keeper lets the tally go and a later life of the
 * session counts apart, this count can't see who took a tree up
 * since, so it lets none leave: a tree kept too long is today's
 * cost, and one taken from under a reader is a loss.
 */
export function createAskCount(
	tally: AskTally = emptyAskTally(),
	stands: () => boolean = () => true,
): AskCount {
	return {
		turns: tally.turns,
		begun() {
			tally.underWay += 1;
		},
		ended() {
			tally.underWay -= 1;
		},
		answered(path, cut) {
			const was = tally.trees.get(path);
			if (was === undefined) {
				tally.lives += 1;
				tally.trees.set(path, { life: tally.lives, answered: 1, cut });
				return;
			}
			was.answered += 1;
			was.cut ||= cut;
		},
		forget(path) {
			tally.trees.delete(path);
		},
		of: (path) => ({
			...(tally.trees.get(path) ?? { life: 0, answered: 0, cut: false }),
			underWay: tally.underWay,
		}),
		leave(path, by) {
			if (!stands()) return false;
			const said = tally.trees.get(path);
			if (said === undefined || !said.cut || tally.leaving.has(path)) {
				return false;
			}
			if (said.life !== by.life || said.answered !== by.asks) return false;
			if (tally.underWay > 0) return false;
			let done: () => void = () => {};
			const gone = new Promise<void>((resolve) => {
				done = resolve;
			});
			tally.leaving.set(path, { gone, done });
			return true;
		},
		left(path) {
			const mark = tally.leaving.get(path);
			tally.leaving.delete(path);
			mark?.done();
		},
		leaving: (path) => tally.leaving.get(path)?.gone,
	};
}

/**
 * Give back the tree at `path` where the session's asks made of it
 * only what `by` says, judged and marked in one step, so an ask made
 * from then on waits for it to go. Answers nothing where it stays.
 */
export type ReleaseIfOnly = (
	path: string,
	by: AsksMade,
	options?: TreeCallOptions,
) => Promise<ReleaseOutcome | undefined>;

/** A broker before its asks are counted from the ask and take turns. */
export type UncountedBroker = Omit<TreeBroker, "releaseIfOnly">;

/**
 * `plain` with its asks counted into `count` from the moment each is
 * made, and what gives a tree back by itself judged against them.
 */
export function countedAsks(
	plain: UncountedBroker,
	count: AskCount,
): TreeBroker {
	return {
		...plain,
		// Cuts of one tree take turns. Two at once both miss the tree the
		// other is making, both ask the provider for it, and both hold it,
		// so the session lists one directory twice and a release of either
		// copy pulls it out from under the other. After its turn a second
		// call finds the first's tree and reuses it.
		//
		// Counted from the ask, not from its turn: one waiting its turn is
		// as sure to be handed a tree as one a provider is cutting for.
		ensure: async (request, options) => {
			count.begun();
			try {
				return await inTurn(
					count.turns,
					treeIdentity(request).key,
					options?.signal,
					() => plain.ensure(request, options),
				);
			} finally {
				count.ended();
			}
		},

		// A dated use is an ask, under way from here: its count is written
		// only after its record is, and a tree judged in between would go
		// from under it. One made as the tree leaves waits for it to go.
		used: async (held, how) => {
			let waited = false;
			for (
				let going = count.leaving(held.path);
				going !== undefined;
				going = count.leaving(held.path)
			) {
				waited = true;
				await going;
			}
			count.begun();
			try {
				const went =
					waited && !plain.held().some((tree) => tree.path === held.path);
				return went ? false : await plain.used(held, how);
			} finally {
				count.ended();
			}
		},

		// Judged and marked with nothing awaited between, then given back
		// in the tree's turn among its cuts, so an ask made from here on
		// waits for the tree to go rather than being handed it.
		releaseIfOnly: async (path, by, options) => {
			const held = plain.held().find((tree) => tree.path === path);
			if (held === undefined || !count.leave(path, by)) return undefined;
			try {
				return await inTurn<ReleaseOutcome>(
					count.turns,
					held.identity.key,
					undefined,
					() => plain.release(held, options),
				);
			} finally {
				count.left(path);
			}
		},
	};
}
