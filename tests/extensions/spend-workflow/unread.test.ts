/**
 * The ledger's table nothing reads: watched by its top row, dropped by
 * the keeper's pass once that row has stood still a day, and said in
 * one line beside the ledger.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { IndexOutcome } from "../../../extensions/spend-workflow/report.ts";
import {
	settleUnread,
	settlingAfter,
	UNREAD_NAME,
	UNREAD_QUIET_MS,
} from "../../../extensions/spend-workflow/unread.ts";
import type { TurnStore } from "../../../lib/core/observability/ledger/index.ts";

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "ledger-unread-"));
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

/** Noon on 12 December 2026, and times counted from it. */
const NOON = Date.parse("2026-12-12T12:00:00.000Z");
const at = (ms: number): string => new Date(NOON + ms).toISOString();

/** Stands in for a ledger: the table's top row, and what a drop does. */
function ledger(top: number | undefined, drop: number | Error = 12) {
	const state = { top, drops: 0 };
	const store = {
		unreadTop: async () => state.top,
		dropUnread: async () => {
			state.drops += 1;
			if (drop instanceof Error) throw drop;
			state.top = undefined;
			return drop;
		},
	};
	return { state, store };
}

/** The line beside the ledger, as an object. */
function said(): unknown {
	return JSON.parse(readFileSync(join(dir, UNREAD_NAME), "utf8"));
}

describe("the table nothing reads, at a keeper's pass", () => {
	it("is noted with its top row and the time when first seen, and left", async () => {
		const { state, store } = ledger(40);

		const did = await settleUnread(dir, store, NOON);

		expect(did).toEqual({ kind: "watched", top: 40, since: at(0) });
		expect(said()).toEqual({ table: "sightings", top: 40, since: at(0) });
		expect(state.drops).toBe(0);
	});

	it("is left while its top row has stood still under a day", async () => {
		const { state, store } = ledger(40);
		await settleUnread(dir, store, NOON);

		const did = await settleUnread(dir, store, NOON + UNREAD_QUIET_MS - 1);

		expect(did).toEqual({ kind: "watched", top: 40, since: at(0) });
		expect(state.drops).toBe(0);
	});

	it("is watched anew from the time its top row moved, as a session on older code moves it", async () => {
		const { state, store } = ledger(40);
		await settleUnread(dir, store, NOON);
		state.top = 41;

		const moved = await settleUnread(dir, store, NOON + UNREAD_QUIET_MS);
		const after = await settleUnread(dir, store, NOON + UNREAD_QUIET_MS + 1);

		expect(moved).toEqual({
			kind: "watched",
			top: 41,
			since: at(UNREAD_QUIET_MS),
		});
		expect(after.kind).toBe("watched");
		expect(state.drops).toBe(0);
	});

	it("is dropped once its top row has stood still a day, and the line says the pages freed", async () => {
		const { state, store } = ledger(40, 9000);
		await settleUnread(dir, store, NOON);

		const did = await settleUnread(dir, store, NOON + UNREAD_QUIET_MS);

		expect(did).toEqual({ kind: "dropped", pagesFreed: 9000 });
		expect(state.drops).toBe(1);
		expect(said()).toEqual({
			table: "sightings",
			dropped: at(UNREAD_QUIET_MS),
			pagesFreed: 9000,
		});
	});

	it("says why where the drop fails, and tries again at the next pass", async () => {
		const { state, store } = ledger(40, new Error("database is locked"));
		await settleUnread(dir, store, NOON);

		const did = await settleUnread(dir, store, NOON + UNREAD_QUIET_MS);
		await settleUnread(dir, store, NOON + UNREAD_QUIET_MS + 1);

		expect(did).toEqual({ kind: "failed", why: "database is locked" });
		expect(said()).toEqual({
			table: "sightings",
			top: 40,
			since: at(0),
			failed: "database is locked",
		});
		expect(state.drops).toBe(2);
	});

	it("writes nothing for a ledger that holds no such table", async () => {
		const { store } = ledger(undefined);

		const did = await settleUnread(dir, store, NOON);

		expect(did).toEqual({ kind: "none" });
		expect(() => said()).toThrow();
	});

	it("keeps the line of a drop where the table is gone", async () => {
		const { store } = ledger(40, 9000);
		await settleUnread(dir, store, NOON);
		await settleUnread(dir, store, NOON + UNREAD_QUIET_MS);

		await settleUnread(dir, store, NOON + 2 * UNREAD_QUIET_MS);

		expect(said()).toMatchObject({ dropped: at(UNREAD_QUIET_MS) });
	});

	it("watches a table older code made again after a drop, and keeps what the drop said", async () => {
		const { state, store } = ledger(40, 9000);
		await settleUnread(dir, store, NOON);
		await settleUnread(dir, store, NOON + UNREAD_QUIET_MS);
		state.top = 0;

		const did = await settleUnread(dir, store, NOON + 2 * UNREAD_QUIET_MS);

		expect(did).toEqual({
			kind: "watched",
			top: 0,
			since: at(2 * UNREAD_QUIET_MS),
		});
		expect(said()).toEqual({
			table: "sightings",
			top: 0,
			since: at(2 * UNREAD_QUIET_MS),
			dropped: at(UNREAD_QUIET_MS),
			pagesFreed: 9000,
		});
	});

	it("starts its watch anew over a line that can't be read", async () => {
		const { state, store } = ledger(40);
		writeFileSync(join(dir, UNREAD_NAME), "{ not a line");

		const did = await settleUnread(dir, store, NOON);

		expect(did).toEqual({ kind: "watched", top: 40, since: at(0) });
		expect(state.drops).toBe(0);
	});

	it("throws nothing where the table can't be asked of", async () => {
		const store = {
			unreadTop: async (): Promise<number | undefined> => {
				throw new Error("disk I/O error");
			},
			dropUnread: async () => undefined,
		};

		expect(await settleUnread(dir, store, NOON)).toEqual({
			kind: "failed",
			why: "disk I/O error",
		});
	});
});

