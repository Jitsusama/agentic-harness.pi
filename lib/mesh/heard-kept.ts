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
 * ({@link HEARD_KEPT}, {@link heardKeeper}), and a start reads the
 * newest entry ({@link heardCarriedIn}) as one of three:
 *
 * - carried: another machine kept it, and this machine's own record of
 *   the session's arrival names that machine. The start joins its
 *   groups, and leaves those a presence here held beyond them only
 *   where the log holds an entry kept here, since a presence older
 *   than any entry holds groups no entry could say it left.
 * - gone: this machine kept it and no presence of the session is left
 *   here. The start joins its groups. Where a presence stands, it is
 *   what holds, as before.
 * - untold: another machine kept it and nothing here says the session
 *   came from there, as where a pi that keeps none ran it between.
 *   The start takes none up and names them.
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
	 * of its arrival says; kept here by a presence since gone; or kept
	 * elsewhere with nothing here saying it came from there.
	 */
	readonly from: "carried" | "gone" | "untold";
	/** Whether the log holds an entry kept on the machine it starts on. */
	readonly known: boolean;
}

/** What a start knows of its session on the machine it starts on. */
export interface StartedOn {
	/** The session that starts. */
	readonly session?: string;
	/** The session its log rolled over from, where it did. */
	readonly previous?: string;
	/** Whether a presence of the session stood here as it started. */
	readonly stood: boolean;
	/** The machine this one records the session last arrived from. */
	readonly arrivedFrom: () => string | undefined;
}

/** What a start did with what it read, for what it then says. */
export interface TakenUp {
	/** The entry's groups it isn't in after. */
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
 * the log keeps none, where the newest names no machine or holds no
 * list of either, or where this machine kept it and a presence of the
 * session stood here, which then holds what stands.
 */
export function heardCarriedIn(
	entries: readonly unknown[],
	machine: string,
	on: StartedOn,
): CarriedHeard | undefined {
	const kept = newestKept(entries);
	if (kept === undefined) return undefined;
	if (kept.machine === machine) {
		return on.stood ? undefined : { ...kept, from: "gone", known: true };
	}
	return {
		...kept,
		from: on.arrivedFrom() === kept.machine ? "carried" : "untold",
		known: entries.some((entry) => machineOf(entry) === machine),
	};
}

/** The machine a {@link HEARD_KEPT} `entry` says kept it, where it is one. */
function machineOf(entry: unknown): unknown {
	if (
		!isRecord(entry) ||
		entry.type !== "custom" ||
		entry.customType !== HEARD_KEPT
	) {
		return undefined;
	}
	return isRecord(entry.data) ? entry.data.machine : undefined;
}

/**
 * Keeps in the log, through `write`, what a session on `machine` joined
 * and stopped each time it is handed them, unless the log's newest
 * entry among `entries` already keeps the same as said there, or it
 * holds none in a log that never kept any.
 */
export function heardKeeper(
	entries: readonly unknown[],
	machine: string,
	_session: string,
	write: (kept: KeptHeard) => void,
): (joined: readonly string[], stops: readonly Stop[]) => void {
	const newest = newestKept(entries);
	let last = newest
		? keyOf(newest.joined, newest.stops, newest.machine)
		: keyOf([], [], machine);
	return (joined, stops) => {
		const key = keyOf(joined, stops, machine);
		if (key === last) return;
		write(heardToKeep(joined, stops, machine));
		last = key;
	};
}

function keyOf(
	joined: readonly string[],
	stops: readonly Stop[],
	machine: string,
): string {
	return JSON.stringify([
		machine,
		[...joined].sort(),
		stops.map(({ address, session, at, why }) => [address, session, at, why]),
	]);
}

/** What the newest {@link HEARD_KEPT} entry holds, held to shape and count. */
type Newest = Pick<CarriedHeard, "joined" | "stops" | "machine" | "dropped">;

/** The newest {@link HEARD_KEPT} entry, held to shape and count. */
function newestKept(entries: readonly unknown[]): Newest | undefined {
	for (let at = entries.length - 1; at >= 0; at--) {
		const entry = entries.at(at);
		if (
			isRecord(entry) &&
			entry.type === "custom" &&
			entry.customType === HEARD_KEPT
		) {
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
			const said: readonly unknown[] = data.joined;
			const groups = [
				...new Set(
					said.filter(
						(one): one is string =>
							typeof one === "string" &&
							groupNamed(one) === one &&
							isJoinable(one),
					),
				),
			];
			const joined = groups.slice(0, MOST_GROUPS).sort();
			const set: readonly unknown[] = data.stops;
			const sound = stopsFrom(set)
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
				machine: data.machine,
				dropped: said.length - joined.length + (set.length - stops.length),
			};
		}
	}
	return undefined;
}

/**
 * What a session is told once of what its log kept (`carried`) and
 * what its start did with it (`taken`): the groups it is in again,
 * those it couldn't join, those it left or kept here, the stops it has
 * to set again, and how many names were dropped. Where nothing says it
 * was carried from the machine that kept them, which groups and stops
 * it took none of. Nothing where there is none of these to tell.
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
	if (carried.from === "untold") {
		const parts = [
			...(carried.joined.length === 0
				? []
				: [
						`It had joined ${carried.joined.join(", ")} there: mesh_join joins one.`,
					]),
			...(carried.stops.length === 0
				? []
				: [
						`It had stopped ${carried.stops.map((one) => one.address).join(", ")} there: mesh_stop sets one again, and tells that peer.`,
					]),
			...dropped,
		];
		if (parts.length === 0) return undefined;
		return [
			`This session's log last kept its groups and stops on ${carried.machine}, and nothing on this machine says it was carried here from there, so none was taken up.`,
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
