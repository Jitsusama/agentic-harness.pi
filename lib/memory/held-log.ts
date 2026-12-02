/**
 * The record of facts the drop rule held back: one line a hold, with
 * when, the quest, which way the fact was going, the reason and the
 * fact's origin, and never its text, so the record can be read by
 * whoever audits it without carrying what was held. It sits beside the
 * memory database, in the session's realm.
 */

import { appendFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { FactOrigin, HeldReason } from "./drop-rule.ts";
import { memoryDbPath } from "./paths.ts";

/** One hold, as the record keeps it. */
export interface HeldEntry {
	readonly quest: string;
	/** Leaving this machine, or arriving from another. */
	readonly way: "leaving" | "arriving";
	readonly reason: HeldReason;
	/** The fact's id in this machine's store, when it has one here. */
	readonly fact?: number;
	readonly origin?: FactOrigin;
}

/** The record's path, beside the memory database. */
export async function heldLogPath(): Promise<string> {
	return join(dirname(await memoryDbPath()), "held.jsonl");
}

/**
 * Adds `entries` to the record at `path`, stamped now, answering
 * whether they were written. A record that can't be written never
 * throws: the facts were held either way, and a carry never stops
 * for its record.
 */
export async function logHeld(
	entries: readonly HeldEntry[],
	path?: string,
): Promise<boolean> {
	if (entries.length === 0) return true;
	const at = new Date().toISOString();
	const lines = entries.map((entry) => `${JSON.stringify({ at, ...entry })}\n`);
	try {
		await appendFile(path ?? (await heldLogPath()), lines.join(""));
		return true;
	} catch {
		// Said by the answer: the caller has held the facts already.
		return false;
	}
}
