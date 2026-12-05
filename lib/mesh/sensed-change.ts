/**
 * What a watch of one change asks the node's receptors for, and what it
 * reads of their word.
 *
 * The `changes` source names a change `changes/HOST/OWNER/NAME/NUMBER`
 * and reads its `checks` as one word (none, pending, passing, failing),
 * its `state` (open, merged, closed) and its place in a merge `queue`
 * (J181AW's interface, read at mycelium 819d3eed on 5 December). A
 * watch wants word when one of those moves and judges what it was told
 * itself, since a sense's terms all have to hold at once and "settled,
 * or merged, or out of the queue" is three.
 */

import type { Sensed } from "./sensed.ts";

/** The sense a watch of `unit`, one change, goes by. */
export function changeSense(unit: string): string {
	return `${unit} on=checks,state,queue`;
}

/**
 * Whether `record` says the change at `unit` is open with its checks
 * still running, so a watch of its checks has nothing to read its forge
 * for. Anything else, a field left out among it, is word worth a read.
 */
export function checksStillRun(record: Sensed, unit: string): boolean {
	const told = record.told.find((one) => one.unit === unit);
	if (told === undefined || told.cut) return false;
	const holds = (field: string, value: string) => {
		const held = told.fields[field] ?? [];
		return held.length === 1 && held[0] === value;
	};
	return holds("checks", "pending") && holds("state", "open");
}

/**
 * Whether `record` says the change at `unit` is still open, so a look
 * for its merge or its closing has nothing to read its forge for.
 * Anything else, its state left out among it, is word worth a read.
 */
export function changeStillOpen(record: Sensed, unit: string): boolean {
	const told = record.told.find((one) => one.unit === unit);
	if (told === undefined || told.cut) return false;
	const held = told.fields.state ?? [];
	return held.length === 1 && held[0] === "open";
}
