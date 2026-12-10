/**
 * The groups a session joined and the peers it stopped, kept in its log
 * so they go where its log goes.
 *
 * Both stand in the session's presence (peer.ts), and a presence is a
 * file of the machine it runs on: a carry takes the session's log to
 * another machine and no presence with it. So a carried session arrived
 * in none of the groups it had joined, hearing nothing sent there, and
 * reachable again by every peer it had stopped, and nothing said so.
 *
 * So whenever what its presence says of the two differs from what the
 * log last kept, the log keeps them with the machine they were said on
 * and the session that said them ({@link HEARD_KEPT},
 * {@link heardKeeper}), and a start reads the newest entry
 * ({@link heardCarriedIn}) as one of four:
 *
 * - carried: another machine kept it, and this machine's own record of
 *   the session's arrival names that machine. The start joins its
 *   groups, and leaves those a presence here held beyond them only
 *   where the log holds an entry kept here, since a presence older
 *   than any entry holds groups no entry could say it left.
 * - gone: this machine kept it, naming the session, and no presence of
 *   the session is left here. The start joins its groups. Where a
 *   presence stands, it is what holds, as before.
 * - untold: another machine kept it and nothing here says the session
 *   came from there, as where a pi that keeps none ran it between.
 *   The start takes none up and names them.
 * - unnamed: this machine kept it, naming no session, as every entry
 *   kept before they named theirs. The start takes none up and names
 *   those that don't stand here, a presence standing or not.
 *
 * An entry is its session's alone. pi forks a session by copying its
 * log under a new id, so a fork's log holds every entry of the one it
 * forked from, and a fork runs beside that one: reading them as its
 * own, it joined that session's groups and was told its presence was
 * gone. So an entry naming another session than the one that starts,
 * or the one its log rolled over from, is no entry, and the fork
 * keeps its own from its first start. An entry naming none, as every
 * one kept before they named theirs, is read on another machine as
 * before, where the arrival's record vouches for the session; on the
 * machine that kept it, nothing tells a fork's log from its session's,
 * so it is no ground for joining. Unread there, a session whose
 * presence was gone lost its groups and stops with no word, and its
 * start kept an empty entry over the only copy of them: so it is
 * read as unnamed, and the session is told which it had. The cost: a
 * fork of such a log is told once of groups and stops that were its
 * parent's, which the words say they may be. And a fork of such a
 * log, carried to another machine as itself, still reads that entry
 * as carried.
 *
 * No start sets or lifts a stop from its log. A stop is told to the
 * peer it is set on, and a log can't say which peer goes by an address
 * on another machine, so the session is told which it had set and sets
 * them again itself. The cost: a carried session can be reached by a
 * peer it had stopped until it does.
 *
 * A log is carried whole and read as its session's own, so an entry is
 * held to what a presence may say and no further: a group by its shape
 * and length, a stop by its address's shape and a time that parses, its
 * session left off where it is no plain id, and each list to a count,
 * with how many were dropped told once. An entry that holds no list of
 * either is read as no entry. A written entry naming the machine the
 * session did arrive from can therefore make it hear a group, as the
 * session itself could have: the same reach a presence file written
 * beside it has always had.
 *
 * Both sides hold it: the pi that leaves writes the entry and the pi
 * that starts reads it, each from the harness it was started with.
 */

import { isMachineName } from "../internal/machine/machine.ts";
import { isRecord } from "../internal/record.ts";
import { count, noun, verb } from "../ui/count.ts";
import { isAddressShaped } from "./address.ts";
import { groupNamed, isJoinable } from "./group.ts";
import { MOST_GROUPS } from "./presence.ts";
import { type Stop, stopsFrom } from "./stop.ts";

/** The log entry that keeps a session's joined groups and its stops. */
export const HEARD_KEPT = "mesh-heard-kept";

/**
 * The most stops an entry is read with: as many as the groups a
 * presence may name, a bound chosen and not one measured.
 */
export const MOST_STOPS_KEPT = MOST_GROUPS;

/** A session's id as a stop may name it: plain, and no longer than this. */
const SESSION = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** The longest name an entry's machine is read by: a host name's. */
const LONGEST_MACHINE = 253;

