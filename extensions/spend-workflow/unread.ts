/**
 * The ledger's table nothing reads, taken away once nothing writes it.
 *
 * Code before 11 December 2026 gave the ledger a table of which logs
 * held each turn, which no report ever read; at home it had grown to
 * gigabytes. This code writes none of it, but a session still on the
 * older code does until it ends, and would fail its next write were
 * the table gone under it. So the table goes only by the ledger's
 * keeper, under the lease that lets one pass write at a time, and only
 * once its top row has been watched standing still a day. Nobody
 * drops it by hand and nothing waits on a word: a machine's own
 * ledger says when.
 *
 * Watched is counted look by look, each adding the time since the
 * look before, an hour at most: two stamps a day apart say nothing
 * of a machine that slept between them, where a session on older
 * code had no minute to write. A still row is a sign and no proof:
 * such a session that only meets rows it wrote before, or runs no
 * pass in that day, reads as gone, and its next pass fails until it
 * is loaded again.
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
	| {
			readonly kind: "dropped";
			readonly pagesFreed?: number;
			readonly dropMs?: number;
	  }
	| { readonly kind: "failed"; readonly why: string };

/** What the line beside the ledger holds. */
interface UnreadLine {
	readonly table: "sightings";
	/** The top row last seen, and since when it has stood there. */
	readonly top?: number;
	readonly since?: string;
	/** When it was last looked at, and the time watched standing still. */
	readonly seen?: string;
	readonly stillMs?: number;
	/**
	 * When the table was first dropped, or first found gone where the
	 * drop's own line was never written; the pages that freed and
	 * the milliseconds the drop took, where it lived to count them.
	 * The first drop's stay: it is the one that freed what older
	 * code had gathered, and so the one that says what a drop costs.
	 */
	readonly dropped?: string;
	readonly pagesFreed?: number;
	readonly dropMs?: number;
	/** When a table older code made again was last dropped after that. */
	readonly droppedAgain?: string;
	/** Why the last look or the last drop tried came to nothing. */
	readonly failed?: string;
}

/** The row a line watches, where it says a whole watch of one. */
interface Watch {
	readonly top: number;
	readonly since: string;
	readonly seen: number;
	readonly stillMs: number;
}

