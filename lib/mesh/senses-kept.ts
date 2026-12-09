/**
 * The senses a session said, kept in its log so they go where its log
 * goes.
 *
 * A sense stands in the session's presence (sense.ts), and a presence is
 * a file of the machine it runs on: a carry takes the session's log to
 * another machine and no presence with it, and the node it left lowers
 * whatever a session no longer running there said. So a carried session
 * arrived holding no sense, deaf to every change it had asked to be told
 * of, and nothing said so (KP0L6A, 9 December, read from source by
 * J181AW). A wait under way was carried as a job already, with what it
 * had read (tools/sense.ts), and so waited on a tray that held nothing
 * of it.
 *
 * So whenever the senses the conversation said differ from what the log
 * last kept, at a start as at each sense said or lowered, the log keeps
 * them with the machine they were said on ({@link SENSES_KEPT},
 * {@link sensesKeeper}). A start on another machine than the one that
 * kept the newest takes them up as its own ({@link sensesCarriedIn}),
 * none included: a session that lowered its last sense elsewhere holds
 * none here, whatever an older presence here said. On the machine that
 * kept them the presence is what stands, as before: its file is the
 * newer word, and the start keeps it so the log says the same.
 *
 * They are taken up at any age, as a conversation remembers asking
 * however long ago: a sense of a change long settled costs a lowering.
 * A watch's sense is never kept, since its watch is a job of the process
 * that said it and lowers it as that job ends.
 *
 * What the node it left had sensed for the session and the session
 * never read stays there: this tells nothing of it.
 */

import { isMachineName } from "../internal/machine/machine.ts";
import { isRecord } from "../internal/record.ts";
import { type Sense, sensesIn } from "./sense.ts";

/** The log entry that keeps the senses a session's conversation said. */
export const SENSES_KEPT = "mesh-senses-kept";

/** What a {@link SENSES_KEPT} entry holds. */
export interface KeptSenses {
	/** The senses the conversation said, a watch's left out. */
	readonly senses: readonly Sense[];
	/** When they were kept. */
	readonly at: string;
	/** The machine they were said on. */
	readonly machine: string;
}

/** Senses a start takes up from its log, and where they were said. */
export interface CarriedSenses {
	/** None where it lowered its last sense there. */
	readonly senses: readonly Sense[];
	/** The machine that kept them. */
	readonly machine: string;
}

/** What the log keeps of `senses` said on `machine`. */
export function sensesToKeep(
	senses: readonly Sense[],
	machine: string,
	now: number = Date.now(),
): KeptSenses {
	return {
		senses: senses.filter((one) => one.watch !== true),
		at: new Date(now).toISOString(),
		machine,
	};
}

/**
 * The senses a session starting on `machine` takes up from its log:
 * those the newest {@link SENSES_KEPT} entry among `entries` holds,
 * none among them, where another machine kept it. Nothing where the log
 * keeps none, where it names no machine a machine can be named, or where
 * this machine kept the newest, as its presence here holds what stands.
 */
export function sensesCarriedIn(
	entries: readonly unknown[],
	machine: string,
): CarriedSenses | undefined {
	const kept = newestKept(entries);
	if (kept === undefined || kept.machine === machine) return undefined;
	return kept;
}

/**
 * Keeps in the log, through `write`, the senses a session on `machine`
 * holds each time it is handed them, unless the log's newest entry
 * among `entries` already keeps the same as said there: a watch's sense
 * going up or down, or a start holding what was kept, writes nothing,
 * nor does one holding none in a log that never kept any.
 */
export function sensesKeeper(
	entries: readonly unknown[],
	machine: string,
	write: (kept: KeptSenses) => void,
): (senses: readonly Sense[]) => void {
	const newest = newestKept(entries);
	let last = newest ? keyOf(newest.senses, newest.machine) : keyOf([], machine);
	return (senses) => {
		const kept = sensesToKeep(senses, machine);
		const key = keyOf(kept.senses, machine);
		if (key === last) return;
		write(kept);
		last = key;
	};
}

function keyOf(senses: readonly Sense[], machine: string): string {
	return JSON.stringify([machine, senses.map(({ id, said }) => [id, said])]);
}

/** The newest {@link SENSES_KEPT} entry's senses, read to the grammar. */
function newestKept(entries: readonly unknown[]): CarriedSenses | undefined {
	for (let at = entries.length - 1; at >= 0; at--) {
		const entry = entries.at(at);
		if (
			isRecord(entry) &&
			entry.type === "custom" &&
			entry.customType === SENSES_KEPT
		) {
			const data = entry.data;
			if (!isRecord(data) || !isMachineName(data.machine)) return undefined;
			const senses = sensesIn(data.senses).filter((one) => one.watch !== true);
			return { senses, machine: data.machine };
		}
	}
	return undefined;
}

/**
 * What a session is told once as it takes up `carried`: which senses
 * stand again here, and that what moved while it was carried isn't
 * known, so a first word of each is where it stands and no move.
 */
export function carriedSaid(carried: CarriedSenses): string {
	const lines = carried.senses.map((one) => `${one.id}: ${one.said}`);
	const count = carried.senses.length;
	return `This session was carried here from ${carried.machine}, and the ${count === 1 ? "sense" : `${count} senses`} it said there ${count === 1 ? "stands" : "stand"} again in its presence on this machine:\n${lines.join("\n")}\nWhat changed while it was carried isn't known here, so the first word of each says where it stands, not that it moved: read what it names yourself once. A unit this machine's node doesn't read is refused rather than held, and mesh_sense read says which and why.`;
}
