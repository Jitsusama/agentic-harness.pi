/**
 * What a worker's session sends, on a machine whose node carries its
 * mesh (`worker-link.ts`): stamped here, held in memory and handed to
 * the node, whose write is the only one.
 *
 * On a cloud room the folder the session reads is the node's own store.
 * A file the session wrote there first lay in it whatever the node then
 * said of the send, so a message the node refused as beyond a worker's
 * reach was still read by every session on the room (the security
 * desk's row R-room-lane-writes-node-store, 4 December). Tried on a
 * room on 5 December: a send with no file written first was taken, its
 * file written by the node's account, and heard by the session it
 * named; one to a group beyond a worker's reach was refused and left no
 * file.
 *
 * So the session never writes the file of a message it sends, whatever
 * the node says and whatever the folder holds. It reads its own send
 * from memory until the folder holds the node's file of it: at once on
 * a room, where the node writes before it answers, and for as long as
 * the session runs where the folder is the session's alone and nothing
 * puts the send there. A send the node refused, or that never reached
 * it, is held no longer, and the session is told that nobody has it.
 *
 * What changes for a reader: the file is the node's rebuilding of the
 * message, so its `pid` is the node's reading of the sender's process,
 * which a session in a process namespace of its own doesn't share (a
 * session there tells its own messages by address, `message.ts`). It
 * lands when the node answers rather than when the tool returned, a
 * round trip later, or up to the minute the node allows a stamp when
 * the link had dropped; past that the node refuses it. A send still
 * unanswered when the session reloads or ends is in no folder, where
 * a room's folder used to hold it for the room alone.
 */

import type { Message } from "./message.ts";
import { stamped, type Transport } from "./transport.ts";
import type { WorkerLink } from "./worker-link.ts";

/**
 * The most sends held that the node took and the folder doesn't hold;
 * the oldest goes first past it. They went, so only the sender's own
 * reading of an old send is lost, and only where nothing files it.
 */
const MOST_TAKEN_HELD = 512;

/** A send held in memory, and whether the node has taken it. */
interface Held {
	readonly message: Message;
	taken: boolean;
}

/** What a worker's session sends through, and how its sends settle. */
export interface WorkerSends {
	/**
	 * The transport the session sends through over `link`: `local` to
	 * read, with each send stamped, held and relayed, and read back from
	 * what is held until the folder holds it.
	 */
	over(link: Pick<WorkerLink, "relay">): Transport;
	/**
	 * A send is answered for, as the link's `went` says it: one refused or
	 * never sent is held no longer; one taken is held only while the
	 * folder doesn't hold it. Never writes, and never throws.
	 */
	went(message: Message, took: boolean): void;
	/** The ids held in memory, oldest first. */
	held(): string[];
}

/** `listed` with each id of `held` it lacks, in the order ids sort. */
function withHeld(listed: string[], held: readonly string[]): string[] {
	if (held.length === 0) return listed;
	const has = new Set(listed);
	const more = held.filter((id) => !has.has(id));
	return more.length === 0 ? listed : [...listed, ...more].sort();
}

/** The sends of a worker's session whose folder is read through `local`. */
export function createWorkerSends(local: Transport): WorkerSends {
	const sent = new Map<string, Held>();
	const held = () => [...sent.keys()];
	const filed = (id: string) => {
		try {
			return local.read(id) !== undefined;
		} catch {
			// Unreadable now: held on, and read from the folder once it reads.
			return false;
		}
	};
	return {
		held,
		went(message, took) {
			const one = sent.get(message.id);
			if (one === undefined) return;
			if (!took || filed(message.id)) {
				sent.delete(message.id);
				return;
			}
			one.taken = true;
			const taken = [...sent].filter(([, each]) => each.taken);
			for (const [id] of taken.slice(0, -MOST_TAKEN_HELD)) sent.delete(id);
		},
		over: (link) => ({
			...local,
			send(draft) {
				const message = stamped(draft);
				// Held for as long as the link means to deliver it, so
				// nothing here bounds it: the link's own queue holds it too.
				sent.set(message.id, { message, taken: false });
				link.relay(message);
				return message;
			},
			ids: () => withHeld(local.ids(), held()),
			idsFromDayOf: (id) => withHeld(local.idsFromDayOf(id), held()),
			recentIds: () => withHeld(local.recentIds(), held()),
			// What is held is read before each wait: a send answered for
			// while the folder is listed or read is then in one or the other.
			async listIds() {
				const before = held();
				return withHeld(await local.listIds(), before);
			},
			async listAllIds() {
				const before = held();
				return withHeld(await local.listAllIds(), before);
			},
			async listFromDayOf(id) {
				const before = held();
				const { top, ids } = await local.listFromDayOf(id);
				return { top: withHeld(top, before), ids: withHeld(ids, before) };
			},
			read: (id) => local.read(id) ?? sent.get(id)?.message,
			async readOff(id) {
				const before = sent.get(id)?.message;
				return (await local.readOff(id)) ?? before;
			},
			async readOffNow(id) {
				const before = sent.get(id)?.message;
				return (await local.readOffNow(id)) ?? before;
			},
			readNow: (id) => local.readNow(id) ?? sent.get(id)?.message,
		}),
	};
}
