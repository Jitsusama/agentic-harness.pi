/**
 * What a room's session was last told of the groups its node doesn't
 * count, kept with the telling in the session's log.
 *
 * The worker link tells the session only when the words differ from
 * the last it was told (lib/mesh/worker-uncounted.ts), and held that in
 * memory alone: every reload, and every start of a session resumed,
 * told the whole list again. A lane in a checkout is always in its
 * repository's group, which a room's node never counts, so each such
 * lane would have been told at each start. The telling's own entry now
 * carries its words, and the next start reads them back.
 */

import { isRecord } from "../../lib/internal/record.ts";
import { UNCOUNTED_NO_MORE } from "../../lib/mesh/worker-uncounted.ts";
import { WORKER_REFUSED } from "./delivery.ts";

/** A session's log entry, as far as this reads one. */
interface Entry {
	readonly type?: unknown;
	readonly customType?: unknown;
	readonly details?: unknown;
}

/**
 * The entry that tells the session `words`, or that a reply names no
 * group any more where there are none: shown without a turn, as a
 * refusal is, and carrying the words for the next start to read.
 */
export function uncountedTelling(words: string | undefined) {
	return {
		customType: WORKER_REFUSED,
		content: words ?? UNCOUNTED_NO_MORE,
		display: true,
		details: { uncounted: words ?? "" },
	};
}

/**
 * The words these entries last told the session of groups its node
 * doesn't count: none where it was told nothing, or last that a reply
 * names none any more.
 */
export function uncountedToldIn(entries: readonly Entry[]): string | undefined {
	for (let at = entries.length - 1; at >= 0; at -= 1) {
		const entry = entries[at];
		if (
			entry?.type !== "custom_message" ||
			entry.customType !== WORKER_REFUSED ||
			!isRecord(entry.details) ||
			typeof entry.details.uncounted !== "string"
		) {
			continue;
		}
		return entry.details.uncounted === "" ? undefined : entry.details.uncounted;
	}
	return undefined;
}
