/**
 * When a sweep last judged each ended tree, so the next judges them in
 * turn: those never judged first, then the least recently judged. The
 * other providers' trees have one file of turns and ended sessions'
 * worktrees another.
 *
 * Judged in the order the broker lists them, every bounded run began
 * with the same trees. Those a provider keeps stay at the front, so a
 * run spent its bound judging them again and reached few behind them:
 * on 4 December runs of twenty minutes each judged about 190 of World's
 * trees, kept 175 of them as they had been the run before, took 8 to 15
 * and left 1,615 to 1,640 never judged, while sessions made about 200 a
 * day. Worktrees were asked from a start drawn by chance instead, which
 * gave each a turn only by chance: on 8 December two runs judged 199
 * and then 156 of about 300. Turns only order the judging, so whatever
 * they remember wrong costs a tree a later turn, never lets one go.
 *
 * The file is read as its neighbour is (`sweep-idle-kept.ts`), whole,
 * and trusted for no more than an order: whatever it holds, no tree
 * goes by it.
 */

import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

/**
 * The file beside the sweep's lock that keeps when each of the other
 * providers' trees was judged.
 */
export const OTHERS_JUDGED = "others-judged.json";

/** The one that keeps when each ended session's worktree was. */
export const ENDED_JUDGED = "ended-judged.json";

/** When each tree of one kind was last judged. */
export interface Turns {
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

/**
 * The times kept in `file`, or none when it can't be read whole. A time
 * ahead of `now`, as a clock set back or a file written wrong leaves,
 * is read as now: kept as it stands, its tree would go behind every
 * other until the clock caught up, which a bounded run might never
 * reach.
 */
function readTimes(file: string, now: number): Map<string, number> {
	try {
		const read: unknown = JSON.parse(readFileSync(file, "utf8"));
		if (!isTimes(read)) return new Map();
		return new Map(
			Object.entries(read).map(([path, at]) => [
				path,
				Math.min(Math.max(at, 0), now),
			]),
		);
	} catch {
		// None yet, or torn: the trees go in the order given, as before.
		return new Map();
	}
}

/** The turns kept in `file`, as read at `now`, in ms since the epoch. */
export function turnsAt(file: string, now: number = Date.now()): Turns {
	const times = readTimes(file, now);
	return {
		inTurn(trees) {
			// A stable sort, so trees never judged keep the order given.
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

/**
 * The file beside the sweep's lock that keeps which of the two shares
 * of ended trees went first in the run before.
 */
export const SHARE_LED = "share-led.json";

/** One of the two shares of ended trees a bounded run judges. */
export type Share = "ended" | "others";

/**
 * Which share goes first in the run that reads `file`: the one that
 * didn't in the run before. Where nothing readable says which that
 * was, the ended worktrees do, as in every run before shares took
 * turns. It orders the judging and no more, as the turns above do.
 */
export function leadingShare(file: string): Share {
	try {
		const read: unknown = JSON.parse(readFileSync(file, "utf8"));
		const led =
			typeof read === "object" && read !== null && "led" in read
				? read.led
				: undefined;
		return led === "ended" ? "others" : "ended";
	} catch {
		// None yet, or torn.
		return "ended";
	}
}

/**
 * Write that `led` went first. A write that fails costs a turn and no
 * more, and answers why, so its run can say that the turns stand
 * still: the file as it stood names the same leader to the next run.
 */
export function rememberLed(file: string, led: Share): string | undefined {
	// One name serves, as only the sweep holding the lock writes.
	const next = `${file}.writing`;
	try {
		writeFileSync(next, JSON.stringify({ led }));
		renameSync(next, file);
		return undefined;
	} catch (error) {
		try {
			rmSync(next, { force: true });
		} catch {
			// A folder standing at that name, say: nothing here removes it,
			// and the run goes on, saying its turn went unwritten.
		}
		return error instanceof Error ? error.message : String(error);
	}
}
