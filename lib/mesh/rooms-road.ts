/**
 * The call that starts a cell from a room, said where a spawn's own
 * roads end.
 *
 * `quest spawn` asks a pi host or the realm's node, and a room has
 * neither: its sessions reach their node through the worker's socket
 * alone (worker-socket.ts). On 11 December a session on a room was
 * refused by both, each refusal true and neither naming the call that
 * works there, so it ran a fleet of subagents for work Joel wanted in
 * cells: "that sort of idiocy should not be possible".
 */

import { workerSocket } from "./worker-socket.ts";

/** What a spawn's refusal ends with on a room. */
const ROAD =
	"This machine is a room: it runs no pi host, and quest spawn doesn't ask a room's node. From a room, start a cell with mesh_sprout and no machine, its words saying the quest the work is for; the cell makes a quest of its own, tied to this one, and a subagent fleet is never run in a cell's place.";

/** The call that starts a cell from this machine where it is a room, else nothing. */
export function startFromARoom(
	env: Readonly<Record<string, string | undefined>> = process.env,
	_machine?: string,
): string | undefined {
	return workerSocket(env) === undefined ? undefined : ROAD;
}

/** `refusal` ending with {@link startFromARoom}'s call where this machine is a room. */
export function withRoomsRoad(
	refusal: string,
	env: Readonly<Record<string, string | undefined>> = process.env,
	_spawn: { readonly takesUp?: boolean; readonly machine?: string } = {},
): string {
	const road = startFromARoom(env);
	return road === undefined ? refusal : `${refusal} ${road}`;
}