/** What a {@link HEARD_KEPT} entry holds. */
export interface KeptHeard {
	/** The groups it joined itself, set aside or not. */
	readonly joined: readonly string[];
	/** The stops it set. */
	readonly stops: readonly Stop[];
	/** When they were kept. */
	readonly at: string;
	/** The machine they were said on. */
	readonly machine: string;
	/**
	 * The session that kept them. None in an entry from before entries
	 * named one.
	 */
	readonly session?: string;
}

/** What a start reads from its log, and how it stands to this machine. */
export interface CarriedHeard {
	/** None where it left its last group there. */
	readonly joined: readonly string[];
	/** None where it lifted its last stop there. */
	readonly stops: readonly Stop[];
	/** The machine that kept them. */
	readonly machine: string;
	/** How many names the entry held that no group or stop goes by. */
	readonly dropped: number;
	/**
	 * Carried from the machine that kept them, as this machine's record
	 * of its arrival says; kept here by a presence since gone; kept
	 * elsewhere with nothing here saying it came from there; or kept
	 * here in an entry that names no session.
	 */
	readonly from: "carried" | "gone" | "untold" | "unnamed";
	/** Whether the log holds an entry kept on the machine it starts on. */
	readonly known: boolean;
}

/** What a start knows of its session on the machine it starts on. */
export interface StartedOn {
	/** The session that starts. */
	readonly session: string;
	/** The session its log rolled over from, where it did. */
	readonly previous?: string;
	/** Whether a presence of the session stood here as it started. */
	readonly stood: boolean;
	/** The machine this one records the session last arrived from. */
	readonly arrivedFrom: () => string | undefined;
}

/** What a start did with what it read, for what it then says. */
export interface TakenUp {
	/** The entry's groups it isn't in after, taken up or not. */
	readonly refused: readonly string[];
	/** The groups a presence here held that it left. */
	readonly left: readonly string[];
	/** The groups a presence here held beyond the entry's, kept. */
	readonly stayed: readonly string[];
	/** The addresses the entry holds a stop on that none stands on here. */
	readonly unset: readonly string[];
	/** The addresses a stop stands on here that the entry holds none on. */
	readonly standing: readonly string[];
}

/**
 * What the log keeps of `joined` and `stops` said on `machine` by
 * `session`.
 */
export function heardToKeep(
	joined: readonly string[],
	stops: readonly Stop[],
	machine: string,
	session?: string,
	now: number = Date.now(),
): KeptHeard {
	return {
		joined: [...joined],
		stops: [...stops],
		at: new Date(now).toISOString(),
		machine,
		...(session === undefined ? {} : { session }),
	};
}

/**
 * What a session starting on `machine` reads from its log: the groups
 * and stops the newest {@link HEARD_KEPT} entry among `entries` holds,
 * none among them, and how it stands to this machine. Nothing where
 * the log keeps none; where the newest names no machine, holds no
 * list of either, or names another session than the one that starts
 * or the one it rolled over from; or where this machine kept it
 * naming the session and a presence of the session stood here, which
 * then holds what stands.
 */
export function heardCarriedIn(
	entries: readonly unknown[],
	machine: string,
	on: StartedOn,
): CarriedHeard | undefined {
	const newest = newestKept(entries);
	if (newest === undefined || !mayBeOf(newest.session, on)) return undefined;
	const kept = heldToCount(newest);
	if (newest.machine === machine) {
		// Whatever stands: a start that couldn't be told leaves a presence
		// and the entry, and the next has to tell what the first didn't.
		if (newest.session === undefined) {
			return { ...kept, from: "unnamed", known: true };
		}
		return on.stood ? undefined : { ...kept, from: "gone", known: true };
	}
	return {
		...kept,
		from: on.arrivedFrom() === newest.machine ? "carried" : "untold",
		known: entries.some((entry) => {
			const one = isKeptEntry(entry) ? saidIn(entry) : undefined;
			return one?.machine === machine && mayBeOf(one.session, on);
		}),
	};
}

/**
 * Whether a start takes up none of what it read (`carried`) and only
 * says it: nothing here says the session came from where it was kept,
 * or nothing in it says whose it is.
 */
export function takesNoneUp(carried: CarriedHeard): boolean {
	return carried.from === "untold" || carried.from === "unnamed";
}

