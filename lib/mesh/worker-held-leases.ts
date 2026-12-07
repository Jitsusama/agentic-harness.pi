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
 * inside its own list, each marked with the hand it is of. Whoever
 * reads a session's file reads the marked ones apart again, as the
 * holding of that hand working for the session, which is the shape a
 * hand's own file gave ({@link handsApart}): a hand's leases count as
 * its session's (`ownerOf`), and are never carried on as the
 * session's own. The session itself reads its hands' from their own
 * files.
 *
 * A node from before it took leases keeps no list said to it, and
 * reads the folder's files as sessions wrote them. There the session
 * writes its own file as it always did ({@link LeftBoard.writeHeld});
 * its hands' holdings, kept beside the folder, are then read by the
 * session alone.
 */

import { mkdirSync, watch } from "node:fs";
import {
	type Board,
	type Holding,
	holdingFileStem,
	isCurrent,
	type Lease,
	leaseWords,
	RUN_KINDS,
} from "./lease.ts";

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
 * What a session's file says, read apart: its own holding, and one for
 * each hand whose leases it said, as that hand's own file gave it.
 */
export function handsApart(holding: Holding): Holding[] {
	const hands = new Map<string, Lease[]>();
	for (const lease of holding.leases) {
		if (lease.hand === undefined) continue;
		const { hand, ...claimed } = lease;
		hands.set(hand, [...(hands.get(hand) ?? []), claimed]);
	}
	if (hands.size === 0) return [holding];
	const own = lessHands(holding);
	return [
		...(own ? [own] : []),
		...[...hands].map(([session, leases]) => ({
			session,
			handOf: holding.session,
			leases,
		})),
	];
}

/** A worker session's board, which can write what it only held. */
export interface LeftBoard extends Board {
	/**
	 * Write what was held and never written, where the node no longer
	 * keeps it: said once the node turns out to take no leases.
	 */
	writeHeld(): void;
}

/**
 * `board` as a worker session keeps it: while the node keeps the
 * folder, a holding is held in memory and never written, nothing is
 * expired from the folder, and the session reads its own as it holds
 * it, its hands' from where they keep them, and another session's
 * file with its hands' leases apart. Where the node doesn't keep it,
 * it is written as any pi writes it, what was only held first.
 */
export function leasesLeftToNode(board: Board, at: LeftToNode): LeftBoard {
	// What was held and never written, by its session: an empty one is a
	// holding let go, whose file the node removes in its own time.
	const held = new Map<string, Holding>();
	const ownHands = (): Holding[] => {
		const own = at.own();
		if (own === undefined) return [];
		return at.hands.all().filter((holding) => holding.handOf === own);
	};
	/** Whether the folder is written here, what was only held written first. */
	const written = (): boolean => {
		if (at.nodeKeeps()) return false;
		for (const one of held.values()) board.hold(one);
		held.clear();
		return true;
	};
	return {
		...board,
		of(session) {
			if (written()) return board.of(session);
			const kept = held.get(session);
			if (kept !== undefined) return kept.leases.length > 0 ? kept : undefined;
			// Its own leases only: what it said for a hand is that hand's,
			// and a session carrying on from it must not take them up.
			const there = lessHands(board.of(session));
			const own = at.own();
			if (there !== undefined || session === own) return there;
			const hand = at.hands.of(session);
			return own !== undefined && hand?.handOf === own ? hand : undefined;
		},
		hold(holding) {
			if (written()) board.hold(holding);
			else held.set(holding.session, holding);
		},
		all() {
			if (written()) return board.all();
			const all = board.all();
			const own = at.own();
			const there = new Set(all.map((one) => one.session));
			// The node removed a file let go: nothing of it is left to hide.
			for (const [session, one] of held) {
				if (one.leases.length === 0 && !there.has(session)) {
					held.delete(session);
				}
			}
			const read = (one: Holding): Holding[] => {
				const kept = held.get(one.session);
				if (kept !== undefined) return [kept];
				// Its own hands' are read from where they keep them, below.
				const apart = handsApart(one);
				return one.session === own
					? apart.filter((part) => part.session === own)
					: apart;
			};
			return [
				...all.flatMap(read),
				...[...held.values()].filter((one) => !there.has(one.session)),
				...ownHands(),
			].filter((one) => one.leases.length > 0);
		},
		expire(now) {
			if (written()) board.expire(now);
			else at.hands.expire(now);
		},
		settle() {
			board.settle();
			at.hands.settle();
		},
		writeHeld() {
			written();
		},
	};
}

