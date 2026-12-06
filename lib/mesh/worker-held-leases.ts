/**
 * A worker session's leases, on a machine whose node keeps the lease
 * folder: the session writes nothing there, and its hands' leases
 * reach the node inside its own list.
 *
 * On a cloud room the leases folder is the node's own store. The node
 * writes a session's file whole from the list the session says on the
 * connection that holds its presence, and removes it where it lets the
 * presence go (`worker-leases.ts`). A session that wrote the file too
 * staged and renamed it in that folder, so the folder had to stay
 * writable to every seat's account, and anything renamed or linked
 * into it read to the node as a holding: one forged there could keep a
 * session marked at work, or refuse the node's own write (3FF1KI,
 * d17e3ab9, 5 December). The cure ruled for the node (KP0L6A,
 * f3235670) is to read back only what it wrote, as for presence
 * (`worker-presences.ts`), which leaves a file a session laid unread.
 *
 * So where another account keeps the folder, the session holds what it
 * takes in memory, says it, and reads everyone else's from the node's
 * files. Letting go of a holding and expiring old files are the
 * node's.
 *
 * A hand, a subagent working for a session, has no connection of its
 * own, and the node keeps a connection's leases only as the session
 * whose presence it holds. Its holding was a file of its own in the
 * same folder, which would now read as none. On a room a hand keeps
 * its holding in a folder beside the node's (`hand-leases`), which the
 * node never reads, and the session it works for says those leases
 * inside its own list, each marked with the hand it is of. Other
 * sessions read them in the session's file as the session's, which is
 * how a hand's leases always counted (`ownerOf`). The session itself
 * reads its hands' from their own files and leaves the marked ones out
 * of what it takes as its own at a start.
 */

import { mkdirSync, watch } from "node:fs";
import { type Board, type Holding, isCurrent, type Lease } from "./lease.ts";

/** The folder beside the node's leases where a room's hands keep theirs. */
export const HAND_LEASES = "hand-leases";

/** The most leases the node keeps of one connection. */
const SAID_MOST = 256;

/** The most bytes of one lease the node keeps. */
const LEASE_MOST_BYTES = 4096;

/** The most bytes of a whole list the node keeps. */
const SAID_MOST_BYTES = 65_536;

/** How a session's board is kept where a node may keep the folder. */
export interface LeftToNode {
	/** Whether the node keeps the lease folder now. */
	readonly nodeKeeps: () => boolean;
	/** Where the room's hands keep their holdings. */
	readonly hands: Board;
	/** This session, once it is known. */
	readonly own: () => string | undefined;
}

/** A holding less the leases its session said for a hand, or nothing where none is left. */
function lessHands(holding: Holding | undefined): Holding | undefined {
	if (holding === undefined) return undefined;
	const leases = holding.leases.filter((lease) => lease.hand === undefined);
	if (leases.length === holding.leases.length) return holding;
	return leases.length > 0 ? { ...holding, leases } : undefined;
}

/**
 * `board` as a worker session keeps it: while the node keeps the
 * folder, a holding is held in memory and never written, nothing is
 * expired from the folder, and the session reads its own as it holds
 * it and its hands' from where they keep them. Where the folder is the
 * session's own it is written as any pi writes it.
 */
export function leasesLeftToNode(board: Board, at: LeftToNode): Board {
	// What was held and never written, by its session: an empty one is a
	// holding let go, whose file the node removes in its own time.
	const held = new Map<string, Holding>();
	const ownHands = (): Holding[] => {
		const own = at.own();
		if (own === undefined) return [];
		return at.hands.all().filter((holding) => holding.handOf === own);
	};
	return {
		...board,
		of(session) {
			if (!at.nodeKeeps()) return board.of(session);
			const kept = held.get(session);
			if (kept !== undefined) return kept.leases.length > 0 ? kept : undefined;
			const there = board.of(session);
			if (session === at.own()) return lessHands(there);
			return there ?? at.hands.of(session);
		},
		hold(holding) {
			if (at.nodeKeeps()) {
				held.set(holding.session, holding);
			} else {
				// A folder that became this account's again is written again.
				held.delete(holding.session);
				board.hold(holding);
			}
		},
		all() {
			const all = board.all();
			if (!at.nodeKeeps()) return all;
			const own = at.own();
			const there = new Set(all.map((one) => one.session));
			// The node removed a file let go: nothing of it is left to hide.
			for (const [session, one] of held) {
				if (one.leases.length === 0 && !there.has(session)) {
					held.delete(session);
				}
			}
			const read = (one: Holding): Holding | undefined =>
				held.get(one.session) ?? (one.session === own ? lessHands(one) : one);
			return [
				...all.map(read),
				...[...held.values()].filter((one) => !there.has(one.session)),
				...ownHands(),
			].filter(
				(one): one is Holding => one !== undefined && one.leases.length > 0,
			);
		},
		expire(now) {
			if (at.nodeKeeps()) at.hands.expire(now);
			else board.expire(now);
		},
		settle() {
			board.settle();
			at.hands.settle();
		},
	};
}

/**
 * What a session says to its node where the node keeps the folder: the
 * leases it holds, then each current lease of its hands marked with the
 * hand it is of, as far as the node's bounds reach. The session's own
 * are never cut for a hand's. Nothing before its own are known.
 */
export function saidWithHands(
	own: readonly Lease[] | undefined,
	hands: readonly Holding[],
	now: number = Date.now(),
): readonly Lease[] | undefined {
	if (own === undefined) return undefined;
	const said: Lease[] = [...own];
	let bytes = Buffer.byteLength(JSON.stringify(said));
	const inOrder = [...hands].sort((one, other) =>
		one.session.localeCompare(other.session),
	);
	for (const hand of inOrder) {
		for (const lease of hand.leases) {
			if (!isCurrent(lease, now)) continue;
			const marked: Lease = { ...lease, hand: hand.session };
			const size = Buffer.byteLength(JSON.stringify(marked)) + 1;
			if (said.length >= SAID_MOST || size > LEASE_MOST_BYTES) continue;
			if (bytes + size > SAID_MOST_BYTES) continue;
			said.push(marked);
			bytes += size;
		}
	}
	return said;
}

/**
 * `board` as a hand keeps it: while the node keeps the folder, the
 * hand's own holding is kept in `hands`, where the session it works
 * for reads it, and everyone else's is read from the node's files.
 */
export function handBoard(
	board: Board,
	hands: Board,
	session: string,
	nodeKeeps: () => boolean,
): Board {
	return {
		...board,
		of: (asked) =>
			nodeKeeps() && asked === session ? hands.of(asked) : board.of(asked),
		hold(holding) {
			if (nodeKeeps() && holding.session === session) hands.hold(holding);
			else board.hold(holding);
		},
		all() {
			const all = board.all();
			const own = nodeKeeps() ? hands.of(session) : undefined;
			return own === undefined ? all : [...all, own];
		},
		settle() {
			board.settle();
			hands.settle();
		},
	};
}

/**
 * Tell `changed` whenever a file in the hands' folder at `dir` changes,
 * so the session says its list again as a hand takes or gives up a
 * lease. Answers how to stop. Where the folder can't be made or
 * watched, a hand's leases are said at the session's own next change.
 */
export function watchHands(dir: string, changed: () => void): () => void {
	try {
		mkdirSync(dir, { recursive: true });
		const watcher = watch(dir, () => changed());
		// A folder taken away under the watch: nothing more is heard of it.
		watcher.on("error", () => {});
		watcher.unref();
		return () => watcher.close();
	} catch {
		return () => {};
	}
}