/**
 * Whether an entry naming `session` may be the starting session's:
 * it names that one, the one its log rolled over from, or none.
 */
function mayBeOf(session: string | undefined, on: StartedOn): boolean {
	return (
		session === undefined || session === on.session || session === on.previous
	);
}

/**
 * Keeps in the log, through `write`, what `session` on `machine`
 * joined and stopped each time it is handed them, unless the log's
 * newest entry among `entries` already keeps the same as said there
 * by it, or it holds none in a log that never kept any. So over an
 * entry naming another session or none, it keeps its own at once,
 * also where it holds none.
 */
export function heardKeeper(
	entries: readonly unknown[],
	machine: string,
	session: string,
	write: (kept: KeptHeard) => void,
): (joined: readonly string[], stops: readonly Stop[]) => void {
	const newest = newestKept(entries);
	const kept = newest ? heldToCount(newest) : undefined;
	let last = kept
		? keyOf(kept.joined, kept.stops, kept.machine, newest?.session)
		: keyOf([], [], machine, session);
	return (joined, stops) => {
		const key = keyOf(joined, stops, machine, session);
		if (key === last) return;
		write(heardToKeep(joined, stops, machine, session));
		last = key;
	};
}

function keyOf(
	joined: readonly string[],
	stops: readonly Stop[],
	machine: string,
	session: string | undefined,
): string {
	return JSON.stringify([
		machine,
		session ?? null,
		[...joined].sort(),
		stops.map(({ address, session, at, why }) => [address, session, at, why]),
	]);
}

/** What a {@link HEARD_KEPT} entry says, where it reads as one. */
interface Said {
	readonly machine: string;
	readonly joined: readonly unknown[];
	readonly stops: readonly unknown[];
	/** The session it names, where it names one. */
	readonly session?: string;
}

/** Whether `entry` is a {@link HEARD_KEPT} entry, whatever it holds. */
function isKeptEntry(entry: unknown): entry is { readonly data?: unknown } {
	return (
		isRecord(entry) &&
		entry.type === "custom" &&
		entry.customType === HEARD_KEPT
	);
}

/**
 * What a {@link HEARD_KEPT} `entry` says: nothing where it names no
 * machine a machine can be named by, holds no list of either, or names
 * a session by anything but a plain id.
 */
function saidIn(entry: { readonly data?: unknown }): Said | undefined {
	const data = entry.data;
	if (
		!isRecord(data) ||
		!isMachineName(data.machine) ||
		data.machine.length > LONGEST_MACHINE ||
		!Array.isArray(data.joined) ||
		!Array.isArray(data.stops)
	) {
		return undefined;
	}
	const said = {
		machine: data.machine,
		joined: data.joined,
		stops: data.stops,
	};
	const session = data.session;
	if (session === undefined) return said;
	return typeof session === "string" && SESSION.test(session)
		? { ...said, session }
		: undefined;
}

/** What the newest {@link HEARD_KEPT} entry says, where it reads as one. */
function newestKept(entries: readonly unknown[]): Said | undefined {
	for (let at = entries.length - 1; at >= 0; at--) {
		const entry = entries.at(at);
		if (isKeptEntry(entry)) return saidIn(entry);
	}
	return undefined;
}

/** What an entry holds, held to shape and count. */
type Held = Pick<CarriedHeard, "joined" | "stops" | "machine" | "dropped">;

/** The groups and stops an entry `said`, held to shape and count. */
function heldToCount(said: Said): Held {
	const groups = [
		...new Set(
			said.joined.filter(
				(one): one is string =>
					typeof one === "string" && groupNamed(one) === one && isJoinable(one),
			),
		),
	];
	const joined = groups.slice(0, MOST_GROUPS).sort();
	const sound = stopsFrom(said.stops)
		.filter(
			(one, index, all) =>
				isAddressShaped(one.address) &&
				one.address === one.address.toUpperCase() &&
				!Number.isNaN(Date.parse(one.at)) &&
				all.findIndex((other) => other.address === one.address) === index,
		)
		.map(({ session, ...stop }) =>
			session !== undefined && SESSION.test(session)
				? { ...stop, session }
				: stop,
		);
	const stops = sound.slice(0, MOST_STOPS_KEPT);
	return {
		joined,
		stops,
		machine: said.machine,
		dropped:
			said.joined.length - joined.length + (said.stops.length - stops.length),
	};
}

