/**
 * Stored payloads nothing has stored or asked about in a long
 * while, taken off the disk.
 */

/** What a pass over the stored payloads needs. */
export interface ResultAging {
	/** The folder every session's payload folder stands in. */
	root: string;
	/** How long since its last store or query a payload is kept. */
	olderThanMs: number;
	/** The least time between two passes, whoever starts them. */
	everyMs: number;
	/** The clock, for a test to move. */
	now?: () => number;
}

/** What a pass took. */
export interface AgedResults {
	/** Session folders it read. */
	folders: number;
	/** Payloads it removed. */
	payloads: number;
	/** The bytes those held. */
	bytes: number;
}

/** Remove every session's payloads past the bound: not written yet. */
export async function ageStoredResults(
	_opts: ResultAging,
): Promise<AgedResults | undefined> {
	return undefined;
}