/** The worth of a hand's lease that outlives a run. */
const HANDS_AHEAD = 1;

/**
 * The part of each of the node's bounds a hand's leases that outlive a
 * run may take ahead of the session's own run's: one in this many.
 */
const HANDS_SHARE = 4;

/** A lease's length as the node counts it, its line's end with it. */
const lengthOf = (lease: Lease) => Buffer.byteLength(JSON.stringify(lease)) + 1;

/**
 * Half of a character, standing with no other half: written as an
 * escape the node's reader refuses, and the whole line with it, so no
 * change of leases reaches the node while one stands.
 */
const HALF_A_CHARACTER = /\p{Cs}/gu;

/** `text` with each half of a character said as the mark for one unread. */
const whole = (text: string) => text.replace(HALF_A_CHARACTER, "\ufffd");

/**
 * A lease in words the node's reader takes, whatever wrote it, its
 * end too: one that reads as no time is lapsed and never said, but
 * one can read as a time and hold half a character all the same.
 */
function readable(lease: Lease): Lease {
	return {
		...lease,
		subject: whole(lease.subject),
		since: whole(lease.since),
		until: whole(lease.until),
		...(lease.hand !== undefined ? { hand: whole(lease.hand) } : {}),
		...(lease.why !== undefined ? { why: whole(lease.why) } : {}),
		...(lease.checkout !== undefined
			? { checkout: whole(lease.checkout) }
			: {}),
	};
}

/**
 * A lease as the node keeps one, a hand's too: as it is where it fits,
 * with its reason cut as one is said to a peer where that makes it fit,
 * and otherwise nothing. Its subject is never cut, since a subject is
 * what a lease claims and what it is given back by.
 */
function fitted(lease: Lease): Lease | undefined {
	if (lengthOf(lease) <= LEASE_MOST_BYTES) return lease;
	if (lease.why === undefined) return undefined;
	const cut: Lease = { ...lease, why: leaseWords(lease.why) };
	return lengthOf(cut) <= LEASE_MOST_BYTES ? cut : undefined;
}

/**
 * Those of a session's `own` leases and its `hands`' a list has room
 * for, in that order: the node keeps {@link SAID_MOST} of one
 * connection and {@link SAID_MOST_BYTES} in all, counting each lease
 * as it writes it and nothing between them, and refuses a list past
 * either. What outlives a run is kept first, the session's own and
 * then its hands', since a run's leases go when it ends and one long
 * run of edits reaches the bounds; then a run's leases, the session's
 * own and then its hands'. Among each, those that end last: renewing
 * a lease moves its end and never its start, so by its start the file
 * a run edits longest went first.
 *
 * A hand's are kept ahead of the session's own run's only to a
 * {@link HANDS_SHARE} of each bound, and past it after them: a hand's
 * leases are whatever its folder holds under the session's name, and
 * every lane of a room writes that folder, so what is laid there can't
 * leave the session's own edits and answers told to nobody.
 */
