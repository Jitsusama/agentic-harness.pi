/**
 * The count of the person's lines in a span, said in plain words for
 * a session that asked: how many, to which sessions and when, where
 * the record begins and ends, and what of it could not be read.
 */

import type { OwnLinesCounted } from "./own-lines-count.ts";

/** What `counted` holds of the span from `from` to `to`, in words. */
export function ownLinesCountedText(
	_counted: OwnLinesCounted,
	_from: number,
	_to: number,
): string {
	return "";
}
