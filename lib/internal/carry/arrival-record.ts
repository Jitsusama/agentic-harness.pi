/**
 * What a session's last arrival said, kept in its quest's scratch.
 *
 * mycelium starts `pi-carry arrive` in a held session, whose output goes
 * to that session's terminal and nowhere else. When an arrival failed
 * before pi started, the hold ended and took its output with it: on
 * 23 November a carried session came to stand nowhere, and nothing on
 * either machine said why. So each arrival writes every line it said,
 * and whether it came whole, to `arrivals/<session>.json` in the quest's
 * scratch, written over by the next arrival of the same session.
 *
 * That record stays on the machine arriving. On 7 December a hub's
 * arrival on a room gave up, its hold ended, and the machine it left
 * had nothing to read of why. So an arrival that doesn't come whole
 * also leaves one small file in the handover folder, beside where its
 * done file goes, which is the folder the two machines share: why it
 * ended and the files it lacked. One that comes whole takes it away.
 */

import { rmSync } from "node:fs";
import { join } from "node:path";
import { cutWhole } from "../../mesh/one-line.ts";
import { writeWhole } from "../write-whole.ts";
import type { ArrivalLine } from "./arrive.ts";
import { handoverMade, unlinked } from "./stage.ts";

/** The folder of a quest's scratch the arrival records go in. */
export const ARRIVALS = "arrivals";

/** One arrival, as its record keeps it. */
export interface ArrivalRecord {
	readonly at: string;
	readonly from: string;
	readonly whole: boolean;
	readonly said: readonly ArrivalLine[];
	/**
	 * Why the READMEs of the quests above its own weren't laid, where
	 * they weren't (carry/above.ts): it came whole without them, with
	 * none of its lead's standing rules, and no line it said tells so.
	 */
	readonly unlaid?: string;
	/**
	 * Who carried it and why, where its carry said, and whether the
	 * session's steer of that was withheld: a copy of it here that
	 * answers its address would have taken it as its own carry. A steer
	 * dies with the copy that took it, so this is where it is kept.
	 */
	readonly carried?: {
		readonly by: string;
		readonly why: string;
		readonly withheld: boolean;
	};
}

/** The file `session`'s last arrival is recorded in. */
export function arrivalRecordOf(scratch: string, session: string): string {
	return join(scratch, ARRIVALS, `${session}.json`);
}

/** What an arrival that didn't come whole leaves in its handover folder. */
export interface ArrivalLeft {
	readonly session: string;
	readonly at: string;
	readonly whole: false;
	/** Each tree it refused and why, then the last failure it said. */
	readonly why: string;
	/** The files it still lacked as it ended, by name. */
	readonly lacking: readonly string[];
}

/**
 * The most of a why, in characters, and of the files lacked, by name,
 * that is left: an arrival's lines and a handover's listing have no
 * bound of their own, and what is left is read on another machine.
 */
const MOST_WHY = 2000;
const MOST_LACKING = 200;

/** What `session`'s arrival that didn't come whole leaves: why, and what it lacked. */
export function leftOf(
	session: string,
	arrival: Pick<ArrivalRecord, "at" | "said">,
	lacking: readonly string[],
): ArrivalLeft {
	// A refused tree says its why on its own line, never a failed one.
	const refused = arrival.said.flatMap((line) =>
		line.kind === "tree" && line.did === "refused"
			? [`The tree ${line.path} was refused: ${line.why ?? "it said no why."}`]
			: [],
	);
	const failed = arrival.said
		.flatMap((line) => (line.kind === "failed" ? [line.why] : []))
		.slice(-1);
	const why = [...refused, ...failed].join(" ");
	return {
		session,
		at: arrival.at,
		whole: false,
		why:
			why === ""
				? "It ended not whole and said no why."
				: cutWhole(why, MOST_WHY),
		lacking: lacking.slice(0, MOST_LACKING),
	};
}

/** The file `session`'s arrival leaves in `handover` when it isn't whole. */
export function arrivalLeftOf(handover: string, session: string): string {
	return join(handover, `${session}.arrival.json`);
}

/**
 * Leaves in `handover` why `session`'s arrival wasn't whole and what
 * it was `lacking`, over any before it, or takes that file away once
 * it came whole. Throws, leaving and taking nothing, where the handover
 * is a link or lies under one: a fenced command may write there, and
 * would have this written or removed wherever its link led.
 */
export function leaveArrival(
	handover: string,
	session: string,
	arrival: Pick<ArrivalRecord, "at" | "whole" | "said">,
	lacking: readonly string[],
): void {
	const file = arrivalLeftOf(handover, session);
	if (arrival.whole) {
		unlinked(handover);
		rmSync(file, { force: true });
		return;
	}
	const left = leftOf(session, arrival, lacking);
	handoverMade(handover);
	writeWhole(file, `${JSON.stringify(left)}\n`);
}

/** Records `session`'s arrival in `scratch`, over any before it. */
export function recordArrival(
	scratch: string,
	session: string,
	record: ArrivalRecord,
): void {
	writeWhole(
		arrivalRecordOf(scratch, session),
		`${JSON.stringify(record, null, 2)}\n`,
	);
}