function withinTheList(
	own: readonly Lease[],
	hands: readonly Lease[],
): Lease[] {
	const all = [...own, ...hands];
	const worth = (lease: Lease, at: number) =>
		2 * Number(RUN_KINDS.has(lease.kind)) + Number(at >= own.length);
	const byEnd = all
		.map((lease, at) => ({ lease, at, worth: worth(lease, at) }))
		.sort(
			(one, other) =>
				Date.parse(other.lease.until) - Date.parse(one.lease.until) ||
				Date.parse(other.lease.since) - Date.parse(one.lease.since) ||
				one.at - other.at,
		);
	const ahead = byEnd.filter((one) => one.worth < HANDS_AHEAD);
	const hands1 = byEnd.filter((one) => one.worth === HANDS_AHEAD);
	const after = byEnd.filter((one) => one.worth > HANDS_AHEAD);
	const kept = new Set<number>();
	let bytes = 0;
	/** Keep each of `some` the bounds still have room for; the rest. */
	const fill = (some: typeof byEnd, most: number, mostBytes: number) =>
		some.filter(({ lease, at }) => {
			const size = lengthOf(lease);
			if (kept.size >= most || bytes + size > mostBytes) return true;
			kept.add(at);
			bytes += size;
			return false;
		});
	fill(ahead, SAID_MOST, SAID_MOST_BYTES);
	const past = fill(
		hands1,
		Math.min(SAID_MOST, kept.size + SAID_MOST / HANDS_SHARE),
		Math.min(SAID_MOST_BYTES, bytes + SAID_MOST_BYTES / HANDS_SHARE),
	);
	const run = after.filter((one) => one.at < own.length);
	const theirs = after.filter((one) => one.at >= own.length);
	fill(run, SAID_MOST, SAID_MOST_BYTES);
	fill(past, SAID_MOST, SAID_MOST_BYTES);
	fill(theirs, SAID_MOST, SAID_MOST_BYTES);
	return all.filter((_, at) => kept.has(at));
}

/**
 * What a session says to its node where the node keeps the folder: the
 * leases it holds, then each current lease of its hands marked with the
 * hand it is of, as far as the node's bounds reach, by one order of
 * worth over both ({@link withinTheList}). Nothing before its own are
 * known.
 *
 * A lease longer than the node keeps one is said with its reason cut,
 * or left out where it is too long even so: the node refuses a whole
 * list for one lease in it, and then keeps none. Lapsed ones are left
 * unsaid, and of the rest as many as the list has room for. No lease
 * is said with half a character in its words.
 */
export function saidWithHands(
	own: readonly Lease[] | undefined,
	hands: readonly Holding[],
	now: number = Date.now(),
): readonly Lease[] | undefined {
	if (own === undefined) return undefined;
	const kept = (leases: readonly Lease[], hand?: string): Lease[] =>
		leases
			.filter((lease) => isCurrent(lease, now))
			.flatMap(
				(lease) =>
					fitted(readable(hand === undefined ? lease : { ...lease, hand })) ??
					[],
			);
	const inOrder = [...hands].sort((one, other) =>
		one.session.localeCompare(other.session),
	);
	return withinTheList(
		kept(own),
		inOrder.flatMap((hand) => kept(hand.leases, hand.session)),
	);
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
			if (!nodeKeeps()) return board.all();
			// Each session's file with its hands' leases apart, and its own
			// from where it keeps it, never the copy its session said.
			const others = board
				.all()
				.flatMap(handsApart)
				.filter((one) => one.session !== session);
			const own = hands.of(session);
			return own === undefined ? others : [...others, own];
		},
		settle() {
			board.settle();
			hands.settle();
		},
	};
}

/** Whether `file`, a name in the hands' folder, is of a hand of `session`. */
export function isHandFileOf(file: string, session: string): boolean {
	return file.startsWith(holdingFileStem(`${session}.hand.`));
}

/**
 * Tell `changed` whenever a file of one of `own`'s hands in the hands'
 * folder at `dir` changes, so the session says its list again as a
 * hand takes or gives up a lease; every file's change while `own` is
 * not yet known, or the folder doesn't say which changed. Answers how
 * to stop. Where the folder can't be made or watched, a hand's leases
 * are said at the session's own next change.
 */
export function watchHands(
	dir: string,
	changed: () => void,
	own: () => string | undefined = () => undefined,
): () => void {
	try {
		mkdirSync(dir, { recursive: true });
		const watcher = watch(dir, (_event, file) => {
			const session = own();
			// The folder is the room's: another session's hands are not its to say.
			if (file === null || session === undefined) return changed();
			if (isHandFileOf(file, session)) changed();
		});
		// A folder taken away under the watch: nothing more is heard of it.
		watcher.on("error", () => {});
		watcher.unref();
		return () => watcher.close();
	} catch {
		return () => {};
	}
}
