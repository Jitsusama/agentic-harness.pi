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
 * So each time the senses the conversation said change, the log keeps
 * them with the machine they were said on ({@link SENSES_KEPT}), and a
 * start on another machine than the one that kept the newest takes them
 * up as its own ({@link sensesCarriedIn}). On the machine that kept
 * them the presence is what stands, as before: its file is the newer
 * word, and a log read there would only bring back a sense lowered
 * since. A watch's sense is never kept, since its watch is a job of the
 * process that said it and lowers it as that job ends.
 *
 * What the node it left had sensed for the session and the session
 * never read stays there: this tells nothing of it.
 */

import { isRecord } from "../internal/record.ts";
import { KEEP_MS } from "./retention.ts";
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
 * where another machine kept it within a week. None where the log
 * keeps none, where this machine kept the newest, as its presence here
 * holds what stands, or where it keeps none that reads as a sense.
 */
export function sensesCarriedIn(
	entries: readonly unknown[],
	machine: string,
	now: number = Date.now(),
): CarriedSenses | undefined {
	const data = newestKept(entries);
	if (!isRecord(data) || typeof data.machine !== "string") return undefined;
	if (data.machine === machine) return undefined;
	const at = typeof data.at === "string" ? Date.parse(data.at) : Number.NaN;
	// One with no time it was kept is of no age that counts.
	if (!(now - at <= KEEP_MS)) return undefined;
	const senses = sensesIn(data.senses).filter((one) => one.watch !== true);
	return senses.length === 0 ? undefined : { senses, machine: data.machine };
}

function newestKept(entries: readonly unknown[]): unknown {
	for (let at = entries.length - 1; at >= 0; at--) {
		const entry = entries.at(at);
		if (
			isRecord(entry) &&
			entry.type === "custom" &&
			entry.customType === SENSES_KEPT
		) {
			return entry.data;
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
