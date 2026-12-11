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
 *
 * The road is said only where a new session was to start. A refusal
 * that takes up a session already there (a resume, or the repeat of a
 * spawn that went unanswered and may have opened one) stands alone: a
 * cell started beside it would be a second. The call it names takes
 * the machine the spawn asked for, where that was another, and it
 * says what the cell is not held to, since a sprout carries none of
 * the fence, sandbox or needs a spawn was asked with.
 */

import { workerSocket } from "./worker-socket.ts";

/** How the road opens, up to the call it names. */
const OPENS =
	"This machine is a room: it runs no pi host, and quest spawn doesn't ask a room's node. From a room, start a cell with mesh_sprout";

/** What the road says of the cell that call starts. */
const ENDS =
	"its words naming the quest the work is for; the cell makes a quest of its own and asks the map to tie it to this one, and is held to no fence, sandbox or needs asked of this spawn. A subagent fleet is never run in a cell's place.";

/** A machine's name as a sentence may carry it. */
const MACHINE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;

/** What a spawn that starts a new session was asked for, as the road reads it. */
export interface RoadFor {
	/** Whether it takes up a session already there, which starts no cell. */
	readonly takesUp?: boolean;
	/** The machine it named, where that is another than this one. */
	readonly machine?: string;
}

/**
 * The call that starts a cell from this machine where it is a room,
 * else nothing: with the `machine` the spawn asked for where it named
 * another, and with none where it named none or this one. A name no
 * sentence may carry is left out, as if none was named.
 */
export function startFromARoom(
	env: Readonly<Record<string, string | undefined>> = process.env,
	machine?: string,
): string | undefined {
	if (workerSocket(env) === undefined) return undefined;
	return machine !== undefined && MACHINE.test(machine)
		? `${OPENS}, its machine ${machine}, ${ENDS}`
		: `${OPENS} and no machine, ${ENDS}`;
}

/**
 * `refusal` ending with {@link startFromARoom}'s call where this
 * machine is a room and the spawn was to start a new session.
 */
export function withRoomsRoad(
	refusal: string,
	env: Readonly<Record<string, string | undefined>> = process.env,
	spawn: RoadFor = {},
): string {
	if (spawn.takesUp) return refusal;
	const road = startFromARoom(env, spawn.machine);
	return road === undefined ? refusal : `${refusal} ${road}`;
}
