/**
 * Whether two readings of a quest's notes say the same: a file is
 * written anew only where its notes changed, and a write is taken
 * for good only where the store still held the facts it was made
 * from once it was done (shared-notes.ts).
 */

import type { Fact } from "../../memory/index.ts";
import type { CarriedNote } from "./notes.ts";

/** Whether two lists hold the same notes in the same order. */
export function sameNotes(
	one: readonly CarriedNote[],
	other: readonly CarriedNote[],
): boolean {
	if (one.length !== other.length) return false;
	return one.every((note, at) => {
		const beside = other[at];
		return (
			beside !== undefined &&
			note.text === beside.text &&
			note.source === beside.source &&
			note.tags.length === beside.tags.length &&
			note.tags.every((tag, index) => tag === beside.tags[index])
		);
	});
}

/** Whether two looks at the store saw the same facts saying the same. */
export function sameFacts(
	one: readonly Fact[],
	other: readonly Fact[],
): boolean {
	return (
		sameIds(
			one.map((fact) => fact.id),
			other.map((fact) => fact.id),
		) && sameNotes(one, other)
	);
}

/** Whether two lists hold the same ids in the same order. */
export function sameIds(
	one: readonly number[],
	other: readonly number[],
): boolean {
	return one.length === other.length && one.every((id, at) => id === other[at]);
}
