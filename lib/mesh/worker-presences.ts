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
 * answers what it published, its own process as the owner, alone and
 * in every listing, so a look at who is there finds the session as it
 * said itself rather than as the node wrote it, and says nothing again
 * for the difference. A presence it lets go, as a session carried on
 * from an earlier one lets that one's go, reads as gone at once,
 * though the node removes the file in its own time.
 *
 * The node removes a session's file as its connection closes, and a
 * reload closes it. So what the session last said is left in its log
 * as its runtime ends ({@link PRESENCE_KEPT}), and its next start takes
 * its groups, stops and the rest from there where the folder holds no
 * file of it ({@link heldBefore}): with nothing kept, a session that
 * reloaded on a room came back in none of the groups it had joined.
 *
 * What the log keeps stands in for a file, so it is held to what a
 * file was. It is kept as the session's end leaves a file
 * ({@link presenceToKeep}): as said through a reload or a park, saying
 * it ended where a plain pi ended, and not at all where a hosted
 * conversation closed. It counts on the machine that kept it, for as
 * long as a file would have stood, and once: a start that finds one
 * marks it taken ({@link keptWaits}), so a runtime that dies with
 * nothing kept comes back from nothing, never from the presence of a
 * shutdown before it (the round on #2886).
 */

import { isRecord } from "../internal/record.ts";
import { type Presence, type Presences, presenceFrom } from "./presence.ts";
import { ENDED_MS, KEEP_MS } from "./retention.ts";
import type { WorkerLink } from "./worker-link.ts";

/** The log entry a session leaves of the presence it last said as its runtime ends. */
export const PRESENCE_KEPT = "mesh-presence-kept";

/** What a {@link PRESENCE_KEPT} entry holds of a presence. */
export interface KeptPresence {
	/** The presence the session last said. */
	readonly presence: Presence;
	/** When it was kept. */
	readonly at: string;
	/** The machine it was kept on. */
	readonly machine: string;
}

/** How a runtime ended, as far as its presence goes. */
export interface RuntimeEnd {
	/** A reload, which the same session carries on from. */
	readonly reload: boolean;
	/** Whether a host runs the conversation. */
	readonly hosted: boolean;
	/** Whether the session parked, and is still there to wake. */
	readonly parked: boolean;
}

/**
 * What a session leaves in its log of the presence it last `said` as
 * its runtime ends, which is what its file would have said where the
 * folder was its own: the presence as said through a reload or a park,
 * one saying it ended where a plain pi ended, so its hold on an address
 * is bounded as an ended file's is, and nothing where a hosted
 * conversation closed, whose presence goes with it.
 */
export function presenceToKeep(
	said: Presence,
	end: RuntimeEnd,
	machine: string,
	now: number = Date.now(),
): KeptPresence | undefined {
	const at = new Date(now).toISOString();
	if (end.reload || end.parked) return { presence: said, at, machine };
	if (end.hosted) return undefined;
	return { presence: { ...said, ended: said.ended ?? at }, at, machine };
}

/**
 * Whether the newest {@link PRESENCE_KEPT} entry among `entries` keeps
 * a presence no start has marked taken yet.
 */
export function keptWaits(entries: readonly unknown[]): boolean {
	const newest = newestKept(entries);
	return isRecord(newest?.data) && newest.data.presence !== undefined;
}

/**
 * The presence the newest {@link PRESENCE_KEPT} entry among `entries`
 * says `session` last said; none where no entry says, or the newest
 * names another session, doesn't read as a presence, was kept on
 * another machine than `machine`, or is older than a file of it would
 * have stood: a week where it holds stops, else a day.
 */
export function presenceKeptIn(
	entries: readonly unknown[],
	session: string,
	machine: string,
	now: number = Date.now(),
): Presence | undefined {
	const data = newestKept(entries)?.data;
	if (!isRecord(data)) return undefined;
	const kept = presenceFrom(data.presence);
	if (kept?.session !== session || data.machine !== machine) return undefined;
	const at = typeof data.at === "string" ? Date.parse(data.at) : Number.NaN;
	const lasts = (kept.stops?.length ?? 0) > 0 ? KEEP_MS : ENDED_MS;
	// One with no time it was kept is of no age that counts.
	return now - at <= lasts ? kept : undefined;
}

function newestKept(
	entries: readonly unknown[],
): { data?: unknown } | undefined {
	for (let at = entries.length - 1; at >= 0; at--) {
		const entry = entries.at(at);
		if (isKept(entry)) return entry;
	}
	return undefined;
}

function isKept(entry: unknown): entry is { data?: unknown } {
	return (
		isRecord(entry) &&
		entry.type === "custom" &&
		entry.customType === PRESENCE_KEPT
	);
}

/**
 * `presences` as `session` reads them when it starts again where a
 * node keeps its file: its own presence is what the folder holds, or,
 * where that holds none since the node removed it with the session's
 * last connection, what its log says it `kept`. What it says from
 * then on is read first, as it holds that; what its log kept goes once
 * it lets its own presence go, and is never in a listing: a presence
 * from its log is where it takes up from, not one anybody was said.
 */
export function heldBefore(
	presences: Presences,
	session: string,
	kept: Presence | undefined,
): Presences {
	if (kept === undefined) return presences;
	let before: Presence | undefined = kept;
	return {
		...presences,
		of: (asked) =>
			presences.of(asked) ?? (asked === session ? before : undefined),
		forget(asked) {
			if (asked === session) before = undefined;
			presences.forget(asked);
		},
	};
}

/**
 * This session's presences over `link`: each it publishes said to the
 * node, so the node counts the session for as long as the link holds.
 * While `nodeKeeps` says the folder is the node's, a publish is held in
 * memory and never written, and nothing is removed or expired from
 * the folder, a presence it forgets only read as gone; where it isn't,
 * `local` is written as any pi writes it.
 */
export function presentedPresences(
	local: Presences,
	link: Pick<WorkerLink, "present">,
	nodeKeeps: () => boolean = () => false,
): Presences {
	// What this session published and never wrote, by its session.
	const held = new Map<string, Presence>();
	// When the newest presence of each session it let go was said: the
	// node's file of it stands until the node removes it, and reads as
	// gone meanwhile. One said later is the session's again, elsewhere.
	const letGo = new Map<string, number>();
	const gone = (one: Presence): boolean => {
		const at = letGo.get(one.session);
		return at !== undefined && !(Date.parse(one.at) > at);
	};
	// The folder's presences as this session reads them: what it holds
	// in place of the node's writing of it, what it holds that the folder
	// doesn't yet, and nothing it let go.
	const asRead = (listed: Presence[]): Presence[] => {
		if (held.size === 0 && letGo.size === 0) return listed;
		const there = new Set(listed.map((one) => one.session));
		// The node removed a file: nothing of it is left to read as gone.
		for (const session of letGo.keys()) {
			if (!there.has(session)) letGo.delete(session);
		}
		return [
			...listed
				.filter((one) => !gone(one))
				.map((one) => held.get(one.session) ?? one),
			...[...held.values()].filter((one) => !there.has(one.session)),
		];
	};
	return {
		...local,
		of(session) {
			const own = held.get(session);
			if (own !== undefined) return own;
			const there = local.of(session);
			return there !== undefined && gone(there) ? undefined : there;
		},
		publish(presence: Presence) {
			letGo.delete(presence.session);
			if (nodeKeeps()) {
				held.set(presence.session, presence);
			} else {
				// A folder that became this account's again is written again.
				held.delete(presence.session);
				local.publish(presence);
			}
			link.present(presence);
		},
		all: () => asRead(local.all()),
		listed: async () => asRead(await local.listed()),
		forget(session: string) {
			const own = held.get(session);
			held.delete(session);
			if (!nodeKeeps()) {
				local.forget(session);
				return;
			}
			// The node removes a session's file, as its connection closes or
			// another session is said on it; until then it reads as gone.
			const said = [own?.at, local.of(session)?.at]
				.map((at) => (at === undefined ? Number.NaN : Date.parse(at)))
				.filter((at) => !Number.isNaN(at));
			if (said.length > 0) letGo.set(session, Math.max(...said));
		},
		expire(before: number) {
			if (!nodeKeeps()) local.expire(before);
		},
	};
}
