/**
 * A room, a worker machine of the mycelium, where nobody sits at the
 * screen. A session there that asked for an approval waited on a dialog
 * nobody could answer: HBZALA's own guard test on a room hung its
 * session for 90 minutes (PUR3W9 bd983db9, 3 December), where on
 * optimus away mode would have held the call and worked on. So a room's
 * sessions started away, each by itself, until 10 December: the person
 * reaches a room's session from a window joined to it and said a room
 * is to be treated as their own machine is, so a session there is now
 * away only while their own machine's mark says they left (home-mark.ts)
 * or they said so in it. What it holds while away goes to its
 * orchestrator.
 */

import { workerSocket } from "../../mesh/worker-socket.ts";

/**
 * The goal a room's session went away with by itself, under the rule
 * before 10 December, and still takes in place of a goal its log
 * doesn't say was said in it.
 */
export const ROOM_GOAL =
	"nobody sits at this room's screen, so work on and hold what needs a person";

/**
 * Whether this machine is a room: a worker machine names its node's
 * worker socket, which no machine a person sits at does.
 */
export function onRoom(env: NodeJS.ProcessEnv = process.env): boolean {
	return workerSocket(env) !== undefined;
}

/**
 * How the cloud provider names each room it seats, so a machine named
 * so is a room, whoever asked for it and whatever it said it needed.
 */
const ROOM_MACHINE_PREFIX = "v2s-gcp-provider-";

/** Whether the machine named `machine` is a room, told from afar. */
export function isRoom(machine: string): boolean {
	return machine.startsWith(ROOM_MACHINE_PREFIX);
}

/** What a session on a room does with a call it held. */
export const ROOM_HELD =
	"Nobody sits at this machine: tell your orchestrator in one line what is held and why (mesh_send to orchestrator), so it reaches the person; then carry on.";

/** What a session on a room does once it took a held call back. */
export const ROOM_TAKEN_BACK =
	"If you told your orchestrator of it, tell it in one line that it waits on the person no longer.";
