/**
 * A room's gcloud door: a root-owned socket whose service reads the
 * caller's peer credentials and runs gcloud as the room's account for
 * it, its judge letting reads through, a token's print among them
 * (S99IA2's door, HBZALA's door (a), 4 December). A fenced session's
 * no-new-privileges refuses the sudo its gcloud once used, so the
 * ordinary fence reaches the door until the broker gives each lane a
 * door of its own (WCJQSG 69949a2d, on Joel's standing words; carried
 * as R-room-holds-joel-gcloud, HIGH, to Thursday 10 December). The
 * strict fence, a language server's fence and a nested program never
 * reach it.
 */

import { join } from "node:path";
import { DISK, type Disk } from "./fence-disk.ts";

/**
 * The door's folder, which Landlock is told of whole, as the agent's
 * proxy's is, so a door laid or restarted after a command starts is
 * still reached, and which a run laying the nest hides whole. Only root
 * can make a path under /run.
 */
export const GCLOUD_DOOR = "/run/gcloud-door";

/** The door's socket, in its folder. */
const GCLOUD_DOOR_SOCKET = join(GCLOUD_DOOR, "socket");

/**
 * Whether the door's socket is laid on `disk`: something there that is
 * neither a folder nor a link, as a socket reads to the fence's disk.
 */
export function gcloudDoorLaid(disk: Disk = DISK): boolean {
	return disk.kind(GCLOUD_DOOR_SOCKET) === "file";
}
