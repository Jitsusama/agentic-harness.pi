/**
 * What a machine's pi-carry says its arrival takes. Not built yet: its
 * tests come first.
 */

/** What stands for a room that declared nothing of its pi-carry. */
export const UNSAID = "unsaid";

/** What a room's word says of a tree in the trees its sessions share. */
export type RoomTreesSaid = "made" | "not made" | "unsaid";

export function takesSaid(_disk?: {
	isFolder: (path: string) => boolean;
}): string {
	throw new Error("not built yet");
}

export function roomTreesSaid(_said: string): RoomTreesSaid {
	throw new Error("not built yet");
}
