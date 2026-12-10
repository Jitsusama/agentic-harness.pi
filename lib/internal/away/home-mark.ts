/**
 * The mark the person's own machine keeps of whether they are there,
 * as a room's node says it to the sessions it seats. Not read yet.
 */

import type { HereMark, MachineWord } from "./machine.ts";

/** What home's mark says, and when home wrote it. */
export interface HomeMark {
	readonly mark: HereMark;
	/** When home wrote the mark, in milliseconds since 1970, by its clock. */
	readonly written: number;
}

/** What a node's answer says of home's mark. Not read yet. */
export function homeMarkSaid(_said: unknown): HomeMark | null | undefined {
	return undefined;
}

/** Home's mark as a machine's word. Not read yet. */
export function wordOfHome(_mark: HomeMark): MachineWord {
	return { at: "" };
}

/** How a watch of home's mark asks, for a test to quicken. */
export interface HomeMarkWatch {
	readonly socket?: string;
	readonly everyMs?: number;
	readonly withinMs?: number;
}

/** Ask this room's node for home's mark. Not asked yet. */
export function watchHomeMark(
	_heard: (mark: HomeMark | null) => void,
	_watch: HomeMarkWatch = {},
): () => void {
	return () => {};
}
