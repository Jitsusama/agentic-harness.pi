/**
 * A session's own reload that was handed on and never ran is let go, so
 * the follower asks for it again (follow.ts).
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { reloadSlot } from "../../lib/internal/reload/slot.ts";

/**
 * How long the session's own reload may wait, handed to the command and
 * with no reload under way, before it is asked again. Nine sessions on
 * 29 October heard the install move and never reloaded, silently.
 */
export const HELD_MS = 10 * 60_000;

/** The entry that says why the session's own reload was held. */
export const HELD_ENTRY = "reload-held";

/**
 * What lets go of the session's own reload once it has waited past
 * {@link HELD_MS} with none under way, so it is asked again, and says
 * once why it was held; it answers whether it let go. One under way is
 * left alone: two reloads that overlap leave a runtime that never goes
 * stale.
 */
export function lettingGoOfHeld(
	pi: Pick<ExtensionAPI, "appendEntry">,
): () => boolean {
	let noted = false;
	return () => {
		const slot = reloadSlot();
		const since = slot.dispatchedAt;
		if (slot.request?.by !== "self" || since === undefined) return false;
		const heldMs = Date.now() - since;
		if (heldMs < HELD_MS) return false;
		const stuck = slot.performing === true || slot.reloading === true;
		if (!noted) {
			noted = true;
			try {
				pi.appendEntry(HELD_ENTRY, {
					heldMs,
					dispatched: slot.dispatched === true,
					performing: slot.performing === true,
					reloading: slot.reloading === true,
					at: new Date().toISOString(),
				});
			} catch {
				// A stale runtime has no log to write to.
			}
		}
		if (stuck) return false;
		slot.request = undefined;
		slot.dispatched = false;
		slot.dispatchedAt = undefined;
		return true;
	};
}
