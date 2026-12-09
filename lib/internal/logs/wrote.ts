/**
 * What a log's line holds of the person's words and the model's: a
 * stub until the reader is written.
 */

/** The most characters of one line of theirs. */
export const LINE_LONGEST = 400;

/** Who wrote a line. */
export type Who = "person" | "model";

/** What one entry of a log holds of their words. */
export interface Written {
	/** The entry's id. */
	readonly entry: string;
	readonly who: Who;
	/** Its text, every line of it. */
	readonly text: string;
}

/** Whether a log's line, as bytes, may hold their words. */
export function mayHoldWords(_line: Buffer): boolean {
	return false;
}

/** What a log's line holds of their words, none for anything else. */
export function written(_line: string): Written | undefined {
	return undefined;
}

/** The lines of a text that say something. */
export function said(_text: string): string[] {
	return [];
}
