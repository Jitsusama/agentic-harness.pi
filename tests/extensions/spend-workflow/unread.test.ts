/**
 * The ledger's table nothing reads: watched by its top row, dropped by
 * the keeper's pass once that row has stood still a day, and said in
 * one line beside the ledger.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IndexOutcome } from "../../../extensions/spend-workflow/report.ts";
import {
	settleUnread,
	settlingAfter,
	UNREAD_LOOK_MOST_MS,
	UNREAD_NAME,
	UNREAD_QUIET_MS,
} from "../../../extensions/spend-workflow/unread.ts";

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

/** How far apart a keeper's passes are. */
const HALF_HOUR = 30 * 60_000;

/** What a look at the top row moves the stand-in's clock on by. */
const LOOK_TOOK = 900;

/**
 * Stands in for a ledger: the table's top row, what a drop does, and
 * a clock that a drop moves on by the time it `took` and each look
 * at the top row by its own, so a time that began before the look
 * reads too long.
 */
function ledger(top: number | undefined, drop: number | Error = 12, took = 0) {
	const state = { top, drops: 0, clock: 0, took, frees: drop };
	const store = {
		unreadTop: async () => {
			if (state.took > 0) state.clock += LOOK_TOOK;
			return state.top;
		},
		dropUnread: async () => {
			state.drops += 1;
			state.clock += state.took;
			if (state.frees instanceof Error) throw state.frees;
			state.top = undefined;
			return state.frees;
		},
	};
	return { state, store, clock: () => state.clock };
}

/** A clock that stands still, so a drop reads as taking no time. */
const STILL = (): number => 0;

/**
 * Settle at every half hour from `from` to `to`, as a keeper's passes
 * on a machine awake do; what the last one did.
 */
