/**
 * A want waiting a little for its node's word on it.
 *
 * A node judges a want at its next gathering, so its refusal came only
 * as a later wait's result, and a cell told its want was said took it
 * for taken (J181AW, 5161fc90: a World change wanted on 6 December
 * under a host the machine's table doesn't name, refused a minute on).
 * So the want's own answer waits here for the node's record of it.
 */

import { setTimeout as delay } from "node:timers/promises";
import type { Sensed, Tray } from "../../../lib/mesh/sensed.ts";

/** How long a want's answer waits for its node's word on it. */
const JUDGED_WITHIN_SECONDS = 45;

/**
 * The most asks that wait makes. Records of the cell's other wants and
 * of its watches move as often as what they name does, and each ends
 * an ask, so it is the time that bounds the wait; this bounds a tray
 * that keeps answering whatever the clock says.
 */
const JUDGED_ASKS_MOST = 64;

/** How long a wait leaves a node that can't wait before it reads again. */
export const READ_AGAIN_MS = 15_000;

/** How each host this harness reads changes under spells a unit. */
export const CHANGE_UNITS =
	"A unit is matched letter for letter against what this machine's node senses: a World change is changes/delta/shop/world/NUMBER and a GitHub one changes/github.com/OWNER/NAME/NUMBER.";

/** Let `ms` pass, or less once `signal` fires. */
export const letPass = (ms: number, signal: AbortSignal): Promise<void> =>
	delay(ms, undefined, { signal, ref: false }).catch(() => {
		// Stopped by its signal, which whoever paused reads for itself next.
	});

/** What the wait for a want's record runs through. */
export interface Judging {
	readonly tray: Tray;
	readonly now?: () => Date;
	/** Let `ms` pass, or less once `signal` fires; a test passes none. */
	readonly pause?: (ms: number, signal: AbortSignal) => Promise<void>;
	/** The seconds waited; {@link JUDGED_WITHIN_SECONDS} where none is said. */
	readonly judgedWithin?: number;
}

/** What the wait for a want's record came to. */
export interface Judged {
	/** The node's record of the want, where it said one in time. */
	readonly record?: Sensed;
	/**
	 * Why the node's word wasn't waited for, where a wait or a read in
	 * its place failed; none where the time passed or the call stopped.
	 */
	readonly unwaited?: string;
}

/**
 * The node's record of the want `id`, waited for a little past the
 * read `stood`. A node that keeps the tray and can't wait on it is
 * read in the wait's place, a quarter minute apart, as a wait is.
 */
export async function judged(
	judging: Judging,
	id: string,
	stood: { readonly records: readonly Sensed[]; readonly last?: number },
	signal: AbortSignal | undefined,
): Promise<Judged> {
	const now = () => (judging.now ?? (() => new Date()))().getTime();
	const own = (records: readonly Sensed[]) =>
		records.find((one) => one.want === id);
	const within = judging.judgedWithin ?? JUDGED_WITHIN_SECONDS;
	const until = now() + within * 1000;
	const left = () => Math.ceil((until - now()) / 1000);
	let found = own(stood.records);
	let after = stood.last ?? 0;
	for (let asks = 0; found === undefined && asks < JUDGED_ASKS_MOST; asks++) {
		if (left() < 1 || signal?.aborted) break;
		const changed = await judging.tray.wait(left(), after, signal);
		if (signal?.aborted) break;
		if ("unanswered" in changed) {
			if (!changed.noTray) return { unwaited: changed.unanswered };
			// The read before this answered, so the node keeps the tray.
			return byReading(judging, own, left, signal);
		}
		found = own(changed.records);
		// Nothing printed is the time passing, and no higher number is a
		// tray that can't be waited on as it stands.
		if (changed.last === undefined || changed.last <= after) break;
		after = changed.last;
	}
	return found === undefined ? {} : { record: found };
}

/** The same wait, made by reading the tray whole a quarter minute apart. */
async function byReading(
	judging: Judging,
	own: (records: readonly Sensed[]) => Sensed | undefined,
	left: () => number,
	signal: AbortSignal | undefined,
): Promise<Judged> {
	const pause = judging.pause ?? letPass;
	const stop = signal ?? new AbortController().signal;
	// As many reads as the time left holds, counted once, so a clock
	// that stood still could not keep it reading.
	const most = Math.ceil((left() * 1000) / READ_AGAIN_MS);
	for (let reads = 0; reads < most; reads++) {
		await pause(Math.max(0, Math.min(READ_AGAIN_MS, left() * 1000)), stop);
		if (stop.aborted) break;
		const read = await judging.tray.read(undefined, stop);
		if (stop.aborted) break;
		if ("unanswered" in read) return { unwaited: read.unanswered };
		const found = own(read.records);
		if (found !== undefined) return { record: found };
	}
	return {};
}
