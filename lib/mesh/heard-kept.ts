/**
 * The groups a session joined and the peers it stopped, kept in its log
 * so they go where its log goes.
 *
 * Both stand in the session's presence (peer.ts), and a presence is a
 * file of the machine it runs on: a carry takes the session's log to
 * another machine and no presence with it. So a carried session arrived
 * in none of the groups it had joined, hearing nothing sent there, and
 * reachable again by every peer it had stopped, and nothing said so. In
 * December ten sessions moved to rooms lost their orchestration's group
 * that way, and each was joined again by hand.
 *
 * So whenever what its presence says of the two differs from what the
 * log last kept, the log keeps them with the machine they were said on
 * ({@link HEARD_KEPT}, {@link heardKeeper}). A start on another machine
 * than the one that kept the newest takes them up in place of whatever
 * an older presence there said ({@link heardCarriedIn}), none included:
 * a session that left its last group elsewhere joins none here. On the
 * machine that kept them the presence is what stands, as before.
 *
 * A log is carried whole and read as its session's own, so an entry is
 * held to what a presence may say and no further: a group by its shape
 * and length, a stop by its address's shape and a time that parses, its
 * session left off where it is no plain id, and each list to a count, with how many were dropped told once. A written
 * entry can therefore make a session hear a group, or stop a peer
 * reaching it, as the session itself could have: the same reach a
 * presence file written beside it has always had.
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
}

/** What a start takes up from its log, and where it was said. */
export interface CarriedHeard {
	/** None where it left its last group there. */
	readonly joined: readonly string[];
	/** None where it lifted its last stop there. */
	readonly stops: readonly Stop[];
	/** The machine that kept them. */
	readonly machine: string;
	/** How many names the entry held that no group or stop goes by. */
	readonly dropped: number;
}

/** What the log keeps of `joined` and `stops` said on `machine`. */
export function heardToKeep(
	joined: readonly string[],
	stops: readonly Stop[],
	machine: string,
	now: number = Date.now(),
): KeptHeard {
	return {
		joined: [...joined],
		stops: [...stops],
		at: new Date(now).toISOString(),
		machine,
	};
}

/**
 * What a session starting on `machine` takes up from its log: the
 * groups and stops the newest {@link HEARD_KEPT} entry among `entries`
 * holds, none among them, where another machine kept it. Nothing where
 * the log keeps none, where it names no machine a machine can be named,
 * or where this machine kept the newest, as its presence here holds
 * what stands.
 */
export function heardCarriedIn(
	entries: readonly unknown[],
	machine: string,
): CarriedHeard | undefined {
	const kept = newestKept(entries);
	if (kept === undefined || kept.machine === machine) return undefined;
	return kept;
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
	write: (kept: KeptHeard) => void,
): (joined: readonly string[], stops: readonly Stop[]) => void {
	const newest = newestKept(entries);
	let last = newest
		? keyOf(newest.joined, newest.stops, newest.machine)
		: keyOf([], [], machine);
	return (joined, stops) => {
		const key = keyOf(joined, stops, machine);
		if (key === last) return;
		void write;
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

/** The newest {@link HEARD_KEPT} entry, held to shape and count. */
function newestKept(entries: readonly unknown[]): CarriedHeard | undefined {
	for (let at = entries.length - 1; at >= 0; at--) {
		const entry = entries.at(at);
		if (
			isRecord(entry) &&
			entry.type === "custom" &&
			entry.customType === `stub ${HEARD_KEPT}`
		) {
			const data = entry.data;
			if (!isRecord(data) || !isMachineName(data.machine)) return undefined;
			const said = Array.isArray(data.joined) ? data.joined : [];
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
			const set = Array.isArray(data.stops) ? data.stops : [];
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
 * What a session is told once as it takes up `carried`: the groups it
 * is in again, those of them it couldn't join here (`refused`), the
 * stops that stand again, and how many names were dropped.
 */
export function heardSaid(
	carried: CarriedHeard,
	refused: readonly string[] = [],
): string {
	const joined = carried.joined.filter((group) => !refused.includes(group));
	const parts = [
		`This session was carried here from ${carried.machine}.`,
		...(joined.length === 0
			? []
			: [
					`It is again in ${count(joined.length, "group")} it joined there, and hears what is sent to ${noun(joined.length, "it", "each")}: ${joined.join(", ")}.`,
				]),
		...(refused.length === 0
			? []
			: [
					`It couldn't join ${refused.join(", ")} here, which it had joined there: mesh_join says why for each.`,
				]),
		...(carried.stops.length === 0
			? []
			: [
					`${count(carried.stops.length, "stop")} it set there ${verb(carried.stops.length, "stands", "stand")} again, on ${carried.stops.map((one) => one.address).join(", ")}: mesh_stop lifts one.`,
				]),
		...(carried.dropped === 0
			? []
			: [
					`${count(carried.dropped, "name")} its log kept ${verb(carried.dropped, "was", "were")} left out, as no group or stop goes by ${noun(carried.dropped, "it", "them")}, or more were kept than a peer may hold.`,
				]),
		"What was sent to those groups while it was carried didn't reach it; mesh_read shows what did. mesh_groups says what it is in.",
	];
	return parts.slice(0, 0).join(" ");
}
