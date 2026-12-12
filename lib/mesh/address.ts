/**
 * A peer's addresses: the names it signs with and answers to.
 *
 * People already call a session by its quest, the last six letters of
 * the quest id (P9R1KI), so that is a peer's address, and it survives
 * reloads and restores. A peer can have been on several quests, so the
 * one it has loaded comes first and is what it signs with; any other
 * quest whose README lists the session is an older address, so what was
 * sent to it there still arrives. The last eight characters of the
 * session id are always an address too, which is all a peer on no quest
 * has: the last rather than the first, because a pi session id begins
 * with its start time, and sessions started in the same minute shared a
 * first eight.
 *
 * An older address is only ever a fallback. When another peer signs
 * with it, because that quest is now loaded there, it is that peer's
 * and no longer this one's: a session that once held a quest and moved
 * on must not take the messages its successor sends, as its own, nor
 * what is sent to that successor.
 *
 * Two sessions can have one quest loaded at once, as when a second is
 * opened on it. Both signing with its address, each took the other's
 * messages for its own and heard none of them, and they shared one
 * read marker. So the quest's address is one live peer's: a peer that
 * already signs with it keeps it, and one starting while another live
 * peer signs with it signs with its session's address instead, until
 * that peer ends. Two that both sign with it settle it by how long each
 * has: a presence says since when it signs with its quest's address,
 * and the one that has longer keeps it. A peer that took the address
 * while its holder couldn't be heard, as one resuming before the link
 * to the holder's machine is back, gives it back once the holder is
 * heard: on 25 November one such kept it for having the lower session
 * id, and its quest's orchestrator, on another machine, lost its asks.
 * A holder keeps its time through a reload, a park its marker still
 * stands for, a restart in place and a rollover, so none of them hands
 * the address on. A kill keeps it only where the holder said anything
 * in its last ten minutes, which an idle one seldom has, and a reboot
 * voids a park's marker, so after either the address mostly goes to
 * whichever session is back first. Where any signer says no time, as
 * an older harness's presence doesn't, the lower session id keeps it as
 * it always did, and where two say the same, the lower id too, so none
 * flips back and forth. Times are each machine's own clock, so a clock
 * wrong by more than the gap between two takings picks the wrong one.
 * A stamp is carried through every restart, so one wrong would last:
 * one from before any harness stamped one, as a clock reset at boot
 * writes, isn't believed (`believedSince`). It ranks after every time
 * that is, rather than as no time, lest it put the whole set back on
 * the id rule and win by a lower id, and a peer holding one stamps
 * afresh. A clock ahead only loses, so nothing bounds it. A clock
 * behind by hours, not years, still stands until its session stops
 * holding.
 */

