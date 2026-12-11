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
import { nodeMachine, type OrderedCarry } from "../../../lib/mesh/steer-who.ts";
import { leasesHolding, treesHolding } from "../leases/holding.ts";
import { holdsOf } from "../moving.ts";
import { hostViews } from "../screen.ts";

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
 * What a window open on the conversation holds a carry by.
 *
 * Its value: a carry a machine's node chose, to ease that machine, takes
 * no conversation from under a window the person has open on it as the
 * carry looks. Who chose it is the steer's own word, which whatever
 * writes the session's inbox can write, so this binds an honest node and
 * is no guard against one that names another. A window joined after the
 * last look is carried from under.
 * The node can't tell by itself, since a hosted conversation's windows
 * join through its host, and what a presence says of its screen can be
 * a minute old. It holds only a carry a node chose: one the session
 * asked of itself, or an orchestrator ordered, is somebody's own asking
 * and goes as it did. Where the host can't say, nothing is held.
 */
const VIEWED =
	"a window is open on it, and a carry its node chose leaves a conversation the person has open where it is";

/** The hold a window open on `at`'s conversation puts on the carry asking. */
function windowHolding(at: HoldsAt): string | undefined {
	const by = at.going?.by;
	if (by === undefined || at.going?.itself) return undefined;
	if (nodeMachine(by) === undefined) return undefined;
	try {
		return (at.viewed ?? hostViews)(at.session) === true ? VIEWED : undefined;
	} catch {
		// A word on windows that can't be asked holds nothing.
		return undefined;
	}
}

/**
 * What keeps a session from an ordered carry besides a run under way:
 * what would keep it from moving (moving.ts's holdsOf, its run aside),
 * a window open on it where a node chose the carry, the leases it
 * holds, a rebase halted in a tree it holds, a tree the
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
		windowHolding(at),
		leasesHolding(at.board, at.session, runEnded),
		...(await treesHolding(at.session, at.going)),
	]);
}
