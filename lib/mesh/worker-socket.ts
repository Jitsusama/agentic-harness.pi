/**
 * Where a worker machine names its node's worker socket, apart from the
 * worker link that connects to it, so the fence can read the name
 * without loading the mesh's transport. Through the fence, the sandbox
 * reached the transport, and the transport bound `node:fs` before a test
 * could stand in for it, so a test's listings went unseen (42P0R4,
 * 24 November).
 */

import { isAbsolute } from "node:path";

/** The variable a worker machine names its node's worker socket in. */
export const WORKER_SOCKET_VARIABLE = "MYCELIUM_WORKER_SOCKET";

/**
 * The worker socket this machine names, or none: none where the variable
 * is unset, empty or not an absolute path, and the folder stands alone.
 */
export function workerSocket(
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	const named = env[WORKER_SOCKET_VARIABLE];
	return named && isAbsolute(named) ? named : undefined;
}

/** The variable a worker machine names its node's steer inboxes in. */
export const STEER_INBOXES_VARIABLE = "MYCELIUM_STEER_INBOXES";

/**
 * Where a room's image lays its node's steer inboxes, which the fence
 * keeps read-only wherever it is, named or not: every lane on a room
 * runs as one account, so a lane started without the variable could
 * otherwise write another session's inbox (ISXEG8, 2 December).
 */
export const ROOM_STEER_INBOXES = "/var/lib/mycelium-steer";

/**
 * The folder of steer inboxes this machine's node writes into, where it
 * names one: a room's node runs as an account of its own, and by default
 * writes each steer under that account's home, which a lane running as
 * the worker can't read, so the person's answers from the launcher
 * reached the room and were never taken up (ACZWX5, 2 December). Its
 * image names a folder both accounts share. None where the variable is
 * unset, empty or not an absolute path, and the session's own is read.
 */
export function steerInboxes(
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	const named = env[STEER_INBOXES_VARIABLE];
	return named && isAbsolute(named) ? named : undefined;
}
