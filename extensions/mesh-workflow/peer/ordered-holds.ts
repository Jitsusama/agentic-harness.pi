/**
 * What keeps a session from an ordered carry, read as the carry looks
 * (ordered-carry.ts): every hold named at once, so one ask of the
 * session can clear them all.
 */

import type {
	EventBus,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import type { CarryHold } from "../../../lib/internal/carry/under-way.ts";
import { allOf } from "../../../lib/internal/session/free.ts";
import type { Board } from "../../../lib/mesh/lease.ts";
import type { OrderedCarry } from "../../../lib/mesh/steer-who.ts";
import { leasesHolding, treesHolding } from "../leases/holding.ts";
import { holdsOf } from "../moving.ts";

/** Where what holds a session is read from. */
export interface HoldsAt {
	readonly ctx: ExtensionContext | undefined;
	readonly events: EventBus | undefined;
	/** Prompts open for the person. */
	readonly prompts: number;
	readonly board: Board;
	readonly session: string;
	/** The asking carry's own hold, which holds nothing against it. */
	readonly ownCarry?: CarryHold;
	/**
	 * The carry asking: the machine it would go to, whose taking of its
	 * trees is asked, that machine's own word on it where the order held
	 * one, and who the steer claims carries it.
	 */
	readonly going?: Pick<OrderedCarry, "to" | "takes"> &
		Partial<Pick<OrderedCarry, "by" | "itself">>;
	/**
	 * Whether a window views the session's conversation now, where its
	 * host can say; the host's own word by default.
	 */
	readonly viewed?: (session: string) => boolean | undefined;
}

/**
 * What keeps a session from an ordered carry besides a run under way:
 * what would keep it from moving (moving.ts's holdsOf, its run aside),
 * the leases it holds, a rebase halted in a tree it holds, a tree the
 * room it would go to doesn't take or doesn't say it makes. A harness
 * its install left long ago isn't read here: the carry reads that
 * itself, once, at its first look, with whether anything follows the
 * install to reload the session first.
 */
export async function orderedHolds(
	at: HoldsAt,
	runEnded: boolean,
): Promise<string | undefined> {
	// Every hold at once, so one ask of the session can clear them all.
	return allOf([
		holdsOf(at.ctx, at.events, at.prompts, {
			runAside: true,
			ownCarry: at.ownCarry,
		}),
		leasesHolding(at.board, at.session, runEnded),
		...(await treesHolding(at.session, at.going)),
	]);
}
