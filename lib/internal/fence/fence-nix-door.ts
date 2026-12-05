/**
 * Which door a fenced or strict command reaches Nix through. Where the
 * machine lends builders, nix-offload opens a door for agents' builds,
 * `/run/nix-offload-agents.sock` (core's modules/nix-offload), which
 * sends what an agent builds to a lent builder rather than onto the
 * machine Joel works at: twice on 30 November an agent's build ran on
 * optimus at load 64 to 80, and on 2 December WCJQSG asked that agents
 * build nothing there (63b34885). Elsewhere the Nix daemon's door for
 * sandboxes in the runtime folder stays the one, as before.
 *
 * A cloud room has neither: its image opens the worker's door to Nix at
 * `/run/nix-untrusted/worker.sock`, which takes its caller as untrusted
 * too, and no door in the runtime folder. So a fenced command there
 * reached no Nix at all, and nothing the node ran on a room could bring
 * a store path: on 5 December the first merge gate asked of a room from
 * optimus couldn't bring the runtime a change pi hosts run is tested
 * on. A room's door is let through as the agents' door is, where no
 * agents' door stands, since a room is where builds are meant to run.
 *
 * Let through only as what it is: a socket at that very path, not a
 * link, owned by this process's own account, as nix-offload's root-run
 * door makes it (0600, the person's). `/run` is root's alone to write,
 * so nothing inside can put another socket in its place. The door
 * takes builds untrusted, as the sandboxes' door does, so a command
 * names no builder of its own (80ECO2, 2 December: Nix 2.34 takes
 * builders from an untrusted caller only when empty).
 *
 * Landlock is told of the socket itself, not of `/run`, which holds the
 * standing builders' and the keeper's sockets the fence keeps out
 * (`NEVER_THROUGH`). A rule holds the socket's inode, so a command
 * started before nix-offload restarts its door loses it until its next
 * command; each command's rules are made afresh as it starts.
 */

import { lstatSync } from "node:fs";

/** Where nix-offload opens its door for agents' builds. */
export const AGENTS_NIX_DOOR = "/run/nix-offload-agents.sock";

/** Where a cloud room's image opens its worker's door to Nix. */
export const ROOM_NIX_DOOR = "/run/nix-untrusted/worker.sock";

/** What the door's check reads of the disk; a test hands in its own. */
export interface NixDoorDisk {
	/** Whether a path is a socket this account owns, not following a link. */
	ownSocket(path: string): boolean;
}

/** The disk as it is, judged for the account `uid`, by default this one. */
export function nixDoorDisk(
	uid: number | undefined = process.getuid?.(),
): NixDoorDisk {
	return {
		ownSocket(path) {
			try {
				const stat = lstatSync(path);
				return stat.isSocket() && uid !== undefined && stat.uid === uid;
			} catch {
				// No door there, so the sandboxes' door serves.
				return false;
			}
		},
	};
}

/** The disk as it is, for this account. */
export const NIX_DOOR_DISK: NixDoorDisk = nixDoorDisk();

/**
 * The door a fenced or strict command reaches Nix through in place of
 * the sandboxes': the agents' door, else a room's, or none where the
 * machine has neither, or something else stands at its path.
 */
export function agentsNixDoor(
	disk: NixDoorDisk = NIX_DOOR_DISK,
): string | undefined {
	return [AGENTS_NIX_DOOR, ROOM_NIX_DOOR].find((door) => disk.ownSocket(door));
}
