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
 * `/run/nix-untrusted/worker.sock`, and no door in the runtime folder.
 * So a fenced command there reached no Nix at all, and nothing the node
 * ran on a room could bring a store path: on 5 December the first merge
 * gate asked of a room from optimus couldn't bring the runtime a change
 * pi hosts run is tested on. A room's door is let through where no
 * agents' door stands, since a room is where builds are meant to run:
 * through the fence a session there lays, and through a strict fence
 * only where what started pi-fence asked for it (`--nix-door`, before
 * the `--` a run's own words follow). From 5 to 7 December it went
 * through every strict fence by its kind, a strict session's own
 * commands among them; the security desk ruled that day that a room's
 * door comes down for a run a room's launcher sends to build there,
 * and never for a strict session. So each caller says whether it
 * takes a room's. The names here still say `agents` for either: the
 * machine's own door, in place of the sandboxes'.
 *
 * What answers behind a room's door, read on one that day: systemd's
 * `nix-untrusted-worker.socket` hands each connection to a
 * `nix daemon --stdio --force-untrusted`, so the caller is untrusted
 * whoever it is, and the machine's Nix builds with `sandbox = true` and
 * no fallback. A build asked through it from inside the fence saw
 * `/bin`, `/build`, `/dev`, `/etc`, `/nix`, `/proc` and `/tmp`, none of
 * `/run`, `/world` or `/home`, and ran as a build account of Nix's own.
 * So a build is held tighter than the command that asked for it, the
 * bargain the sandboxes' door makes. That is the image's to keep, and
 * nothing here can check it as a command starts.
 *
 * Let through only as what it is: a socket at that very path, not a
 * link, owned by this process's own account, as nix-offload's root-run
 * door makes it (0600, the person's), with every folder above it
 * root's and written by root alone. `/run` is, so nothing inside can
 * put another socket in the agents' door's place; a room's door sits
 * one folder down, in `/run/nix-untrusted`, which the image makes
 * root's (0755), and a fenced command writes wherever its account
 * may. Were that folder ever the account's, or open to its group, a
 * command could put a socket of its own there for the next command's
 * Nix, so the door isn't taken. The door takes builds untrusted, as
 * the sandboxes' door does, so a command names no builder of its own
 * (80ECO2, 2 December: Nix 2.34 takes builders from an untrusted
 * caller only when empty).
 *
 * Landlock is told of the socket itself, not of `/run`, which holds the
 * standing builders' and the keeper's sockets the fence keeps out
 * (`NEVER_THROUGH`). A rule holds the socket's inode, so a command
 * started before nix-offload restarts its door loses it until its next
 * command; each command's rules are made afresh as it starts. A room's
 * is systemd's own, made once as the room starts.
 */

import { lstatSync } from "node:fs";
import { dirname } from "node:path";

/** Where nix-offload opens its door for agents' builds. */
export const AGENTS_NIX_DOOR = "/run/nix-offload-agents.sock";

/** Where a cloud room's image opens its worker's door to Nix. */
export const ROOM_NIX_DOOR = "/run/nix-untrusted/worker.sock";

/** What the door's check reads of the disk; a test hands in its own. */
export interface NixDoorDisk {
	/** Whether a path is a socket this account owns, not following a link. */
	ownSocket(path: string): boolean;
	/**
	 * Whether a path is a folder, not a link to one, that root owns and
	 * nobody else may write.
	 */
	rootsAlone(folder: string): boolean;
}

/**
 * The disk as it is, judged for the account `uid`, by default this
 * one, with `root` the account that keeps the machine's folders, which
 * a test names as its own.
 */
export function nixDoorDisk(
	uid: number | undefined = process.getuid?.(),
	root = 0,
): NixDoorDisk {
	return {
		rootsAlone(folder) {
			try {
				const stat = lstatSync(folder);
				return (
					stat.isDirectory() && stat.uid === root && (stat.mode & 0o022) === 0
				);
			} catch {
				// No folder there, so no door in it.
				return false;
			}
		},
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

/** Every folder above `path`, nearest first, the top one included. */
function foldersAbove(path: string): string[] {
	const above = dirname(path);
	return above === path ? [] : [above, ...foldersAbove(above)];
}

/** Which of the machine's own doors a caller takes. */
export interface NixDoorsTaken {
	/** Whether a cloud room's door is taken where no agents' door stands. */
	readonly room: boolean;
}

/**
 * Why a caller that takes a room's door was given none, in a phrase:
 * asked only of a caller {@link agentsNixDoor} gave none, since the
 * disk is read again here and may have moved. Inside a fence that maps
 * no root every folder of root's reads as nobody's, so the folder's
 * phrase says so. With none `given`, the disk as it is.
 */
export function noNixDoorBecause(given: NixDoorDisk | undefined): string {
	const disk = given ?? NIX_DOOR_DISK;
	if (!disk.ownSocket(ROOM_NIX_DOOR)) {
		return `no socket of this account's stands at ${ROOM_NIX_DOOR}`;
	}
	const open = foldersAbove(ROOM_NIX_DOOR).find(
		(folder) => !disk.rootsAlone(folder),
	);
	return open === undefined
		? `the checks of ${ROOM_NIX_DOOR} pass now and didn't as the run was laid`
		: `${open} doesn't read here as root's alone to write, as no folder does from inside a sandbox`;
}

/**
 * The door a fenced or strict command reaches Nix through in place of
 * the sandboxes': the agents' door, else a room's for a caller that
 * `take`s one, or none where the machine has neither, something else
 * stands at its path, or a folder above a room's door is anybody's
 * but root's to write. Read where root's folders show as root's:
 * inside a fence that maps no root, a room's door is never taken, and
 * the sandboxes' door stays. With none `given`, the disk as it is.
 */
export function agentsNixDoor(
	given: NixDoorDisk | undefined,
	take: NixDoorsTaken,
): string | undefined {
	const disk = given ?? NIX_DOOR_DISK;
	if (disk.ownSocket(AGENTS_NIX_DOOR)) return AGENTS_NIX_DOOR;
	return take.room &&
		disk.ownSocket(ROOM_NIX_DOOR) &&
		foldersAbove(ROOM_NIX_DOOR).every((folder) => disk.rootsAlone(folder))
		? ROOM_NIX_DOOR
		: undefined;
}