import { readdirSync, readFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { type Owner, sameProcess } from "../core/process/process.ts";
import { regularFileText } from "../internal/carry/beside-record.ts";
import { thisMachine } from "../internal/machine/machine.ts";
import {
	seatKeepsSessions,
	seatNames,
	seatSessionsPath,
} from "../internal/quest/sessions/seat-sessions.ts";
import { isParked } from "../internal/session/park.ts";
import type { ParkedAsk } from "./liveness.ts";

/** Where the quest workflow keeps what addressing reads. */
export interface QuestRecords {
	/** One record per pi session, naming the quest it has loaded. */
	readonly sessions: string;
	/** One folder per quest, each with a README. */
	readonly quests: string;
	/**
	 * The quests' scratches, beside which a carry lays the README of each
	 * quest above the one it brought (internal/quest/workspace/above.ts);
	 * left out, no copy is read.
	 */
	readonly above?: string;
	/** What each session says it is doing (lib/internal/quest/sessions/doing.ts). */
	readonly doing?: string;
	/** The work broker's records of the trees it cut (internal/work-records.ts). */
	readonly trees?: string;
}

/**
 * What every address is minted as, a quest's six or a session's eight,
 * held loosely to six to eight letters or digits in any case: one line,
 * and nothing after it, since `$` without the `m` flag ends the input.
 */
const SHAPE = /^[A-Za-z0-9]{6,8}$/;

/**
 * Whether a name has an address's shape, in any letters, which a
 * presence read from a file keeps its addresses to. The shape guards
 * printing, not identity: `person` and `machine` have it too, and
 * `isAddress` turns those away, and a well-shaped name another process
 * wrote still reads as whoever it names.
 */
export function isAddressShaped(name: string): boolean {
	return SHAPE.test(name);
}

/**
 * The `from` a machine's mycelium node writes, for what the machine itself
 * must say to a session it holds, as that it leaves at a set time. It is
 * never the person's word, so it carries no act.
 */
export const FROM_MACHINE = "machine";

/**
 * The `from` mycelium's node writes for what the person asked through it,
 * as `mycelium carry` steers each session with.
 */
export const FROM_PERSON = "person";

/**
 * Whether `by` can be a peer's address, in any letters: the one rule
 * for a name a reply or a carry may act on as a peer's. The person's
 * and the machine's own names fit an address's shape, so each is
 * refused by name, in any letters. Here beside the shape, rather than
 * where steers are read, so a reader needing only this pulls in
 * nothing of carries or the machine.
 */
export function isAddress(by: string): boolean {
	const lower = by.toLowerCase();
	return isAddressShaped(by) && lower !== FROM_PERSON && lower !== FROM_MACHINE;
}

/**
 * How the node names itself when it says what it refused a lane on a
 * room, as `mycelium@osprey` (a dash in the machine's name written as
 * an underscore), or as `machine` (FROM_MACHINE).
 */
const NODE_SPEAKS = /^(?:mycelium@[A-Za-z0-9._-]+|machine)$/i;

/**
 * Whether `from` is how a machine's node signs what it says itself.
 * No cell goes by it, so nothing said back to it is read by anyone.
 */
export function saidByNode(from: string): boolean {
	return NODE_SPEAKS.test(from);
}

/** What the node says of a message it refused for signing as another's. */
const HELD_ELSEWHERE =
	/\bsigned as ([A-Za-z0-9]{6,8}), which a session on another machine answers to\b/;

/**
 * The address the node says a session on another machine answers to,
 * when `message` is its word to the session whose address is `own`
 * that it refused words signed with it; else nothing. A room links only
 * to some machines, so a second lane of a quest may not see the session
 * already holding the quest's address, and signs with it: on 3 December
 * the desktop's node refused DC1DC38C's words as 5UTLKM's from 04:00.
 *
 * Taken only from the node's names and only when sent to `own` alone,
 * so a word to the quest's address never makes its real holder give it
 * up. A planted file could still make one lane stop answering to its
 * quest until it restarts, which the account that can plant it can do
 * by other means.
 */
export function heldElsewhereIn(
	message: {
		readonly from: string;
		readonly to: readonly string[];
		readonly text: string;
	},
	own: string,
): string | undefined {
	if (!NODE_SPEAKS.test(message.from)) return undefined;
	const toOwn = `@${own}`.toUpperCase();
	const toOwnAlone =
		message.to.length > 0 &&
		message.to.every((to) => to.toUpperCase() === toOwn);
	if (!toOwnAlone) return undefined;
	const address = HELD_ELSEWHERE.exec(message.text)?.[1];
	return address === undefined || !isAddress(address)
		? undefined
		: address.toUpperCase();
}

/** The address a quest gives a peer: its id's last six letters. */
export function questAddress(questId: string): string {
	return (questId.split("-").pop() ?? questId).toUpperCase();
}

/**
 * Every address this session's peer answers to, its signature first.
 *
 * `older` are the addresses of the quests that list it, which reading
 * every README finds, so a caller that asks often passes them in once
 * found; `claimed` are those other peers sign with, which it gives up.
 *
 * `unsigned` are the addresses it no longer signs with though it
 * still answers to them: a node it can't see refused words signed so
 * (`heldElsewhereIn`). Where the one it would sign with is among
 * them, its own address goes first, as what it signs with, and that
 * one next (`heldBy`), whether it is its loaded quest's or an older
 * quest's it signs with for want of one.
 */
export function addressesOf(
	sessionId: string,
	records: QuestRecords,
	older: readonly string[] = olderAddresses(sessionId, records),
	claimed: ReadonlySet<string> = new Set(),
	yielded = false,
	unsigned: ReadonlySet<string> = new Set(),
): string[] {
	const own = sessionAddress(sessionId);
	const signing = loadedAddress(sessionId, records);
	// Its own address goes last, once, though an older list (its own last
	// presence's) already ends with it.
	const kept = older.filter(
		(address) =>
			address !== signing && address !== own && !claimed.has(address),
	);
	const others = [...(signing && !yielded ? [signing] : []), ...kept];
	const first = others[0];
	return first !== undefined && unsigned.has(first)
		? [own, ...others]
		: [...others, own];
}

/**
 * The address a peer holds as its work's: the one it signs with, or,
 * where it signs as itself and lists more, the one listed next, which
 * it would sign with had a node it can't see not refused words signed
 * so (`addressesOf`). Its own address is listed last, once, in every
 * other case, so one first with another after it says nothing else.
 * The rules for which one live peer holds an address read this, never
 * the first address alone, or a peer signing as itself would hold its
 * quest's address beside whoever took it next.
 */
export function heldBy(one: {
	readonly session: string;
	readonly addresses: readonly string[];
}): string | undefined {
	const [first, next] = one.addresses;
	return next !== undefined && first === sessionAddress(one.session)
		? next
		: first;
}

/**
 * The address a session always has: the last eight characters of its
 * id, the last because a pi session id begins with its start time.
 *
 * Mycelium keeps a copy of this rule (`sessions_own` in its
 * `src/link/mod.rs`, mycelium #834): a node tells a room's session at
 * the address it works out so, where the session's presence lists it.
 * A change here needs the same change there.
 */
export function sessionAddress(sessionId: string): string {
	return sessionId.replace(/-/g, "").slice(-8).toUpperCase();
}

/** The address of the quest this session has loaded, if it has one. */
export function loadedAddress(
	sessionId: string,
	records: QuestRecords,
): string | undefined {
	const loaded = loadedQuest(sessionId, records.sessions);
	return loaded ? questAddress(loaded) : undefined;
}

/**
 * No harness stamped a holding's time before November 2026, when
 * presences began to say one, so an earlier one is a clock not yet set.
 */
const EARLIEST_SIGNS_SINCE = Date.parse("2026-11-01T00:00:00.000Z");

/**
 * A holding's time where it could be true, and none before any harness
 * stamped one, since a stamp is carried through every restart and a
 * wrong one would otherwise last as long as its session. Judged from
 * the time alone, so every peer judges it alike.
 */
export function believedSince(since: string | undefined): string | undefined {
	return since !== undefined && Date.parse(since) >= EARLIEST_SIGNS_SINCE
		? since
		: undefined;
}

/** Where a holding's time ranks: as it says, or after every one believed. */
function rankOf(since: string): number {
	const believed = believedSince(since);
	return believed === undefined
		? Number.POSITIVE_INFINITY
		: Date.parse(believed);
}

/**
 * The live peer this session leaves its quest's address to, if any: one
 * already signing with it, when this session is not; or, when both are,
 * one that has signed with it longer than `signsSince`, or, where a time
 * is missing or the same, one whose session id is lower. A session with
 * a time kept from before its restart contests the address before it
 * signs again, but only against signers that say one too. A time that
 * can't be true ranks after every one that can, by id among themselves.
 */
export function yieldsTo<
	One extends {
		readonly session: string;
		readonly addresses: readonly string[];
		readonly signsSince?: string;
	},
>(
	session: string,
	signing: string | undefined,
	signingNow: boolean,
	live: readonly One[],
	signsSince?: string,
): One | undefined {
	if (signing === undefined) return undefined;
	const signers = live
		.filter((one) => one.session !== session && heldBy(one) === signing)
		.sort((one, other) => one.session.localeCompare(other.session));
	// Times settle it only when every signer says one: one timeless signer
	// puts all of them back on the old rule, so every peer, old harness or
	// new, ranks the same live set the same way and none of three cycles.
	// One that can't be true still says a time, so it stays on the time
	// rule, ranked last: by time, then id, one order every peer computes.
	if (
		signsSince !== undefined &&
		signers.every((one) => one.signsSince !== undefined)
	) {
		const mine = rankOf(signsSince);
		return signers.find((one) => {
			const theirs = rankOf(one.signsSince ?? signsSince);
			return theirs < mine || (theirs === mine && one.session < session);
		});
	}
	return signers.find((one) => !signingNow || one.session < session);
}

/**
 * Since when a peer signs with its quest's address once its addresses
 * are settled: the time it already held it from, or `now` when it has
 * just taken it or held it from a time that can't be true, and none once
 * it signs as itself. A clock still reading before any could be stamps
 * all the same, which ranks last, rather than saying no time, which
 * would put every signer back on the id rule; it keeps that first stamp
 * until the clock is set, rather than rewriting its presence each time.
 */
export function signingSince(
	signing: string | undefined,
	addresses: readonly string[],
	heldSince: string | undefined,
	now: number,
): { address: string; since: string } | undefined {
	if (signing === undefined || addresses[0] !== signing) return undefined;
	const stamp = new Date(now).toISOString();
	const unset = believedSince(stamp) === undefined;
	return {
		address: signing,
		since: believedSince(heldSince) ?? (unset ? (heldSince ?? stamp) : stamp),
	};
}

/**
 * How long before a start its session's last presence may say it ended,
 * or last said anything, and still be a restart: a restart in place and
 * a rollover end the old process through the same path a quit does,
 * moments before the new one starts, while a quit reopened later is a
 * new start, and so is a kill come back from long after.
 */
export const RESTARTED_WITHIN_MS = 10 * 60_000;

/**
 * The address a session's last presence signed with and since when, when
 * it said a time and stopped no longer than a restart before `now`: what
 * its peer keeps of its holding through its own restart. A session ended
 * for good says when. One that never stopped counting as there, as
 * liveness.ts counts it, kept signing, so nobody took the address
 * meanwhile and it keeps its time: written by this very process (`owner`),
 * as a reload leaves it, or parked while its marker stands (`parked`),
 * which a reboot voids. Any other said nothing, killed, so its last word
 * (`at`) bounds it, lest one back hours after a crash take the address
 * from the peer that held it since; a word dated ahead by more than the
 * bound, from a clock set wrong, bounds it too. A time that can't be
 * true keeps nothing (`believedSince`).
 */
export function signedSince(
	presence:
		| {
				readonly session?: string;
				readonly addresses: readonly string[];
				readonly signsSince?: string;
				readonly ended?: string;
				readonly at: string;
				readonly state?: string;
				readonly owner?: Owner;
		  }
		| undefined,
	now: number,
	still: { readonly owner?: Owner; readonly parked?: ParkedAsk } = {},
): { address: string; since: string } | undefined {
	if (presence === undefined) return undefined;
	const address = presence.addresses[0];
	const since = believedSince(presence.signsSince);
	if (address === undefined || since === undefined) return undefined;
	const parked = still.parked ?? isParked;
	const stood =
		presence.ended === undefined &&
		(ownedBy(presence.owner, still.owner) ||
			(presence.state === "parked" &&
				presence.session !== undefined &&
				parked(presence.session)));
	if (stood) return { address, since };
	const stopped = Date.parse(presence.ended ?? presence.at);
	return Math.abs(now - stopped) <= RESTARTED_WITHIN_MS
		? { address, since }
		: undefined;
}

/** Whether a presence's owner is the process `owner` names, in its boot. */
function ownedBy(said: Owner | undefined, owner: Owner | undefined): boolean {
	return (
		said !== undefined &&
		owner !== undefined &&
		said.pid === owner.pid &&
		said.bootId === owner.bootId &&
		sameProcess(said.startedAt, owner.startedAt)
	);
}

/**
 * The addresses of every quest whose README lists this session, which
 * means reading every README: hundreds of them on a long-used machine.
 */
export function olderAddresses(
	sessionId: string,
	records: QuestRecords,
): string[] {
	return questsListing(sessionId, records.quests).map(questAddress);
}

/**
 * The addresses a peer still answers to, given what every peer signs
 * with: its own signature, and none another peer signs with.
 */
export function answeringTo(
	peer: { readonly session: string; readonly addresses: readonly string[] },
	everyone: readonly {
		readonly session: string;
		readonly addresses: readonly string[];
	}[],
): string[] {
	const claimed = signaturesOfOthers(peer.session, everyone);
	return peer.addresses.filter(
		(address, at) => at === 0 || !claimed.has(address),
	);
}

/**
 * What every peer but this session signs with, and what one of them
 * signing as itself still holds (`heldBy`).
 */
export function signaturesOfOthers(
	session: string,
	everyone: readonly {
		readonly session: string;
		readonly addresses: readonly string[];
	}[],
): Set<string> {
	return new Set(
		everyone
			.filter((one) => one.session !== session)
			.flatMap((one) => [one.addresses[0], heldBy(one)])
			.filter((address): address is string => address !== undefined),
	);
}

/**
 * The peers a message opens by naming, as "P9R1KI: may I…" or
 * "@P9R1KI @WCJQSG the schema…", by the address each signs with: the
 * peers it is for. Sent to a group they share, it would cost every
 * other member its words to learn it was not for them. Nothing when
 * the opening names anything but other peers, as a sender signing its
 * own message ("WCJQSG: the shape suits…") does.
 */
export function namedAtStart(
	text: string,
	session: string,
	everyone: readonly {
		readonly session: string;
		readonly addresses: readonly string[];
	}[],
): string[] {
	const opening =
		/^\s*((?:@?[A-Za-z0-9]+(?:\s*,\s*|\s+and\s+|\s*&\s*|\s+))*@?[A-Za-z0-9]+)\s*:/.exec(
			text,
		)?.[1] ?? /^\s*((?:@[A-Za-z0-9]+[\s,]+)*@[A-Za-z0-9]+)\b/.exec(text)?.[1];
	if (opening === undefined) return [];
	const names = opening
		.split(/\s*,\s*|\s+and\s+|\s*&\s*|\s+/)
		.map((name) => name.replace(/^@/, "").toUpperCase());
	const others = everyone.filter((one) => one.session !== session);
	const meant = names.map(
		(name) =>
			others.find((one) => answeringTo(one, everyone).includes(name))
				?.addresses[0],
	);
	return meant.every((address) => address !== undefined)
		? [...new Set(meant as string[])]
		: [];
}

/** The id of the quest this session has loaded, when its record says. */
export function loadedQuest(
	sessionId: string,
	sessions: string,
): string | undefined {
	try {
		const record: unknown = JSON.parse(
			readFileSync(join(sessions, `${sessionId}.json`), "utf8"),
		);
		const quest = (record as { quest?: unknown } | null)?.quest;
		return typeof quest === "string" ? quest : undefined;
	} catch {
		return undefined;
	}
}

/** How many READMEs the reading off the thread holds open at once. */
const READMES_AT_ONCE = 32;

/**
 * `olderAddresses`, read off the thread: the READMEs are read by
 * libuv's pool, a few at a time, so a start that already knows what it
 * answered to before needn't wait on hundreds of reads. One unreadable
 * README, or no quest store, names nothing, as on the thread. Once
 * `stopped` says so, as when its peer is disposed, it reads no more
 * batches and answers what it found so far.
 */
export async function olderAddressesOff(
	sessionId: string,
	records: QuestRecords,
	stopped: () => boolean = () => false,
): Promise<string[]> {
	let ids: string[] = [];
	try {
		ids = await readdir(records.quests);
	} catch {
		// No quest store: the session id alone addresses the peer.
	}
	const listing: string[] = [];
	// A room keeps its own sessions beside each README (seat-sessions.ts).
	const machine = seatKeepsSessions() ? thisMachine() : undefined;
	const beside = (id: string): Promise<boolean> =>
		machine === undefined
			? Promise.resolve(false)
			: regularFileText(
					seatSessionsPath(join(records.quests, id), machine),
				).then(
					(read) => "text" in read && read.text.includes(sessionId),
					// None kept there, or none readable.
					() => false,
				);
	for (let at = 0; at < ids.length && !stopped(); at += READMES_AT_ONCE) {
		const batch = ids.slice(at, at + READMES_AT_ONCE);
		const lists = await Promise.all(
			batch.map((id) =>
				readFile(join(records.quests, id, "README.md"), "utf8")
					.then(
						(text) => text.includes(sessionId),
						// No README there, or none readable: it names nobody.
						() => false,
					)
					.then((listed) => listed || beside(id)),
			),
		);
		listing.push(...batch.filter((_, index) => lists[index]));
	}
	return listing.map(questAddress);
}

/** Every quest whose README lists this session. */
function questsListing(sessionId: string, quests: string): string[] {
	let ids: string[] = [];
	try {
		ids = readdirSync(quests);
	} catch {
		// No quest store: the session id alone addresses the peer.
	}
	// A room keeps its own sessions beside each README (seat-sessions.ts).
	const machine = seatKeepsSessions() ? thisMachine() : undefined;
	const readme = (id: string): boolean => {
		try {
			return readFileSync(join(quests, id, "README.md"), "utf8").includes(
				sessionId,
			);
		} catch {
			return false;
		}
	};
	return ids.filter(
		(id) =>
			readme(id) ||
			(machine !== undefined &&
				seatNames(join(quests, id), machine, sessionId)),
	);
}
