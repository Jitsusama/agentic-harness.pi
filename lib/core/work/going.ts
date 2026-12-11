/**
 * A session meeting a tree a sweep is removing: the mark the sweep leaves
 * on the tree's record, and how a session asking for the tree waits out a
 * removal that runs or finishes one that stopped. Apart from the broker,
 * which hands trees out, since this changes when removals do.
 */

import { setTimeout as sleep } from "node:timers/promises";
import type { Owner } from "../process/index.ts";
import type { HeldTree, TreeCallOptions, TreeProvider } from "./broker.ts";
import {
	TreeGoing,
	TreeHalfGone,
	type TreeMemory,
	TreeStillGoing,
} from "./memory.ts";
import type { RemovalLock } from "./sweep-lock.ts";

/** A sweep's mark on a tree it is removing. */
export interface GoingMark {
	/** When the removal began, in milliseconds since the epoch. */
	readonly at: number;
	/**
	 * The process removing it. A process rather than a conversation, since
	 * in a host the conversation a sweep runs in may close while the
	 * removal goes on.
	 */
	readonly by: Owner;
	/**
	 * The holder the mark made the record's only one: `by`'s conversation
	 * in a host, `by` itself in plain pi. Anyone else the record names
	 * since was written there by code that took no mark for a refusal, a
	 * session still in the tree, which no removal may finish under it.
	 */
	readonly holder?: Owner;
	/**
	 * When the record was last written before the mark, in milliseconds
	 * since the epoch, so a removal that fails puts back when it was last
	 * asked for, not when the sweep marked it.
	 */
	readonly asked?: number;
	/**
	 * Whom the record named before the mark made its remover its only
	 * holder: its owners, and the sessions it was cut for. Put back
	 * where the removal ends with the tree standing whole, so the tree
	 * is again the one it was, its sessions still to be told ended by.
	 */
	readonly was?: {
		readonly owners: readonly Owner[];
		readonly sessions?: readonly string[];
	};
	/**
	 * The lock the removal runs under: the sweep's own, or one a session
	 * finishing a stopped removal made. The mark stands only while that
	 * file stands, held by `by`. Left out once a removal failed, so the
	 * mark reads as stopped at once and the tree is removed again before
	 * anybody takes it up.
	 */
	readonly lock?: RemovalLock;
}

/** How long a session waits by default for a tree a sweep is removing. */
export const GOING_WAIT_MS = 15 * 60 * 1000;

/** How often a waiting session looks again, at most. */
const GOING_LOOK_MS = 1000;

/** Until when a session waits for a removal, and how long that was. */
export interface GoingWait {
	readonly until: number;
	readonly ms: number;
}

/**
 * Wait while a running sweep removes `tree`: until its record goes, comes
 * back unmarked, as a removal that failed puts it back, or the sweep that
 * marked it stops. Looked at on a clock through the record's own file
 * alone, since nothing tells a session when a sweep in another process
 * ends a removal, and reading every record each time held a host's
 * thread for seconds. Past `until` it throws {@link TreeStillGoing}; an
 * aborted `signal` ends the wait with the call. After a hold `refused`,
 * it looks once at least, so a record that reads unmarked while another
 * at its path refuses the hold can never spin the caller's loop.
 */
export async function waitWhileGoing(
	memory: TreeMemory,
	tree: HeldTree,
	wait: GoingWait,
	signal?: AbortSignal,
	refused = false,
): Promise<void> {
	const look = Math.max(1, Math.min(GOING_LOOK_MS, wait.ms / 10));
	let once = refused;
	while (once || (await memory.goingState(tree)) === "going") {
		once = false;
		if (Date.now() >= wait.until) throw new TreeStillGoing(tree.path, wait.ms);
		await sleep(look, undefined, signal === undefined ? {} : { signal });
	}
}

/**
 * Wait out or finish the removal a hold on `held` was refused for,
 * marked on a record at its path under another key: one running is
 * waited for until `wait` ends, throwing {@link TreeStillGoing} past
 * it, and one stopped is finished through the provider in `roster` that
 * cut it.
 */
export async function endTwinsRemoval(
	memory: TreeMemory,
	roster: readonly TreeProvider[],
	held: HeldTree,
	refusal: TreeGoing | TreeHalfGone,
	wait: GoingWait,
	options: TreeCallOptions | undefined,
): Promise<void> {
	const twin =
		memory
			.recall()
			.find((one) => one.path === held.path && one.going !== undefined) ?? held;
	if (refusal instanceof TreeHalfGone && twin !== held) {
		const by = roster.find((provider) => provider.id === twin.providerId);
		if (by === undefined) {
			throw new Error(
				`${twin.path} was left part-removed by a sweep that stopped, and ${twin.providerId}, which could finish removing it, isn't loaded here`,
			);
		}
		try {
			await memory.finishGoing(
				twin,
				() => by.release(twin, options),
				undefined,
				by,
			);
			return;
		} catch (finishing) {
			// Another session finishes the removal now, or holds its lock:
			// waited for as any removal is, rather than refused.
			if (!(finishing instanceof TreeGoing)) throw finishing;
		}
	}
	// Looked at once at least, so a twin that reads unmarked by now, or
	// none found, can't spin the cut.
	await waitWhileGoing(memory, twin, wait, options?.signal, true);
}
