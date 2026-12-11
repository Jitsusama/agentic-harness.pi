/**
 * A session asked by a carry to come up on what its install has now,
 * at once: what its follower answers the ask with
 * (lib/internal/reload/start-again.ts).
 *
 * The follower reloads an idle session by itself, each waiting its
 * place in a spread (follow.ts). An ordered carry can't wait that out,
 * and a session that goes on code its install left long ago may lack
 * the fix for what its carry meets
 * (lib/internal/carry/current-code.ts). So the carry asks the follower
 * to reload the session now, leaves its order for the runtime the
 * reload starts, and goes from there; where the session stays, the
 * answer says why, and the carry judges by what it read itself
 * whether the session is too far behind to go as it is.
 *
 * Only a session the carry found past that bar, or couldn't place
 * against it, is reloaded for it, which the ask says: inside it the
 * carry goes on the code it runs,
 * and a reload there would spend the turn of a machine the carry is
 * easing, and could fail a carry that was fit to go. A reload already
 * on its way is waited for all the same, whatever the ask says.
 */

import { messageOf } from "../../lib/internal/carry/message.ts";
import type {
	StartAgain,
	StartAgainAnswer,
} from "../../lib/internal/reload/start-again.ts";

/** The follower's own hands, as an ask to reload now needs them. */
export interface ReloadHands {
	/** Look for a move it missed; whether there is anything to reload for. */
	moved(): boolean;
	/** Whether a reload or a start again is on its way, whoever asked. */
	onItsWay(): boolean;
	/** Why no reload can be handed on for now, a clause of its own. */
	held(): string | undefined;
	/**
	 * Hand the reload on under the machine's turn, calling `going` once
	 * every check has passed and just before it is handed on, with no
	 * wait between; `going` throwing calls it off. Settles once it was
	 * handed on or wasn't, though a host may still be reloading then.
	 */
	handOn(going: () => void): Promise<void>;
	/** Why the last hand-over didn't go, where it said. */
	whyNot(): string | undefined;
}

const LEAVES = { leaving: true, by: "reload" } as const;

/** What answers an ask to reload the session now, through `hands`. */
export function reloadNow(hands: ReloadHands): StartAgain {
	// A carry was told the session leaves; believed while that reload is
	// on its way, so one that didn't land gives the session back, and a
	// later one of the follower's own says nothing to a carry.
	let told = false;
	const stays = (why?: string): StartAgainAnswer => ({
		leaving: false,
		...(why === undefined ? {} : { by: "reload" as const, why }),
	});
	const ask = (
		before: (() => void) | undefined,
		behind: string | undefined,
	): Promise<StartAgainAnswer> => {
		if (!hands.moved()) return Promise.resolve(stays());
		if (hands.onItsWay()) {
			before?.();
			told = true;
			return Promise.resolve(LEAVES);
		}
		// Read as inside the bar by its carry: it goes as it is.
		if (behind === undefined) return Promise.resolve(stays());
		const held = hands.held();
		if (held !== undefined) return Promise.resolve(stays(held));
		return new Promise((answer) => {
			let went = false;
			// Once, though a start again refused falls back to a reload.
			const going = () => {
				if (went) return;
				before?.();
				went = true;
				told = true;
				answer(LEAVES);
			};
			// An answer given as it went is kept: these are heard only
			// where it never did.
			hands.handOn(going).then(
				() =>
					answer(stays(hands.whyNot() ?? "its reload couldn't be handed on")),
				(error: unknown) => answer(stays(messageOf(error))),
			);
		});
	};
	return {
		async now(before, behind) {
			try {
				return await ask(before, behind);
			} catch (error) {
				// A context gone stale, or what the carry gave throwing.
				return stays(messageOf(error));
			}
		},
		leaves: () => {
			// One that landed or failed is no longer what a carry was told of.
			if (told && !hands.onItsWay()) told = false;
			return told;
		},
	};
}
