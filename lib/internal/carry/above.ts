/**
 * The READMEs of the quests above a carried one: gathered where it
 * leaves, named in its done file, and laid where it arrives.
 */

/** One quest above the carried one, and its README as it stood. */
export interface CarriedAbove {
	readonly quest: string;
	readonly readme: string;
}

/** The longest README a carry takes, in characters. */
export const ABOVE_LARGEST = 1024 * 1024;

/** The README of each quest above `quest`, the nearest first. */
export function readmesAbove(
	_quest: string,
	_read: (id: string) => string | undefined,
): CarriedAbove[] {
	return [];
}

/** The READMEs above `quest` as this machine holds them. */
export function readmesAboveHere(
	_quests: string,
	_workspaces: string,
	_quest: string,
): CarriedAbove[] {
	return [];
}

/** The READMEs a done file's `above` names that hold up. */
export function aboveIn(_said: unknown): CarriedAbove[] | undefined {
	return undefined;
}

/** Lays `above` as `quest`'s copies beside the scratches. */
export function layAbove(
	_workspaces: string,
	_quest: string,
	_above: readonly CarriedAbove[],
): void {}
