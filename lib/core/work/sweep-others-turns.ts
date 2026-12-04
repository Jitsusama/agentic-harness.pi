/**
 * When a sweep last judged each of the other providers' ended trees, so
 * the next judges them in turn: those never judged first, then the
 * least recently judged.
 *
 * Judged in the order the broker lists them, every bounded run began
 * with the same trees. Those a provider keeps stay at the front, so a
 * run spent its bound judging them again and reached few behind them:
 * on 4 December runs of twenty minutes each judged about 190 of World's
 * trees, kept 175 of them as they had been the run before, took 8 to 15
 * and left 1,615 to 1,640 never judged, while sessions made about 200 a
 * day. Turns only order the judging, so whatever they remember wrong
 * costs a tree a later turn, never lets one go.
 */

import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

/** The file beside the sweep's lock that keeps when each tree was judged. */
export const OTHERS_JUDGED = "others-judged.json";

/** When each of the other providers' trees was last judged. */
export interface OthersTurns {
	/** `trees` in turn: never judged first, then least recently judged. */
	inTurn<T extends { path: string }>(trees: readonly T[]): T[];
	/** Remember `path` judged at `at`, in ms since the epoch. */
	judged(path: string, at: number): void;
	/**
	 * Write what is remembered of `standing` alone, so trees taken are
	 * forgotten; a write that fails costs only the order.
	 */
	save(standing: readonly string[]): void;
}

/** Whether `value` is a map of paths to times. */
function isTimes(value: unknown): value is Record<string, number> {
	return (
		typeof value === "object" &&
		value !== null &&
		!Array.isArray(value) &&
		Object.values(value).every((one) => typeof one === "number")
	);
}

/** The times kept in `file`, or none when it can't be read whole. */
function readTimes(file: string): Map<string, number> {
	try {
		const read: unknown = JSON.parse(readFileSync(file, "utf8"));
		return new Map(isTimes(read) ? Object.entries(read) : []);
	} catch {
		// None yet, or torn: the trees go in the broker's order, as before.
		return new Map();
	}
}

/** The turns kept in `file`. */
export function othersTurnsAt(file: string): OthersTurns {
	const times = readTimes(file);
	return {
		inTurn(trees) {
			// A stable sort, so trees never judged keep the broker's order.
			return [...trees].sort(
				(a, b) => (times.get(a.path) ?? 0) - (times.get(b.path) ?? 0),
			);
		},
		judged(path, at) {
			times.set(path, at);
		},
		save(standing) {
			const kept = Object.fromEntries(
				standing.flatMap((path) => {
					const at = times.get(path);
					return at === undefined ? [] : [[path, at]];
				}),
			);
			// One name serves, as only the sweep holding the lock writes.
			const next = `${file}.writing`;
			try {
				writeFileSync(next, JSON.stringify(kept));
				renameSync(next, file);
			} catch {
				rmSync(next, { force: true });
			}
		},
	};
}