describe("the keeper's pass", () => {
	const OUTCOME: IndexOutcome = {
		files: 3,
		scanned: 2,
		skipped: 1,
		lines: 40,
		unparseable: 0,
		inserted: 7,
		duplicates: 0,
		insertedCalls: 0,
		duplicateCalls: 0,
		insertedDropped: 0,
		resumed: 1,
		refused: [],
		seconds: 1.5,
	};

	/** A whole store stands behind the two calls the settling makes. */
	const whole = (store: object): TurnStore => store as TurnStore;

	it("settles the table after it has indexed, and answers the indexing's own outcome", async () => {
		const { store } = ledger(40);
		const order: string[] = [];
		const pass = settlingAfter(
			() => dir,
			async () =>
				whole({
					...store,
					unreadTop: async () => {
						order.push("settled");
						return 40;
					},
				}),
			async () => {
				order.push("indexed");
				return OUTCOME;
			},
			() => NOON,
		);

		const outcome = await pass(new AbortController().signal);

		expect(outcome).toBe(OUTCOME);
		expect(order).toEqual(["indexed", "settled"]);
		expect(said()).toEqual({ table: "sightings", top: 40, since: at(0) });
	});

	it("leaves the table be where the pass lost its lease", async () => {
		const { state, store } = ledger(40);
		writeFileSync(
			join(dir, UNREAD_NAME),
			JSON.stringify({ table: "sightings", top: 40, since: at(0) }),
		);
		const lost = new AbortController();
		const pass = settlingAfter(
			() => dir,
			async () => whole(store),
			async () => {
				lost.abort();
				return OUTCOME;
			},
			() => NOON + UNREAD_QUIET_MS,
		);

		await pass(lost.signal);

		expect(state.drops).toBe(0);
	});
});
