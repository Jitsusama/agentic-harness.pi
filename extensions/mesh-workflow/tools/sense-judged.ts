/**
 * A want waiting a little for its node's word on it.
 *
 * A node judges a want at its next gathering, so its refusal came only
 * as a later wait's result, and a cell told its want was said took it
 * for taken (J181AW, 5161fc90: a World change wanted on 6 December
 * under a host the machine's table doesn't name, refused a minute on).
 * So the want's own answer waits here for the node's record of it.
 */

import type { Sensed, Tray } from "../../../lib/mesh/sensed.ts";

/** How long a want's answer waits for its node's word on it. */
const JUDGED_WITHIN_SECONDS = 45;

/** How many asks that wait makes, past records of other wants. */
const JUDGED_ASKS_MOST = 4;

/** How each host this harness reads changes under spells a unit. */
export const CHANGE_UNITS =
	"A unit is matched letter for letter against what this machine's node senses: a World change is changes/delta/shop/world/NUMBER and a GitHub one changes/github.com/OWNER/NAME/NUMBER.";

/** What the wait for a want's record runs through. */
export interface Judging {
	readonly tray: Tray;
	readonly now?: () => Date;
	/** The seconds waited; {@link JUDGED_WITHIN_SECONDS} where none is said. */
	readonly judgedWithin?: number;
}

/**
 * The node's record of the want `id`, waited for a little past the
 * read `stood`; nothing where the node says none in time or can't be
 * waited on.
 */
export async function judged(
	judging: Judging,
	id: string,
	stood: { readonly records: readonly Sensed[]; readonly last?: number },
	signal: AbortSignal | undefined,
): Promise<Sensed | undefined> {
	const now = () => (judging.now ?? (() => new Date()))().getTime();
	const own = (records: readonly Sensed[]) =>
		records.find((one) => one.want === id);
	const until = now() + (judging.judgedWithin ?? JUDGED_WITHIN_SECONDS) * 1000;
	let found = own(stood.records);
	let after = stood.last ?? 0;
	for (let asks = 0; found === undefined && asks < JUDGED_ASKS_MOST; asks++) {
		const left = Math.ceil((until - now()) / 1000);
		if (left < 1 || signal?.aborted) break;
		const changed = await judging.tray.wait(left, after, signal);
		if ("unanswered" in changed) break;
		found = own(changed.records);
		after = changed.last ?? after;
	}
	return found;
}
