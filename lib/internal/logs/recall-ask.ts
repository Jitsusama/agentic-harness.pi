/**
 * A recall as a reader is handed it: a stub until the reader is
 * written.
 */

/** One session an ask names, and the words it is searched for. */
export interface Sought {
	readonly id: string;
	/** The words a line found holds every one of, in lower case. */
	readonly all: readonly string[];
	/** The words a line found holds one of, in lower case. */
	readonly any: readonly string[];
}

/** A recall within what one ask may hold. */
export interface RecallAsk {
	readonly sessions: readonly Sought[];
	/** The most lines it asks of each session. */
	readonly most: number;
	/** How long its asker waits for the answer, in milliseconds. */
	readonly within: number;
}

/** The recall `said` asks, or why it is none. */
export function recallAsk(_said: unknown): RecallAsk | { refused: string } {
	return { refused: "not written yet" };
}
