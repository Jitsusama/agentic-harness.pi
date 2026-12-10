/**
 * What one process's asks have made of each tree it holds, since the
 * tree was last given back.
 *
 * A session reaches a tree by more than one road: a tool asks for it,
 * a change attached to it sends readers there by path, and whatever
 * gives a tree back by itself, as a review round does at its end, must
 * know whether another road took the tree up meanwhile. The record on
 * disk dates each ask, but two asks may share a millisecond and another
 * session's ask dates it too, so the broker counts its own.
 */

/** What a process's asks made of one tree. */
export interface TreeAsks {
	/**
	 * How many of this process's asks the tree answered since it was
	 * last given back: each time it was handed out, and each dated use.
	 */
	readonly answered: number;
	/** Whether one of those asks cut it, rather than taking up one that stood. */
	readonly cut: boolean;
	/** How many asks of this process, for any tree, are under way now. */
	readonly underWay: number;
}

/** A broker's count of its own asks. */
export interface AskCount {
	/** An ask began, and may yet be handed any tree. */
	begun(): void;
	/** An ask ended, handed a tree or not. */
	ended(): void;
	/** The tree at `path` answered an ask, which cut it or took it up. */
	answered(path: string, cut: boolean): void;
	/** The tree at `path` was given back or went, so its count starts again. */
	forget(path: string): void;
	/** What the asks so far made of the tree at `path`. */
	of(path: string): TreeAsks;
}

/** A count that has seen no ask. */
export function createAskCount(): AskCount {
	const answered = new Map<string, { answered: number; cut: boolean }>();
	let underWay = 0;
	return {
		begun() {
			underWay += 1;
		},
		ended() {
			underWay -= 1;
		},
		answered(path, cut) {
			const was = answered.get(path);
			answered.set(path, {
				answered: (was?.answered ?? 0) + 1,
				cut: cut || (was?.cut ?? false),
			});
		},
		forget(path) {
			answered.delete(path);
		},
		of: (path) => ({
			...(answered.get(path) ?? { answered: 0, cut: false }),
			underWay,
		}),
	};
}
