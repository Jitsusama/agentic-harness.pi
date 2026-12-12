/**
 * An address a worker's session gives up because its node refused the
 * presence that named it, and offering it again: split from
 * worker-link.ts, which holds the link itself.
 */

import { isAddress } from "./address.ts";
import type { Refused } from "./worker-link.ts";

/**
 * How the node's worker socket refuses a presence naming what a live or
 * parked session answers to (mycelium's `be`, src/node/worker/mod.rs).
 */
const NAME_TAKEN =
	/^([A-Za-z0-9]{6,8}) is a session living or parked here or elsewhere, so a worker can't be it\b/;

/**
 * The address the node refused this session's presence for, since a
 * session it holds, here or on a machine this one can't see, answers to
 * it; else nothing. A lane on a room that loads a quest whose own cell
 * runs on the desktop signs with the quest's address, which the node turns
 * away, and the lane went on answering to it and reading its mail (on
 * room 276650, 3 December, fifteen of 7B68QY's messages).
 */
export function heldAwayIn(refusal: Refused): string | undefined {
	if (refusal.what !== "presence") return undefined;
	const name = NAME_TAKEN.exec(refusal.why)?.[1];
	return name === undefined || !isAddress(name)
		? undefined
		: name.toUpperCase();
}

/** How long an address given up for a refused presence waits to be offered again. */
export const OFFER_AGAIN_FIRST_MS = 60 * 1000;

/** The longest an address given up waits between offers, doubling to it. */
export const OFFER_AGAIN_MOST_MS = 15 * 60 * 1000;

/**
 * How soon after an offer the node's refusal comes when it refuses that
 * offer, in milliseconds or less; a refusal later than this came after
 * the node took the offer, of a presence said since.
 */
export const REFUSED_WITHIN_MS = 30 * 1000;

/** Offers an address given up for a refused presence to the node again. */
export interface OfferingAgain {
	/**
	 * Say `address` was given up: true where it is news, the first time
	 * or after the node took an offer of it, false where the node refused
	 * the offer just made.
	 */
	givenUp(address: string): boolean;
}

/**
 * Offer each address given up for a refused presence again, after a
 * minute and then on a doubling wait up to fifteen, through `offer`.
 * The node's refusal names the address, not the session holding it, and
 * by my reading of mycelium's `be` a presence this session left before a
 * park, or on a connection not yet closed, can turn its own new one
 * away; given up for good, the address would stay lost to the session
 * that rightly holds it (1OGSE7's round 000001 on #2740, Q). Its own
 * presence taken without the address replaces that old one, so the
 * next offer is taken, while one another session holds is refused and
 * given up again. An address the node took and later refused is news
 * again, waiting the first wait (1OGSE7's read of #2740, B).
 */
export function offeringAgain(
	offer: (address: string) => void,
	firstMs: number = OFFER_AGAIN_FIRST_MS,
	mostMs: number = OFFER_AGAIN_MOST_MS,
	now: () => number = Date.now,
): OfferingAgain {
	const waits = new Map<string, number>();
	const offered = new Map<string, number>();
	return {
		givenUp(address) {
			const was = waits.get(address);
			const at = offered.get(address);
			const news =
				was === undefined || at === undefined || now() - at > REFUSED_WITHIN_MS;
			const wait = news ? firstMs : Math.min((was ?? firstMs) * 2, mostMs);
			waits.set(address, wait);
			offered.delete(address);
			// Unreferenced, so a session ending isn't held open for it.
			setTimeout(() => {
				offered.set(address, now());
				offer(address);
			}, wait).unref();
			return news;
		},
	};
}