/**
 * What a session is told once of what its log kept (`carried`) and
 * what its start did with it (`taken`): the groups it is in again,
 * those it couldn't join, those it left or kept here, the stops it has
 * to set again, and how many names were dropped. Where nothing says it
 * was carried from the machine that kept them, or the entry kept here
 * names no session, which of its groups it isn't in and which of its
 * stops don't stand here, having taken none up. Nothing where there is
 * none of these to tell.
 */
export function heardSaid(
	carried: CarriedHeard,
	taken: TakenUp,
): string | undefined {
	const dropped =
		carried.dropped === 0
			? []
			: [
					`${count(carried.dropped, "name")} its log kept ${verb(carried.dropped, "was", "were")} left out, as no group or stop goes by ${noun(carried.dropped, "it", "them")}, or more were kept than a peer may hold.`,
				];
	if (takesNoneUp(carried)) {
		const here = carried.from === "unnamed";
		const groups = taken.refused.join(", ");
		const stops = taken.unset.join(", ");
		const parts = [
			...(taken.refused.length === 0
				? []
				: [
						here
							? `Its log holds as joined ${groups}, which it is not in: mesh_join joins one.`
							: `It had joined ${groups} there: mesh_join joins one.`,
					]),
			...(taken.unset.length === 0
				? []
				: [
						here
							? `Its log holds as stopped ${stops}, which no stop stands on: mesh_stop sets one again, and tells that peer.`
							: `It had stopped ${stops} there: mesh_stop sets one again, and tells that peer.`,
					]),
			...dropped,
		];
		if (parts.length === 0) return undefined;
		return [
			here
				? "This session's log last kept its groups and stops on this machine without naming the session that kept them, so none was taken up: a session forked from another starts with that one's log, and they may be that one's."
				: `This session's log last kept its groups and stops on ${carried.machine}, and nothing on this machine says it was carried here from there, so none was taken up.`,
			...parts,
			"mesh_groups says what it is in.",
		].join(" ");
	}
	const there = carried.from === "carried";
	const joined = carried.joined.filter(
		(group) => !taken.refused.includes(group),
	);
	const parts = [
		...(joined.length === 0
			? []
			: [
					`It is again in ${count(joined.length, "group")} it ${there ? "joined there" : "had joined"}, and hears what is sent to ${noun(joined.length, "it", "each")}: ${joined.join(", ")}.`,
				]),
		...(taken.refused.length === 0
			? []
			: [
					`It couldn't join ${taken.refused.join(", ")}${there ? " here" : ""}, which it had joined${there ? " there" : ""}: mesh_join says why for each.`,
				]),
		...(taken.left.length === 0
			? []
			: [
					`It left ${count(taken.left.length, "group")} it was in here before, which its log from there doesn't hold: ${taken.left.join(", ")}.`,
				]),
		...(taken.stayed.length === 0
			? []
			: [
					`It is still in ${count(taken.stayed.length, "group")} it joined here before, which its log never kept: ${taken.stayed.join(", ")}; mesh_leave leaves one.`,
				]),
		...(taken.unset.length === 0
			? []
			: [
					`${count(taken.unset.length, "stop")} it ${there ? "set there" : "had set"} ${verb(taken.unset.length, "is", "are")} not set ${there ? "here" : "now"}, on ${taken.unset.join(", ")}: mesh_stop sets one again, and tells that peer.`,
				]),
		...(taken.standing.length === 0
			? []
			: [
					`${count(taken.standing.length, "stop")} its presence here set before still ${verb(taken.standing.length, "stands", "stand")}, on ${taken.standing.join(", ")}, which its log from there doesn't hold: mesh_stop lifts one.`,
				]),
		...dropped,
	];
	if (parts.length === 0) return undefined;
	return [
		there
			? `This session was carried here from ${carried.machine}.`
			: "This session's presence on this machine was gone when it started, so what its log last kept here was read.",
		...parts,
		...(joined.length === 0
			? []
			: [
					`What was sent to ${noun(joined.length, "that group", "those groups")} while it ${there ? "was carried" : "had no presence"} didn't reach it; mesh_read shows what did.`,
				]),
		"mesh_groups says what it is in.",
	].join(" ");
}
