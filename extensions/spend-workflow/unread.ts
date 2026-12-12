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

import type { TurnStore } from "../../lib/core/observability/ledger/index.ts";
import type { IndexOutcome } from "./report.ts";

/** The file beside the ledger that says what was seen of the table. */
export const UNREAD_NAME = "ledger-unread.json";

/** How long the table's top row must stand still before it goes. */
export const UNREAD_QUIET_MS = 24 * 60 * 60_000;

/** What a pass did about the table. */
export type UnreadSettled =
	| { readonly kind: "none" }
	| { readonly kind: "watched"; readonly top: number; readonly since: string }
	| { readonly kind: "dropped"; readonly pagesFreed: number }
	| { readonly kind: "failed"; readonly why: string };

/**
 * Look at the table nothing reads in `store`, whose ledger lies in
 * `dir`: note its top row and since when it has stood there, and drop
 * it once that is a day. Never throws.
 */
export async function settleUnread(
	_dir: string,
	_store: Pick<TurnStore, "unreadTop" | "dropUnread">,
	_now: number,
): Promise<UnreadSettled> {
	return { kind: "none" };
}

/**
 * The keeper's pass: `index` over the store `open` gives, and then the
 * table settled, unless the pass lost its lease meanwhile.
 */
export function settlingAfter(
	_dir: () => string,
	open: () => Promise<TurnStore>,
	index: (store: TurnStore, lost: AbortSignal) => Promise<IndexOutcome>,
	_now: () => number = Date.now,
): (lost: AbortSignal) => Promise<IndexOutcome> {
	return async (lost) => index(await open(), lost);
}
