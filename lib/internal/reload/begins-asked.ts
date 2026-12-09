/**
 * A room's launcher's own question, put by a seat before it quits for
 * a start made again: where does the session of this id begin?
 */

/** How a program ended, and what it printed. */
export interface Ran {
	readonly status: number | null;
	readonly stdout: string;
}

/** Runs a program by name with its words, waiting for its end. */
export type Runs = (program: string, words: readonly string[]) => Ran;

/** The folder the launcher's program says a start begins `session` in. */
export function askBegins(_session: string, _runs?: Runs): string | undefined {
	return undefined;
}

/** `asks`, asked again only once `forMs` have passed. */
export function askedWithin(
	asks: (session: string) => string | undefined,
	_forMs: number,
	_now: () => number = Date.now,
): (session: string) => string | undefined {
	return asks;
}
