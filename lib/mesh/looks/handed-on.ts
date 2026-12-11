/**
 * The looks a session pointed at, handed on to the session a rollover
 * made of it.
 */

/** When the log `branch` is of rolled over, or no time. */
export function rolledAt(_branch: readonly unknown[]): number {
	return Number.NaN;
}

/** Hand the looks `from` pointed at on to `to`; answers how many. */
export async function handLooksOn(
	_dir: string,
	_from: string,
	_to: string,
	_rolledAt: number,
): Promise<number> {
	return await Promise.resolve(0);
}
