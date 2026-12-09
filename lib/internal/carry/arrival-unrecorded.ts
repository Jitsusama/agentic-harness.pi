/**
 * The trees a session's arrival put in place that the work tool's
 * records don't name it on, with no word of that in what it said.
 */

/** The message a session is told of such trees with, as its log keeps it. */
export const UNRECORDED_TOLD = "carry-unrecorded-trees";

/** One arrival's trees that no record names its session on. */
export interface Unrecorded {
	/** When it arrived, as its record says. */
	readonly at: string;
	/** Each such tree's place. */
	readonly trees: readonly string[];
}

/** The arrivals a session's log shows it was told of already. */
export function toldIn(_entries: readonly unknown[]): ReadonlySet<string> {
	return new Set();
}

/** Each arrival of `session` recorded under `workspaces` with such trees. */
export function unrecordedOf(
	_workspaces: string,
	_session: string,
	_heldNow: (path: string) => boolean,
	_told: ReadonlySet<string> = new Set(),
): readonly Unrecorded[] {
	return [];
}

/** What `session` is told of the trees `found`. */
export function unrecordedSaid(
	_session: string,
	_found: readonly Unrecorded[],
): string {
	return "";
}
