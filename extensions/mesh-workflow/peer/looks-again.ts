/**
 * The looks a rollover's handing on left behind, and what its session
 * is told of them.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { HandedOn } from "../../../lib/mesh/looks/handed-on.ts";

/** The message a session is told with that looks from before its rollover stay behind. */
const LOOKS_NOT_HANDED_ON = "mesh-looks-not-handed-on";

/** The looks a handing on left behind, as the looks clock holds them. */
export interface LooksTriedAgain {
	/**
	 * Take what the start's own handing on answered, `first`, and tell
	 * the session of what it left behind.
	 */
	readonly began: (first: HandedOn | undefined) => void;
	/** A tick of the looks clock, which `stands` says is still its own. */
	readonly tick: (stands: () => boolean) => Promise<void>;
}

/**
 * What holds a start's handing on for its looks clock, and tells the
 * session through `pi` how many looks stayed behind. Nothing is said
 * of none, and a runtime that can no longer be told is not: its next
 * start tries them and tells it then.
 */
export function looksTriedAgain(
	pi: Pick<ExtensionAPI, "sendMessage">,
	_again: () => Promise<HandedOn | undefined>,
): LooksTriedAgain {
	return {
		began(first) {
			const stayed = first?.stayed ?? 0;
			if (stayed === 0) return;
			try {
				pi.sendMessage(
					{
						customType: LOOKS_NOT_HANDED_ON,
						content: `${stayed} of the looks this session pointed at before its log rolled over could not be made its own, so it can't take them back, replace them or bring them along when it is carried. They are tried again when it next starts, and no more once its log rolls over again.`,
						display: true,
					},
					{ triggerTurn: false },
				);
			} catch {
				// It can't be told, as a stale runtime can't: the looks are
				// tried at its next start all the same.
			}
		},
		async tick() {
			// Nothing is tried again at a tick.
		},
	};
}