/** The watch a line holds, or nothing where any part of one is missing. */
function watchOf(line: Partial<UnreadLine>): Watch | undefined {
	const { top, since, seen, stillMs } = line;
	if (typeof top !== "number" || typeof since !== "string") return undefined;
	if (typeof seen !== "string" || typeof stillMs !== "number") return undefined;
	const at = Date.parse(seen);
	if (Number.isNaN(at) || !(stillMs >= 0)) return undefined;
	return { top, since, seen: at, stillMs };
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

/** What earlier drops said, which a later line keeps. */
function droppedOf(
	line: Partial<UnreadLine>,
): Pick<UnreadLine, "dropped" | "pagesFreed" | "dropMs" | "droppedAgain"> {
	if (typeof line.dropped !== "string") return {};
	return {
		dropped: line.dropped,
		...(typeof line.pagesFreed === "number"
			? { pagesFreed: line.pagesFreed }
			: {}),
		...(typeof line.dropMs === "number" ? { dropMs: line.dropMs } : {}),
		...(typeof line.droppedAgain === "string"
			? { droppedAgain: line.droppedAgain }
			: {}),
	};
}

function say(dir: string, line: UnreadLine): void {
	writeWhole(join(dir, UNREAD_NAME), `${JSON.stringify(line)}\n`);
}

/**
 * The time since this process began, which no change of the day's
 * clock moves: what a drop is timed by.
 */
function sinceStart(): number {
	return performance.now();
}

function describe(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/**
 * Look at the table nothing reads in `store`, whose ledger lies in
 * `dir`: note its top row and how long it was watched standing
 * there, and drop it once that is a day, timing the drop by
 * `clock`. Never throws.
 */
export async function settleUnread(
	dir: string,
	store: Pick<TurnStore, "unreadTop" | "dropUnread">,
	now: number,
	clock: () => number = sinceStart,
): Promise<UnreadSettled> {
	const line = lineIn(dir);
	try {
		return await settled(dir, store, now, line, clock);
	} catch (error) {
		const why = describe(error);
		try {
			say(dir, { ...line, table: "sightings", failed: why });
		} catch {
			// A line that can't be written is the disk's to say.
		}
		return { kind: "failed", why };
	}
}

/** What a drop that lived to count says of itself. */
interface Counted {
	readonly pagesFreed: number;
	readonly dropMs: number;
}

/**
 * Say the table dropped at `now`, with the pages that freed and the
 * time it took where they were `counted`, keeping what the first
 * drop said of itself.
 */
function sayDropped(
	dir: string,
	line: Partial<UnreadLine>,
	now: number,
	counted?: Counted,
): UnreadSettled {
	const first = droppedOf(line);
	const at = new Date(now).toISOString();
	say(
		dir,
		first.dropped === undefined
			? { table: "sightings", dropped: at, ...counted }
			: { table: "sightings", ...first, droppedAgain: at },
	);
	return { kind: "dropped", ...counted };
}

async function settled(
	dir: string,
	store: Pick<TurnStore, "unreadTop" | "dropUnread">,
	now: number,
	line: Partial<UnreadLine>,
	clock: () => number,
): Promise<UnreadSettled> {
	const top = await store.unreadTop();
	if (top === undefined) {
		// Gone, or never there. A line that still watches it was left
		// by a drop that never lived to say so: said now.
		if (line.top === undefined) return { kind: "none" };
		return sayDropped(dir, line, now);
	}
	const seen = new Date(now).toISOString();
	const watch = watchOf(line);
	if (watch === undefined || watch.top !== top) {
		say(dir, {
			table: "sightings",
			top,
			since: seen,
			seen,
			stillMs: 0,
			...droppedOf(line),
		});
		return { kind: "watched", top, since: seen };
	}
	// A look the clock has fallen behind adds nothing, and one long
	// after the last adds an hour: the machine may have slept.
	const added = Math.min(Math.max(now - watch.seen, 0), UNREAD_LOOK_MOST_MS);
	const watched: UnreadLine = {
		table: "sightings",
		top,
		since: watch.since,
		seen,
		stillMs: watch.stillMs + added,
		...droppedOf(line),
	};
	if (watch.stillMs + added < UNREAD_QUIET_MS) {
		say(dir, watched);
		return { kind: "watched", top, since: watch.since };
	}
	// The drop holds the ledger's write lock while it walks the
	// table, so its time is said, its wait for that lock included:
	// the first is the measure.
	const began = clock();
	let pagesFreed: number | undefined;
	try {
		pagesFreed = await store.dropUnread();
	} catch (error) {
		// A connection closed under the drop ends it on an error with
		// the table gone: asked again, so the line says what is so.
		if ((await store.unreadTop()) === undefined) {
			return sayDropped(dir, line, now);
		}
		// Held by another connection, most likely: the next pass
		// finds the row as it stood and tries again.
		const why = describe(error);
		say(dir, { ...watched, failed: why });
		return { kind: "failed", why };
	}
	if (pagesFreed === undefined) {
		// Gone by the time this asked: another pass's drop, whose own
		// line stays where it wrote one.
		const latest = lineIn(dir);
		if (latest.top === undefined && typeof latest.dropped === "string")
			return { kind: "dropped" };
		return sayDropped(dir, latest, now);
	}
	const dropMs = Math.max(Math.round(clock() - began), 0);
	return sayDropped(dir, line, now, { pagesFreed, dropMs });
}

/** The keeper's pass with the table's settling after it. */
export interface KeeperSettling {
	pass(lost: AbortSignal): Promise<IndexOutcome>;
	/** The pass under way, its settling included; null where none is. */
	underWay(): Promise<unknown> | null;
}

/**
 * The keeper's pass: `index` over the store `open` gives, and then the
 * table settled, unless the pass lost its lease meanwhile or the
 * load is `ending`. A pass that lost its lease no longer writes
 * alone, and the next keeper's settles; a load that is ending closes
 * the ledger, and waits first for what is under way here, so no drop
 * ends on a closed handle.
 */
export function settlingAfter<
	S extends Pick<TurnStore, "unreadTop" | "dropUnread">,
>(
	dir: () => string,
	open: () => Promise<S>,
	index: (store: S, lost: AbortSignal) => Promise<IndexOutcome>,
	ending: AbortSignal,
	now: () => number = Date.now,
): KeeperSettling {
	let underWay: Promise<unknown> | null = null;
	const pass = async (lost: AbortSignal): Promise<IndexOutcome> => {
		const store = await open();
		const outcome = await index(store, lost);
		if (!lost.aborted && !ending.aborted)
			await settleUnread(dir(), store, now());
		return outcome;
	};
	return {
		pass: (lost) => {
			const running = pass(lost).finally(() => {
				if (underWay === running) underWay = null;
			});
			underWay = running;
			return running;
		},
		underWay: () => underWay,
	};
}
