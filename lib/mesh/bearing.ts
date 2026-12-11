/**
 * A group's bearing: the one note a group keeps of where its work is
 * headed, handed whole to a peer as it joins.
 *
 * A group's talk is a week of messages, and a peer joining late read
 * the last ten of them. What the group had settled, its direction and
 * the rules its members hold each other to, was said once in that talk
 * and then again, reworded, each time a newcomer asked: on 11 December
 * 2026 one group's direction stood at its sixth telling, each a message
 * a late peer might or might not have heard. So a group keeps one note:
 * a version, who keeps it, when it was laid and its words whole. It is
 * replaced, never added to, and by its keeper alone, since a note any
 * member rewrites is the group's talk again. A keeper no longer on the
 * mesh keeps nothing: any member then lays the next and keeps it.
 *
 * It is a file on each machine, one a group, under the mesh's own
 * state, with no record at the node. Laying one says it whole in the
 * group, as a message that opens with a line naming the group, the
 * version and the keeper, so every member hears it again when its
 * version moves, and each machine a member is on keeps what it heard.
 * The message's opening is read as words, not as a field of its own:
 * what a node carries between machines is a message's words, and a
 * reader on an older harness reads the same note as any message. A
 * machine on which nobody heard a bearing keeps none, and a peer
 * joining there is handed none.
 */

import { join } from "node:path";
import type { Message } from "./message.ts";

/** One group's bearing, as a machine keeps it. */
export interface Bearing {
	readonly group: string;
	readonly version: number;
	readonly keeper: string;
	readonly when: string;
	readonly text: string;
}

/** The longest a bearing's words may be. */
export const MOST_BEARING_CHARS = 12_000;

/** The folder a machine keeps its groups' bearings in, under the mesh's state. */
export function bearingsIn(mesh: string): string {
	return join(mesh, "bearings");
}

/** Not built yet: no group keeps one. */
export function keepsBearing(_group: string): boolean {
	return false;
}

/** Not built yet: none is kept. */
export function bearingKept(
	_folder: string,
	_group: string,
): Bearing | undefined {
	return undefined;
}

/** What laying a bearing came to. */
export type Laid = { readonly laid: Bearing } | { readonly keptBy: Bearing };

/** Not built yet: nothing is written. */
export function layBearing(
	_folder: string,
	bearing: { group: string; by: string; text: string },
	now: Date,
	_live: (address: string) => boolean,
): Laid {
	return {
		laid: {
			group: bearing.group,
			version: 0,
			keeper: bearing.by,
			when: now.toISOString(),
			text: bearing.text,
		},
	};
}

/** Not built yet: its words alone. */
export function bearingSaid(bearing: Bearing): string {
	return bearing.text;
}

/** Not built yet: none is heard. */
export function bearingHeard(_message: Message): Bearing | undefined {
	return undefined;
}

/** Not built yet: none is kept. */
export function keepHeard(
	_folder: string,
	_message: Message,
	_live: (address: string) => boolean,
): boolean {
	return false;
}
