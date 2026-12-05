/**
 * A worker session's presences, on a machine whose node carries its
 * mesh (`worker-link.ts`): each one it publishes is said to the node,
 * and where the node keeps the presence folder, the node's write is
 * the only one.
 *
 * On a cloud room the presence folder is the node's own store. The
 * node writes a session's file whole from each presence said on the
 * worker socket, needing nothing from a file the session wrote, and
 * removes it as the connection closes (mycelium's src/node/worker,
 * `Present::be` and `Present::leave`, as KP0L6A read them at main
 * 4d7141a3 on 5 December). A session that wrote the file too staged it
 * in the folder's `.writing`, renamed it over the node's and removed it
 * at its end, so the folder had to stay writable to every seat's
 * account, which could then replace or remove any file in it, the
 * node's own among them (the security desk's row
 * R-a-seat-can-lay-a-file-in-a-rooms-mesh-folder). Seen on a room that
 * day: of 207 files there, 205 were the node's and 2 a seat's, with
 * `.writing` the seat account's.
 *
 * So where another account keeps the folder, as the node does on a
 * room, the session writes nothing in it. It holds what it published in
 * memory and answers its own presence from there, reads everyone's
 * from the node's files, and leaves letting go of a presence and
 * sweeping the folder to the node. A worker socket alone doesn't say
 * the folder is the node's: a pi given a state folder of its own keeps
 * its presence there, where the node never comes by, and goes on
 * writing it ({@link keptByAnother}, as the messages' folder is told).
 *
 * What changes for a reader there: a session's file is the node's
 * writing of what was said, so it names the node's process as its
 * owner, and it lands once the node takes the presence, a round trip
 * after the publish; while the node can't be reached no file says the
 * session is there. The session's own read never waits on either: it
 * answers what it published, its own process as the owner.
 */

import type { Presence, Presences } from "./presence.ts";
import type { WorkerLink } from "./worker-link.ts";

/**
 * This session's presences over `link`: each it publishes said to the
 * node, so the node counts the session for as long as the link holds.
 * While `nodeKeeps` says the folder is the node's, a publish is held in
 * memory and never written, and nothing is forgotten or expired from
 * the folder; where it isn't, `local` is written as any pi writes it.
 */
export function presentedPresences(
	local: Presences,
	link: Pick<WorkerLink, "present">,
	nodeKeeps: () => boolean = () => false,
): Presences {
	// What this session published and never wrote, by its session.
	const held = new Map<string, Presence>();
	// The folder's presences, with those held that it doesn't hold yet.
	const withHeld = (listed: Presence[]): Presence[] => {
		if (held.size === 0) return listed;
		const there = new Set(listed.map((one) => one.session));
		const missing = [...held.values()].filter((one) => !there.has(one.session));
		return missing.length > 0 ? [...listed, ...missing] : listed;
	};
	return {
		...local,
		of: (session) => held.get(session) ?? local.of(session),
		publish(presence: Presence) {
			if (nodeKeeps()) {
				held.set(presence.session, presence);
			} else {
				// A folder that became this account's again is written again.
				held.delete(presence.session);
				local.publish(presence);
			}
			link.present(presence);
		},
		all: () => withHeld(local.all()),
		listed: async () => withHeld(await local.listed()),
		forget(session: string) {
			held.delete(session);
			// The node removes a session's file as its connection closes.
			if (!nodeKeeps()) local.forget(session);
		},
		expire(before: number) {
			if (!nodeKeeps()) local.expire(before);
		},
	};
}
