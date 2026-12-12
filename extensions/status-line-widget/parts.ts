/**
 * The line's fields as parts a window that frames the session can lay
 * out itself. Not built yet: the tests beside this say what it is to
 * do.
 */

import type { SaidFooter } from "../../lib/internal/session/footer.ts";
import type { Facts } from "./layout.ts";

/** Each field's rank; the greatest gives way first. */
export const RANK = {
	place: 0,
	meter: 0,
	operation: 0,
	branch: 0,
	panel: 0,
	mark: 0,
	model: 0,
	thinking: 0,
	total: 0,
	words: 0,
} as const;

/** The line's two sides as parts. */
export function parts(_facts: Facts): Pick<SaidFooter, "left" | "right"> {
	return { left: [], right: [] };
}

/** How long after one saying the next waits, in milliseconds. */
export const SAY_EVERY_MS = 5_000;

/** Runs `run` once `afterMs` have passed; the answer takes that back. */
export type Later = (afterMs: number, run: () => void) => () => void;

/** What says a value as it changes, no oftener than it should. */
export interface Paced<T> {
	offer(value: T): void;
	stop(): void;
}

/** Say each value offered that differs from the last said, paced. */
export function paced<T>(
	_say: (value: T) => void,
	_now: () => number,
	_later: Later,
	_everyMs = SAY_EVERY_MS,
): Paced<T> {
	return { offer() {}, stop() {} };
}
