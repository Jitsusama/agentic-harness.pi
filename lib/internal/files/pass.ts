/**
 * How much one pass that takes old things off the disk may take, and
 * when the next may begin.
 *
 * A store that was never aged holds years of entries on the day its
 * pass first runs, and a pass with no bound takes them all at once:
 * on 10 December a quarter of a million files removed in one go held
 * a browser's drawing up to 694 ms on the machine a person was
 * working at. So a pass stops once it has taken a set number of
 * entries or bytes, says in its stamp that it stopped full, and the
 * next is taken up an hour on rather than at the store's own
 * interval. What that costs is time: a store far past its bound
 * drains over hours or days where it went in a minute.
 *
 * The bound is on what is taken, never on what is read, so a pass
 * still lists a folder whole. And it is met, not kept under: the
 * entry that reaches it is taken whole, so a pass may run past by
 * one entry's size.
 *
 * The stamp is what tells a later start that a pass began, across
 * processes, and the pass under way is what tells it inside one,
 * since a host starts every conversation it holds together, each
 * before any has stamped.
 */

/** The most a pass takes before it stops. */
export interface PassBudget {
	readonly entries: number;
	readonly bytes: number;
}

/** The most one pass takes: small files reach the count first. */
export const PASS_MOST: PassBudget = {
	entries: 20_000,
	bytes: 256 * 1024 * 1024,
};

/** How long after a pass that stopped full, or never ended, the next waits. */
export const TAKEN_UP_AFTER_MS = 60 * 60 * 1000;

/** Whether what a pass took has reached the most it may. */
export function passFull(_took: PassBudget, _most: PassBudget): boolean {
	return false;
}

/** What a stamp says of the last pass. */
export interface PassStamp {
	readonly began: number;
	readonly ended?: number;
	readonly full?: boolean;
}

/** When the last pass began and ended, as far as the stamp says. */
export async function lastPass(_stamp: string): Promise<PassStamp | undefined> {
	return undefined;
}

/** Whether the last pass still holds the next one off at `now`. */
export function passHeldOff(
	_last: PassStamp | undefined,
	_now: number,
	_everyMs: number,
): boolean {
	return false;
}

/** Put the stamp in place of whatever stands at its name. */
export async function stampPass(_stamp: string, _said: object): Promise<void> {}

/** Run `pass` over `folder`, unless one is under way there. */
export function onePass<T>(
	_folder: string,
	pass: () => Promise<T>,
): Promise<T> {
	return pass();
}

/** The entries under `folder` and the bytes its files hold. */
export async function treeWeight(_folder: string): Promise<PassBudget> {
	return { entries: 1, bytes: 0 };
}
