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
 * file written by the node's account with the node's reading of the
 * sender's process, and heard by the session it named; one to a group
 * beyond a worker's reach was refused and left no file.
 */

import type { Message } from "./message.ts";
import { stamped, type Transport } from "./transport.ts";
import type { WorkerLink } from "./worker-link.ts";

/**
 * The messages a worker's session sent that the node hasn't answered
 * for: held in memory, so the session reads what it sent before the
 * node's file of it lies in the folder, and nothing else can.
 */
export interface Unwritten {
	/** Hold a message just stamped, until the node answers for it. */
	hold(message: Message): void;
	/** Let one go: the node's file lies in the folder, or it was refused. */
	drop(id: string): void;
	/** One held, if it is. */
	get(id: string): Message | undefined;
	/** The ids held, oldest first. */
	ids(): string[];
}

/** The most sends held unanswered; the oldest goes first past it. */
const MOST_UNWRITTEN = 512;

/** An empty {@link Unwritten}. */
export function createUnwritten(): Unwritten {
	const held = new Map<string, Message>();
	return {
		hold(message) {
			held.set(message.id, message);
			// A node that never answers must not fill pi's memory.
			if (held.size > MOST_UNWRITTEN) {
				const oldest = held.keys().next().value;
				if (oldest !== undefined) held.delete(oldest);
			}
		},
		drop: (id) => void held.delete(id),
		get: (id) => held.get(id),
		ids: () => [...held.keys()],
	};
}

/** `listed` with each id of `unwritten` it lacks, oldest first. */
function withUnwritten(listed: string[], unwritten: Unwritten): string[] {
	const has = new Set(listed);
	const more = unwritten.ids().filter((id) => !has.has(id));
	return more.length === 0 ? listed : [...listed, ...more].sort();
}

/**
 * The transport a worker's session sends through: the local folder's to
 * read, with each message it sends stamped, held in `unwritten` and
 * carried to the node, which alone writes it. Until the node answers,
 * the session reads its own send from what is held.
 */
export function relayedTransport(
	local: Transport,
	link: Pick<WorkerLink, "relay">,
	unwritten: Unwritten = createUnwritten(),
): Transport {
	return {
		...local,
		send(draft) {
			const message = stamped(draft);
			unwritten.hold(message);
			link.relay(message);
			return message;
		},
		ids: () => withUnwritten(local.ids(), unwritten),
		idsFromDayOf: (id) => withUnwritten(local.idsFromDayOf(id), unwritten),
		recentIds: () => withUnwritten(local.recentIds(), unwritten),
		listIds: async () => withUnwritten(await local.listIds(), unwritten),
		listAllIds: async () => withUnwritten(await local.listAllIds(), unwritten),
		async listFromDayOf(id) {
			const { top, ids } = await local.listFromDayOf(id);
			return {
				top: withUnwritten(top, unwritten),
				ids: withUnwritten(ids, unwritten),
			};
		},
		read: (id) => local.read(id) ?? unwritten.get(id),
		readOff: async (id) => (await local.readOff(id)) ?? unwritten.get(id),
		readOffNow: async (id) => (await local.readOffNow(id)) ?? unwritten.get(id),
	};
}

/**
 * What a link does once a send is answered for: one the node took is
 * kept by `keep` where the folder doesn't hold it yet, as on a machine
 * whose folder is the session's alone, and either way it is held in
 * memory no longer.
 */
export function settledIn(
	unwritten: Unwritten,
	keep: (message: Message) => void,
): (message: Message, took: boolean) => void {
	return (message, took) => {
		try {
			if (took) keep(message);
		} finally {
			unwritten.drop(message.id);
		}
	};
}
