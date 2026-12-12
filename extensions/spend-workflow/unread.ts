/**
 * The ledger's table nothing reads, taken away once nothing writes it.
 *
 * Code before 11 December 2026 gave the ledger a table of which logs
 * held each turn, which no report ever read; at home it had grown to
 * gigabytes. This code writes none of it, but a session still on the
 * older code does until it ends, and would fail its next write were
 * the table gone under it. So the table goes only by the ledger's
 * keeper, under the lease that lets one pass write at a time, and only
 * once its top row has stood still a day, which says no such session
 * is left writing. Nobody drops it by hand and nothing waits on a
 * word: a machine's own ledger says when.
 *
 * What was seen and done is one line in a file beside the ledger, for
 * whoever reads a machine's disk to read that it happened.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { TurnStore } from "../../lib/core/observability/ledger/index.ts";
import { isRecord } from "../../lib/internal/record.ts";
import { writeWhole } from "../../lib/internal/write-whole.ts";
import type { IndexOutcome } from "./report.ts";

/** The file beside the ledger that says what was seen of the table. */
export const UNREAD_NAME = "ledger-unread.json";

/** How long the table's top row must stand still before it goes. */
export const UNREAD_QUIET_MS = 24 * 60 * 60_000;

/**
 * The most one look adds to the time the top row was watched standing
 * still: two keeper's passes, which come half an hour apart.
 */
export const UNREAD_LOOK_MOST_MS = 60 * 60_000;

/** What a pass did about the table. */
export type UnreadSettled =
	| { readonly kind: "none" }
	| { readonly kind: "watched"; readonly top: number; readonly since: string }
	| { readonly kind: "dropped"; readonly pagesFreed?: number }
	| { readonly kind: "failed"; readonly why: string };

/** What the line beside the ledger holds. */
interface UnreadLine {
	readonly table: "sightings";
	/** The top row last seen, and since when it has stood there. */
	readonly top?: number;
	readonly since?: string;
	/** When the table was last dropped, and the pages that freed. */
	readonly dropped?: string;
	readonly pagesFreed?: number;
	/** Why the last drop tried did not happen. */
	readonly failed?: string;
}

/** The line in `dir`, or nothing where none reads. */
function lineIn(dir: string): Partial<UnreadLine> {
	try {
		const said: unknown = JSON.parse(
			readFileSync(join(dir, UNREAD_NAME), "utf8"),
		);
		return isRecord(said) ? said : {};
	} catch {
		return {};
	}
}

/** What an earlier drop said, which a later line keeps. */
function droppedOf(
	line: Partial<UnreadLine>,
): Pick<UnreadLine, "dropped" | "pagesFreed"> {
	if (typeof line.dropped !== "string") return {};
	return {
		dropped: line.dropped,
		...(typeof line.pagesFreed === "number"
			? { pagesFreed: line.pagesFreed }
			: {}),
	};
}

function say(dir: string, line: UnreadLine): void {
	writeWhole(join(dir, UNREAD_NAME), `${JSON.stringify(line)}\n`);
}

function describe(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/**
 * Look at the table nothing reads in `store`, whose ledger lies in
 * `dir`: note its top row and since when it has stood there, and drop
 * it once that is a day. Never throws.
 */
export async function settleUnread(
	dir: string,
	store: Pick<TurnStore, "unreadTop" | "dropUnread">,
	now: number,
): Promise<UnreadSettled> {
	try {
		const top = await store.unreadTop();
		// Gone, or never there: a drop's line stays as it was said.
		if (top === undefined) return { kind: "none" };
		const line = lineIn(dir);
		const stood =
			line.top === top && typeof line.since === "string"
				? Date.parse(line.since)
				: Number.NaN;
		if (Number.isNaN(stood)) {
			const since = new Date(now).toISOString();
			say(dir, { table: "sightings", top, since, ...droppedOf(line) });
			return { kind: "watched", top, since };
		}
		const since = new Date(stood).toISOString();
		if (now - stood < UNREAD_QUIET_MS) return { kind: "watched", top, since };
		try {
			const pagesFreed = (await store.dropUnread()) ?? 0;
			say(dir, {
				table: "sightings",
				dropped: new Date(now).toISOString(),
				pagesFreed,
			});
			return { kind: "dropped", pagesFreed };
		} catch (error) {
			// Held by another connection, most likely: the next pass
			// finds the row as it stood and tries again.
			const why = describe(error);
			say(dir, {
				table: "sightings",
				top,
				since,
				...droppedOf(line),
				failed: why,
			});
			return { kind: "failed", why };
		}
	} catch (error) {
		return { kind: "failed", why: describe(error) };
	}
}

/** The keeper's pass with the table's settling after it. */
export interface KeeperSettling {
	pass(lost: AbortSignal): Promise<IndexOutcome>;
	/** The pass under way, its settling included; null where none is. */
	underWay(): Promise<unknown> | null;
}

/**
 * The keeper's pass: `index` over the store `open` gives, and then the
 * table settled, unless the pass lost its lease meanwhile. A pass
 * that lost it no longer writes alone, and the next keeper's settles.
 */
export function settlingAfter<
	S extends Pick<TurnStore, "unreadTop" | "dropUnread">,
>(
	dir: () => string,
	open: () => Promise<S>,
	index: (store: S, lost: AbortSignal) => Promise<IndexOutcome>,
	_ending: AbortSignal,
	now: () => number = Date.now,
): KeeperSettling {
	return {
		pass: async (lost) => {
			const store = await open();
			const outcome = await index(store, lost);
			if (!lost.aborted) await settleUnread(dir(), store, now());
			return outcome;
		},
		underWay: () => null,
	};
}
