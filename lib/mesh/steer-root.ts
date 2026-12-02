/**
 * The one folder of steer inboxes every reader on this machine watches:
 * the one its node names, as a room's does, else this account's own.
 * Kept apart from worker-socket.ts, which the fence loads, since the
 * state paths bind `node:fs` as they load. Each reader asks here, so a
 * hosted conversation parked on a room is woken from the folder the
 * session itself reads (council 000035, E).
 */

import { stateDir } from "../internal/paths.ts";
import { steerInboxes } from "./worker-socket.ts";

/** The steer inboxes this machine's sessions read. */
export function steerRoot(env: NodeJS.ProcessEnv = process.env): string {
	return steerInboxes(env) ?? stateDir("steer");
}