async function watchedThrough(
	store: Parameters<typeof settleUnread>[1],
	from: number,
	to: number,
	clock: () => number = STILL,
): Promise<Awaited<ReturnType<typeof settleUnread>>> {
	let did = await settleUnread(dir, store, from, clock);
	for (let at = from + HALF_HOUR; at <= to; at += HALF_HOUR)
		did = await settleUnread(dir, store, at, clock);
	return did;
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
		expect(said()).toEqual({
			table: "sightings",
			top: 40,
			since: at(0),
			seen: at(0),
			stillMs: 0,
		});
		expect(state.drops).toBe(0);
	});

	it("is left while its top row has been watched standing still under a day", async () => {
		const { state, store } = ledger(40);

		const did = await watchedThrough(
			store,
			NOON,
			NOON + UNREAD_QUIET_MS - HALF_HOUR,
		);

		expect(did).toEqual({ kind: "watched", top: 40, since: at(0) });
		expect(said()).toMatchObject({
			seen: at(UNREAD_QUIET_MS - HALF_HOUR),
			stillMs: UNREAD_QUIET_MS - HALF_HOUR,
		});
		expect(state.drops).toBe(0);
	});

	it("is not dropped by two looks days apart: a machine asleep watched nothing", async () => {
		// The lid closed on a session of older code five minutes after a
		// look; three days on it had five minutes to write, not a day.
		const { state, store } = ledger(40);
		await settleUnread(dir, store, NOON);

		const did = await settleUnread(dir, store, NOON + 3 * UNREAD_QUIET_MS);

		expect(did.kind).toBe("watched");
		expect(state.drops).toBe(0);
		expect(said()).toMatchObject({
			since: at(0),
			seen: at(3 * UNREAD_QUIET_MS),
			stillMs: UNREAD_LOOK_MOST_MS,
		});
	});

	it("counts nothing for a look the clock has fallen behind, and goes on from it", async () => {
		const { state, store } = ledger(40);
		await settleUnread(dir, store, NOON);
		await settleUnread(dir, store, NOON + HALF_HOUR);

		const did = await settleUnread(dir, store, NOON - 5 * UNREAD_QUIET_MS);

		expect(did.kind).toBe("watched");
		expect(state.drops).toBe(0);
		expect(said()).toMatchObject({
			seen: at(-5 * UNREAD_QUIET_MS),
			stillMs: HALF_HOUR,
		});
	});

	it("is watched anew from the time its top row moved, as a session on older code moves it", async () => {
		const { state, store } = ledger(40);
		await watchedThrough(store, NOON, NOON + UNREAD_QUIET_MS - HALF_HOUR);
		state.top = 41;

		const moved = await settleUnread(dir, store, NOON + UNREAD_QUIET_MS);
		const after = await settleUnread(
			dir,
			store,
			NOON + UNREAD_QUIET_MS + HALF_HOUR,
		);

		expect(moved).toEqual({
			kind: "watched",
			top: 41,
			since: at(UNREAD_QUIET_MS),
		});
		expect(after.kind).toBe("watched");
		expect(said()).toMatchObject({ stillMs: HALF_HOUR });
		expect(state.drops).toBe(0);
	});

	it("is dropped once its top row has been watched standing still a day, and the line says the pages freed and how long the drop took", async () => {
		const { state, store, clock } = ledger(40, 9000, 4200);

		const did = await watchedThrough(
			store,
			NOON,
			NOON + UNREAD_QUIET_MS,
			clock,
		);

		expect(did).toEqual({ kind: "dropped", pagesFreed: 9000, dropMs: 4200 });
		expect(state.drops).toBe(1);
		expect(said()).toEqual({
			table: "sightings",
			dropped: at(UNREAD_QUIET_MS),
			pagesFreed: 9000,
			dropMs: 4200,
		});
	});

	it("times the drop by a clock no change of the day's time moves", async () => {
		const { state, store } = ledger(40, 9000);
		const jumped = {
			unreadTop: store.unreadTop,
			dropUnread: async (): Promise<number | undefined> => {
				// The day's clock set an hour on while the drop runs.
				vi.setSystemTime(Date.now() + 3_600_000);
				return store.dropUnread();
			},
		};
		await watchedThrough(jumped, NOON, NOON + UNREAD_QUIET_MS - HALF_HOUR);

		vi.useFakeTimers({ toFake: ["Date"] });
		try {
			await settleUnread(dir, jumped, NOON + UNREAD_QUIET_MS);
		} finally {
			vi.useRealTimers();
		}

		expect(state.drops).toBe(1);
		const line = said() as { dropMs?: unknown };
		expect(Number.isInteger(line.dropMs), "a whole number").toBe(true);
		expect(line.dropMs as number, "under a minute").toBeLessThan(60_000);
		expect(line.dropMs as number).toBeGreaterThanOrEqual(0);
	});

	it("says nought for a drop whose clock fell behind", async () => {
		const { store, clock } = ledger(40, 9000, -30);

		await watchedThrough(store, NOON, NOON + UNREAD_QUIET_MS, clock);

		expect(said()).toMatchObject({ pagesFreed: 9000, dropMs: 0 });
	});

	it("says no time taken where the table was gone by the time the drop asked", async () => {
		const { state, store, clock } = ledger(40, 9000, 4200);
		const goneBefore = {
			unreadTop: store.unreadTop,
			dropUnread: async (): Promise<number | undefined> => {
				state.clock += 4200;
				state.top = undefined;
				return undefined;
			},
		};

		await watchedThrough(goneBefore, NOON, NOON + UNREAD_QUIET_MS, clock);

		expect(said()).toEqual({
			table: "sightings",
			dropped: at(UNREAD_QUIET_MS),
		});
	});

	it("gives a first drop that said no time none from a later drop", async () => {
		// A line as code before this wrote it, or a first drop that
		// never counted: the later drop's time is not the first's.
		const { state, store, clock } = ledger(0, 2, 7);
		writeFileSync(
			join(dir, UNREAD_NAME),
			JSON.stringify({
				table: "sightings",
				dropped: at(7),
				pagesFreed: 600_000,
			}),
		);

		const did = await watchedThrough(
			store,
			NOON,
			NOON + UNREAD_QUIET_MS,
			clock,
		);

		expect(did).toEqual({ kind: "dropped", pagesFreed: 2, dropMs: 7 });
		expect(state.drops).toBe(1);
		expect(said()).toEqual({
			table: "sightings",
			dropped: at(7),
			pagesFreed: 600_000,
			droppedAgain: at(UNREAD_QUIET_MS),
		});
	});

	it("says no time taken where the drop threw after the table had gone", async () => {
		const { state, store, clock } = ledger(40, 9000, 4200);
		const closedUnder = {
			unreadTop: store.unreadTop,
			dropUnread: async (): Promise<number | undefined> => {
				state.clock += 4200;
				state.top = undefined;
				throw new Error("database handle is closed");
			},
		};

		await watchedThrough(closedUnder, NOON, NOON + UNREAD_QUIET_MS, clock);

		expect(said()).toEqual({
			table: "sightings",
			dropped: at(UNREAD_QUIET_MS),
		});
	});

	it("says why where the drop fails, and tries again at the next pass", async () => {
		const { state, store } = ledger(40, new Error("database is locked"));

		const did = await watchedThrough(store, NOON, NOON + UNREAD_QUIET_MS);
		await settleUnread(dir, store, NOON + UNREAD_QUIET_MS + HALF_HOUR);

		expect(did).toEqual({ kind: "failed", why: "database is locked" });
		expect(said()).toEqual({
			table: "sightings",
			top: 40,
			since: at(0),
			seen: at(UNREAD_QUIET_MS + HALF_HOUR),
			stillMs: UNREAD_QUIET_MS + HALF_HOUR,
			failed: "database is locked",
		});
		expect(state.drops).toBe(2);
	});

	it("says dropped where the drop threw after the table had gone", async () => {
		// A connection closed under the drop ends it on an error with
		// the table already gone: the line must not say it failed.
		const { state, store } = ledger(40);
		const closedUnder = {
			unreadTop: store.unreadTop,
			dropUnread: async (): Promise<number | undefined> => {
				state.top = undefined;
				throw new Error("database handle is closed");
			},
		};

		const did = await watchedThrough(closedUnder, NOON, NOON + UNREAD_QUIET_MS);

		expect(did).toEqual({ kind: "dropped" });
		expect(said()).toEqual({
			table: "sightings",
			dropped: at(UNREAD_QUIET_MS),
		});
	});

	it("says dropped at the next pass where the table is gone and the line still says watched", async () => {
		const { state, store } = ledger(40);
		await settleUnread(dir, store, NOON);
		state.top = undefined;

		const did = await settleUnread(dir, store, NOON + HALF_HOUR);

		expect(did).toEqual({ kind: "dropped" });
		expect(said()).toEqual({ table: "sightings", dropped: at(HALF_HOUR) });
	});

	it("keeps what an earlier drop said where the table was gone by the time this one asked", async () => {
		const { state, store } = ledger(40, 9000);
		await watchedThrough(store, NOON, NOON + UNREAD_QUIET_MS);
		state.top = 0;
		const goneSince = {
			unreadTop: store.unreadTop,
			dropUnread: async (): Promise<number | undefined> => undefined,
		};

		await watchedThrough(
			goneSince,
			NOON + 2 * UNREAD_QUIET_MS,
			NOON + 3 * UNREAD_QUIET_MS,
		);

		expect(said()).toEqual({
			table: "sightings",
			dropped: at(UNREAD_QUIET_MS),
			pagesFreed: 9000,
			dropMs: 0,
			droppedAgain: at(3 * UNREAD_QUIET_MS),
		});
	});

	it("leaves the line another pass wrote of its drop, where the table was gone by the time this one asked", async () => {
		const { store } = ledger(40);
		const droppedElsewhere = {
			unreadTop: store.unreadTop,
			dropUnread: async (): Promise<number | undefined> => {
				writeFileSync(
					join(dir, UNREAD_NAME),
					JSON.stringify({
						table: "sightings",
						dropped: at(7),
						pagesFreed: 600_000,
					}),
				);
				return undefined;
			},
		};

		await watchedThrough(droppedElsewhere, NOON, NOON + UNREAD_QUIET_MS);

		expect(said()).toEqual({
			table: "sightings",
			dropped: at(7),
			pagesFreed: 600_000,
		});
	});

	it("keeps the first drop's time and pages where a table made again is dropped later", async () => {
		// The first drop freed what older code had gathered; the drop
		// of a table made again, empty, frees a page or two.
		const { state, store, clock } = ledger(40, 9000, 4200);
		await watchedThrough(store, NOON, NOON + UNREAD_QUIET_MS, clock);
		state.top = 0;
		state.took = 7;
		state.frees = 2;

		const did = await watchedThrough(
			store,
			NOON + 2 * UNREAD_QUIET_MS,
			NOON + 3 * UNREAD_QUIET_MS,
			clock,
		);

		expect(did).toEqual({ kind: "dropped", pagesFreed: 2, dropMs: 7 });
		expect(said()).toEqual({
			table: "sightings",
			dropped: at(UNREAD_QUIET_MS),
			pagesFreed: 9000,
			dropMs: 4200,
			droppedAgain: at(3 * UNREAD_QUIET_MS),
		});
	});

	it("writes nothing for a ledger that holds no such table", async () => {
		const { store } = ledger(undefined);

		const did = await settleUnread(dir, store, NOON);

		expect(did).toEqual({ kind: "none" });
		expect(() => said()).toThrow();
	});

	it("keeps the line of a drop where the table is gone", async () => {
		const { store } = ledger(40, 9000);
		await watchedThrough(store, NOON, NOON + UNREAD_QUIET_MS);

		const did = await settleUnread(dir, store, NOON + 2 * UNREAD_QUIET_MS);

		expect(did).toEqual({ kind: "none" });
		expect(said()).toEqual({
			table: "sightings",
			dropped: at(UNREAD_QUIET_MS),
			pagesFreed: 9000,
			dropMs: 0,
		});
	});

	it("watches a table older code made again after a drop, and keeps what the drop said", async () => {
		const { state, store } = ledger(40, 9000);
		await watchedThrough(store, NOON, NOON + UNREAD_QUIET_MS);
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
			seen: at(2 * UNREAD_QUIET_MS),
			stillMs: 0,
			dropped: at(UNREAD_QUIET_MS),
			pagesFreed: 9000,
			dropMs: 0,
		});
	});

	it("starts its watch anew over a line that can't be read, or one that says no time watched", async () => {
		const { state, store } = ledger(40);
		writeFileSync(join(dir, UNREAD_NAME), "{ not a line");

		const did = await settleUnread(dir, store, NOON);

		expect(did).toEqual({ kind: "watched", top: 40, since: at(0) });
		writeFileSync(
			join(dir, UNREAD_NAME),
			JSON.stringify({ table: "sightings", top: 40, since: at(-9e9) }),
		);
		await settleUnread(dir, store, NOON);
		expect(said()).toMatchObject({ since: at(0), stillMs: 0 });
		expect(state.drops).toBe(0);
	});

	it("throws nothing where the table can't be asked of, and the line says why", async () => {
		const { store } = ledger(40);
		await settleUnread(dir, store, NOON);
		const unasked = {
			unreadTop: async (): Promise<number | undefined> => {
				throw new Error("disk I/O error");
			},
			dropUnread: async () => undefined,
		};

		expect(await settleUnread(dir, unasked, NOON + HALF_HOUR)).toEqual({
			kind: "failed",
			why: "disk I/O error",
		});
		expect(said()).toEqual({
			table: "sightings",
			top: 40,
			since: at(0),
			seen: at(0),
			stillMs: 0,
			failed: "disk I/O error",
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
	const never = new AbortController().signal;

	it("settles the table after it has indexed, and answers the indexing's own outcome", async () => {
		const { store } = ledger(40);
		const order: string[] = [];
		const keeping = settlingAfter(
			() => dir,
			async () => ({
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
			never,
			() => NOON,
		);

		const outcome = await keeping.pass(never);

		expect(outcome).toBe(OUTCOME);
		expect(order).toEqual(["indexed", "settled"]);
		expect(said()).toMatchObject({ table: "sightings", top: 40 });
	});

	it("leaves the table be where the pass lost its lease", async () => {
		const { state, store } = ledger(40);
		const lost = new AbortController();
		const keeping = settlingAfter(
			() => dir,
			async () => store,
			async () => {
				lost.abort();
				return OUTCOME;
			},
			never,
			() => NOON,
		);

		await keeping.pass(lost.signal);

		expect(state.top, "the table's top row").toBe(40);
		expect(() => said(), "no line is written").toThrow();
	});

	it("leaves the table be where its load is ending: the ledger is about to close", async () => {
		const { store } = ledger(40);
		const ending = new AbortController();
		const keeping = settlingAfter(
			() => dir,
			async () => store,
			async () => {
				ending.abort();
				return OUTCOME;
			},
			ending.signal,
			() => NOON,
		);

		await keeping.pass(never);

		expect(() => said(), "no line is written").toThrow();
	});

	it("says a pass is under way until its settling is over, so a close can wait for it", async () => {
		const { store } = ledger(40);
		let settle: (top: number) => void = () => undefined;
		const asked = new Promise<number>((resolve) => {
			settle = resolve;
		});
		const keeping = settlingAfter(
			() => dir,
			async () => ({ ...store, unreadTop: () => asked }),
			async () => OUTCOME,
			never,
			() => NOON,
		);
		expect(keeping.underWay(), "before any pass").toBe(null);

		const pass = keeping.pass(never);
		const underWay = keeping.underWay();
		expect(underWay, "while the pass runs").not.toBe(null);
		let over = false;
		void underWay?.then(() => {
			over = true;
		});
		// The indexing has answered by now; the settling still asks.
		await new Promise((resolve) => setImmediate(resolve));
		expect(over, "over while the settling asks").toBe(false);

		settle(40);
		await pass;
		await underWay;

		expect(keeping.underWay(), "after the pass").toBe(null);
	});
});
