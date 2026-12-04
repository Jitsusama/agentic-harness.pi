/**
 * What sessions on other machines said they took, kept by session and
 * day beside the turns read from this machine's logs, on a ledger in
 * memory.
 */

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	type DayElsewhere,
	openTurnStore,
	type TurnRecord,
} from "../../../../lib/core/observability/ledger/index.ts";
import { toOlderShape } from "./older-shape.ts";

const HEARD = "2026-12-03T19:00:00.000Z";

function day(over: Partial<DayElsewhere> = {}): DayElsewhere {
	return {
		sessionId: "far-1",
		day: "2026-12-03",
		machine: "room-a",
		quest: "QEST-1",
		model: "claude-fable-5-2",
		turns: 10,
		cost: 4,
		lastAt: "2026-12-03T18:55:00.000Z",
		since: null,
		...over,
	};
}

/** The session's next day, on a machine whose clock is UTC's. */
function nextDay(over: Partial<DayElsewhere> = {}): DayElsewhere {
	return day({
		day: "2026-12-04",
		turns: 5,
		cost: 5,
		lastAt: "2026-12-04T01:00:00.000Z",
		since: "2026-12-04T00:00:00.000Z",
		...over,
	});
}

/** A turn read from a log on this machine. */
function turn(sessionId: string, timestamp: string): TurnRecord {
	return {
		entryId: `e-${timestamp}`,
		sessionId,
		timestamp,
		kind: "assistant",
		model: "claude-fable-5-2",
		thinkingLevel: null,
		tokens: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, total: 2 },
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 1 },
		cacheWrite1h: 0,
		droppedBefore: null,
		firstKeptEntryId: null,
		digest: `${sessionId}-${timestamp}`,
	};
}

describe("spend on other machines", () => {
	it("counts a day a session elsewhere said, apart from the ledger's total", async () => {
		const store = await openTurnStore(":memory:");

		const heard = await store.hearElsewhere([day()], HEARD);

		expect(heard).toEqual({ said: 1, fresh: 1, grown: 0 });
		expect(await store.elsewhereTotal()).toEqual({
			cost: 4,
			turns: 10,
			sessions: 1,
			machines: 1,
			firstDay: "2026-12-03",
			lastHeard: HEARD,
		});
		expect((await store.total()).turns).toBe(0);
	});

	it("holds nothing while nothing has been heard", async () => {
		const store = await openTurnStore(":memory:");

		expect(await store.elsewhereTotal()).toEqual({
			cost: 0,
			turns: 0,
			sessions: 0,
			machines: 0,
			firstDay: null,
			lastHeard: null,
		});
		expect(await store.elsewhereBy("machine")).toEqual([]);
	});

	it("takes a day's later count over its earlier one, once", async () => {
		const store = await openTurnStore(":memory:");
		await store.hearElsewhere([day()], HEARD);

		const later = "2026-12-03T19:30:00.000Z";
		const heard = await store.hearElsewhere(
			[day({ turns: 25, cost: 9.5 })],
			later,
		);

		expect(heard).toEqual({ said: 1, fresh: 0, grown: 1 });
		expect(await store.elsewhereTotal()).toMatchObject({
			cost: 9.5,
			turns: 25,
			sessions: 1,
			lastHeard: later,
		});
	});

	it("keeps the greater count when a session says less than it did", async () => {
		const store = await openTurnStore(":memory:");
		await store.hearElsewhere([day({ turns: 25, cost: 9.5 })], HEARD);

		const heard = await store.hearElsewhere(
			[day({ turns: 3, cost: 1 })],
			"2026-12-03T20:00:00.000Z",
		);

		expect(heard).toEqual({ said: 1, fresh: 0, grown: 0 });
		expect(await store.elsewhereTotal()).toMatchObject({
			cost: 9.5,
			turns: 25,
			lastHeard: HEARD,
		});
	});

	it("keeps each of a session's days", async () => {
		const store = await openTurnStore(":memory:");

		await store.hearElsewhere(
			[day(), day({ day: "2026-12-04", turns: 2, cost: 1 })],
			HEARD,
		);

		expect(await store.elsewhereBy("day")).toEqual([
			{ key: "2026-12-03", cost: 4, turns: 10 },
			{ key: "2026-12-04", cost: 1, turns: 2 },
		]);
	});

	it("cuts by quest, model, session and machine, the unnamed kept as a slice", async () => {
		const store = await openTurnStore(":memory:");
		await store.hearElsewhere(
			[
				day(),
				day({
					sessionId: "far-2",
					machine: "room-b",
					quest: null,
					model: null,
					turns: 1,
					cost: 0.5,
				}),
			],
			HEARD,
		);

		expect(await store.elsewhereBy("quest")).toEqual([
			{ key: "QEST-1", cost: 4, turns: 10 },
			{ key: "", cost: 0.5, turns: 1 },
		]);
		expect(await store.elsewhereBy("model")).toEqual([
			{ key: "claude-fable-5-2", cost: 4, turns: 10 },
			{ key: "", cost: 0.5, turns: 1 },
		]);
		expect(await store.elsewhereBy("session")).toEqual([
			{ key: "far-1", cost: 4, turns: 10 },
			{ key: "far-2", cost: 0.5, turns: 1 },
		]);
		expect(await store.elsewhereBy("machine")).toEqual([
			{ key: "room-a", cost: 4, turns: 10 },
			{ key: "room-b", cost: 0.5, turns: 1 },
		]);
	});

	it("takes off the turns of that day this machine's logs hold", async () => {
		const store = await openTurnStore(":memory:");
		// Made here at 09:00, before the session moved to another machine.
		await store.recordTurns([turn("far-1", "2026-12-03T09:00:00.000Z")]);

		await store.hearElsewhere([day({ turns: 6, cost: 2 })], HEARD);
		await store.hearElsewhere(
			[day({ turns: 10, cost: 4, lastAt: "2026-12-03T19:25:00.000Z" })],
			"2026-12-03T19:30:00.000Z",
		);

		expect(await store.elsewhereTotal()).toMatchObject({ cost: 3, turns: 9 });
	});

	it("leaves out a session whose log came here after it went quiet", async () => {
		const store = await openTurnStore(":memory:");
		// Heard once its work was done, then carried here with its log:
		// every turn of it was made before it was first heard.
		await store.hearElsewhere(
			[
				day({ turns: 2, cost: 2, lastAt: "2026-12-03T15:00:00.000Z" }),
				day({ sessionId: "far-2" }),
			],
			HEARD,
		);

		await store.recordTurns([
			turn("far-1", "2026-12-03T14:00:00.000Z"),
			turn("far-1", "2026-12-03T15:00:00.000Z"),
		]);

		expect(await store.elsewhereBy("session")).toEqual([
			{ key: "far-2", cost: 4, turns: 10 },
		]);
		expect((await store.total()).turns).toBe(2);
	});

	it("leaves out a held day in a ledger its log reached first", async () => {
		const store = await openTurnStore(":memory:");
		await store.recordTurns([
			turn("far-1", "2026-12-03T14:00:00.000Z"),
			turn("far-1", "2026-12-03T15:00:00.000Z"),
		]);

		await store.hearElsewhere(
			[day({ turns: 2, cost: 2, lastAt: "2026-12-03T15:00:00.000Z" })],
			HEARD,
		);

		expect(await store.elsewhereTotal()).toMatchObject({ sessions: 0 });
	});

	it("still counts what a session made elsewhere after it worked here", async () => {
		const store = await openTurnStore(":memory:");
		await store.hearElsewhere([day({ turns: 3, cost: 3 })], HEARD);

		// Its log here ends where it moved away: two of the day's three.
		await store.recordTurns([
			turn("far-1", "2026-12-03T14:00:00.000Z"),
			turn("far-1", "2026-12-03T15:00:00.000Z"),
		]);

		expect(await store.elsewhereTotal()).toMatchObject({ cost: 1, turns: 1 });
	});

	it.each([
		["before any clock's day of that date began", "2026-12-02T09:59:59.000Z"],
		["more than a day before its last turn", "2026-12-02T17:54:59.000Z"],
		["after its last turn", "2026-12-03T19:00:01.000Z"],
	])("takes nothing off for a turn made here %s", async (_when, at) => {
		const store = await openTurnStore(":memory:");
		await store.recordTurns([turn("far-1", at)]);

		await store.hearElsewhere([day()], HEARD);

		expect(await store.elsewhereTotal()).toMatchObject({ cost: 4, turns: 10 });
	});

	it.each([
		["a day before its last turn", "2026-12-02T17:55:00.000Z"],
		["as its last turn's line was stamped", "2026-12-03T19:00:00.000Z"],
	])("takes off a turn made here %s", async (_when, at) => {
		const store = await openTurnStore(":memory:");
		await store.recordTurns([turn("far-1", at)]);

		await store.hearElsewhere([day()], HEARD);

		expect(await store.elsewhereTotal()).toMatchObject({ cost: 3, turns: 9 });
	});

	it.each([
		["as early as a day begins on any clock", "2026-12-02T10:00:00.000Z", 9],
		["as late as a day ends on any clock", "2026-12-04T12:00:00.000Z", 9],
		["before any clock's day began", "2026-12-02T09:59:59.000Z", 10],
		["after any clock's day ended", "2026-12-04T12:00:01.000Z", 10],
	])(
		"with no last turn said, reads a turn made here %s",
		async (_when, at, left) => {
			const store = await openTurnStore(":memory:");
			await store.recordTurns([turn("far-1", at)]);

			await store.hearElsewhere([day({ lastAt: null })], HEARD);

			expect((await store.elsewhereTotal()).turns).toBe(left);
		},
	);

	it("reads a last turn no clock's day of that date holds as none said", async () => {
		const store = await openTurnStore(":memory:");
		await store.recordTurns([turn("far-1", "2026-12-04T11:00:00.000Z")]);

		await store.hearElsewhere(
			[day({ lastAt: "2026-11-01T00:00:00.000Z" })],
			HEARD,
		);

		expect((await store.elsewhereTotal()).turns).toBe(9);
	});

	it("keeps a day whole for a session that worked here until the evening before", async () => {
		const store = await openTurnStore(":memory:");
		// Here until 20:00Z, then carried to a machine on UTC's clock,
		// whose day began four hours on: none of these is in its count.
		await store.recordTurns([
			turn("far-1", "2026-12-03T15:00:00.000Z"),
			turn("far-1", "2026-12-03T19:00:00.000Z"),
			turn("far-1", "2026-12-03T20:00:00.000Z"),
		]);

		await store.hearElsewhere([nextDay()], "2026-12-04T01:05:00.000Z");

		expect(await store.elsewhereTotal()).toMatchObject({ cost: 5, turns: 5 });
	});

	it("takes off a turn made here after the day it says began", async () => {
		const store = await openTurnStore(":memory:");
		await store.recordTurns([
			turn("far-1", "2026-12-03T23:59:59.999Z"),
			turn("far-1", "2026-12-04T00:00:00.000Z"),
		]);

		await store.hearElsewhere([nextDay()], "2026-12-04T01:05:00.000Z");

		expect(await store.elsewhereTotal()).toMatchObject({ cost: 4, turns: 4 });
	});

	it("takes a turn here off one day only, where neither says when it began", async () => {
		const store = await openTurnStore(":memory:");
		// Made here in the afternoon, before the session moved away: the
		// day it moved counts it, and the next day's guess reaches it too.
		await store.recordTurns([turn("far-1", "2026-12-03T15:00:00.000Z")]);

		await store.hearElsewhere(
			[day({ turns: 4, cost: 4 }), nextDay({ since: null })],
			"2026-12-04T01:05:00.000Z",
		);

		expect(await store.elsewhereBy("day")).toEqual([
			{ key: "2026-12-04", cost: 5, turns: 5 },
			{ key: "2026-12-03", cost: 3, turns: 3 },
		]);
	});

	it("still takes a turn here off a day that guesses its start, with no day before it", async () => {
		const store = await openTurnStore(":memory:");
		await store.recordTurns([turn("far-1", "2026-12-03T15:00:00.000Z")]);

		await store.hearElsewhere(
			[nextDay({ since: null })],
			"2026-12-04T01:05:00.000Z",
		);

		expect(await store.elsewhereTotal()).toMatchObject({ cost: 4, turns: 4 });
	});

	it("takes a turn off both days that say they hold it, as two clocks can", async () => {
		const store = await openTurnStore(":memory:");
		// Made here at 00:30Z: the evening of the 3rd on a clock five
		// hours behind UTC, and the 4th on UTC's, so each day counted it.
		await store.recordTurns([turn("far-1", "2026-12-04T00:30:00.000Z")]);

		await store.hearElsewhere(
			[
				day({
					turns: 4,
					cost: 4,
					since: "2026-12-03T05:00:00.000Z",
					lastAt: "2026-12-04T00:45:00.000Z",
				}),
				nextDay(),
			],
			"2026-12-04T01:05:00.000Z",
		);

		expect(await store.elsewhereBy("day")).toEqual([
			{ key: "2026-12-04", cost: 4, turns: 4 },
			{ key: "2026-12-03", cost: 3, turns: 3 },
		]);
	});

	const LAST = "2026-12-04T01:00:00.000Z";

	it.each([
		["later than any clock's day of it", "2026-12-05T12:00:01.000Z", null],
		["after its last turn", "2026-12-04T01:00:01.000Z", LAST],
		["that isn't a time", "midnight", LAST],
	])("reads a beginning %s as none said", async (_what, since, lastAt) => {
		const store = await openTurnStore(":memory:");
		// Inside the guess, which reaches back to 10:00Z on the 3rd.
		await store.recordTurns([turn("far-1", "2026-12-03T15:00:00.000Z")]);

		await store.hearElsewhere(
			[nextDay({ since, lastAt })],
			"2026-12-04T01:05:00.000Z",
		);

		expect((await store.elsewhereTotal()).turns).toBe(4);
	});

	// The round on #2720, C: a count begun afresh after a carry began at
	// the carry, which may be any time of its day.
	it("takes a beginning said part way through its day", async () => {
		const store = await openTurnStore(":memory:");
		// Made here that day before the count began, and inside what a
		// guess from its last turn would reach (from 19:00Z on the 3rd).
		await store.recordTurns([turn("far-1", "2026-12-04T10:00:00.000Z")]);

		await store.hearElsewhere(
			[
				nextDay({
					since: "2026-12-04T14:00:00.000Z",
					lastAt: "2026-12-04T20:00:00.000Z",
				}),
			],
			"2026-12-04T20:05:00.000Z",
		);

		expect((await store.elsewhereTotal()).turns).toBe(5);
	});

	// The round on #2722: a session carried west arrives on a date it
	// has counted already. It goes on counting the day it brought, so
	// that day runs from its start on the clock ahead to its last turn
	// on the one behind, and the date before keeps its own row.
	it("takes a day counted on across a carry west as one day, the date before left as it was", async () => {
		const store = await openTurnStore(":memory:");
		// Made here, five hours behind UTC, after the carry: on the 3rd
		// by this clock, and on the 4th, all under the 4th's count.
		await store.recordTurns([
			turn("far-1", "2026-12-04T02:00:00.000Z"),
			turn("far-1", "2026-12-04T20:00:00.000Z"),
			turn("far-1", "2026-12-05T04:29:00.000Z"),
		]);

		await store.hearElsewhere(
			[
				day({ turns: 20, cost: 20, lastAt: "2026-12-03T10:30:00.000Z" }),
				// Begun thirteen hours ahead of UTC: five turns there, three here.
				nextDay({
					turns: 8,
					cost: 8,
					since: "2026-12-03T11:00:00.000Z",
					lastAt: "2026-12-05T04:29:00.000Z",
				}),
			],
			"2026-12-05T04:30:00.000Z",
		);

		expect(await store.elsewhereBy("day")).toEqual([
			{ key: "2026-12-03", cost: 20, turns: 20 },
			{ key: "2026-12-04", cost: 5, turns: 5 },
		]);
	});

	// The round on #2720, B: a day heard first with no beginning, then
	// with one, kept the earlier guess as its start and read as exact,
	// so a turn the day before also held came off both.
	it("takes a turn off one day alone where a later day's start is still an earlier guess", async () => {
		const store = await openTurnStore(":memory:");
		// Inside the 3rd's times, and inside the 4th's guess, which
		// reaches back to 10:00Z on the 3rd.
		await store.recordTurns([turn("far-1", "2026-12-03T15:00:00.000Z")]);

		await store.hearElsewhere(
			[day(), nextDay({ since: null })],
			"2026-12-04T01:05:00.000Z",
		);
		// Grown, as a hearing writes a day again only where it has.
		await store.hearElsewhere(
			[nextDay({ turns: 6, cost: 6, lastAt: "2026-12-04T02:00:00.000Z" })],
			"2026-12-04T02:05:00.000Z",
		);

		expect(await store.elsewhereBy("day")).toEqual([
			{ key: "2026-12-04", cost: 6, turns: 6 },
			{ key: "2026-12-03", cost: 3, turns: 9 },
		]);
	});

	it("reads a beginning earlier than any clock's for it as none said", async () => {
		const store = await openTurnStore(":memory:");
		// After the beginning said, before the guess, which starts at
		// 10:00Z on the 3rd: a slip can't reach further back than a guess.
		await store.recordTurns([turn("far-1", "2026-12-03T09:30:00.000Z")]);

		await store.hearElsewhere(
			[nextDay({ since: "2026-12-03T09:00:00.000Z" })],
			"2026-12-04T01:05:00.000Z",
		);

		expect((await store.elsewhereTotal()).turns).toBe(5);
	});

	// The round on #2731, A: a day counted on across a carry west runs
	// far past one clock's day, and one that said when it began but no
	// last turn was read for a day and no longer, so a turn made here
	// late in it stayed in its count and in this machine's own.
	it.each([
		[
			"a day and more after it began, as one counted on is",
			"T01:05:00.001Z",
			4,
		],
		["as late as its date ends on any clock", "T12:00:00.000Z", 4],
		["after its date ended on every clock", "T12:00:00.001Z", 5],
	])(
		"with a beginning and no last turn said, reads a turn made here %s",
		async (_when, at, left) => {
			const store = await openTurnStore(":memory:");
			await store.recordTurns([turn("far-1", `2026-12-05${at}`)]);

			await store.hearElsewhere(
				[nextDay({ lastAt: null })],
				"2026-12-04T01:05:00.000Z",
			);

			expect((await store.elsewhereTotal()).turns).toBe(left);
		},
	);

	it("narrows a guessed start and widens the end as the last turn moves on", async () => {
		const store = await openTurnStore(":memory:");
		await store.recordTurns([
			// Inside the first guess (from 11:00Z on the 2nd), before the
			// second (from 17:55Z).
			turn("far-1", "2026-12-02T15:00:00.000Z"),
			// After the first hearing's last turn, before the second's.
			turn("far-1", "2026-12-03T18:00:00.000Z"),
		]);

		await store.hearElsewhere(
			[day({ turns: 6, cost: 6, lastAt: "2026-12-03T12:00:00.000Z" })],
			"2026-12-03T12:05:00.000Z",
		);
		const first = await store.elsewhereTotal();
		await store.hearElsewhere([day({ turns: 10, cost: 10 })], HEARD);

		expect(first).toMatchObject({ cost: 5, turns: 5 });
		expect(await store.elsewhereTotal()).toMatchObject({ cost: 9, turns: 9 });
	});

	it.each([
		["the later one first", "T05:00:00.000Z", "T00:00:00.000Z"],
		["the earlier one first", "T00:00:00.000Z", "T05:00:00.000Z"],
	])(
		"holds a day said from two clocks to its earliest beginning, %s",
		async (_order, first, second) => {
			const store = await openTurnStore(":memory:");
			await store.recordTurns([turn("far-1", "2026-12-03T02:00:00.000Z")]);

			await store.hearElsewhere(
				[day({ turns: 5, cost: 5, since: `2026-12-03${first}` })],
				"2026-12-03T18:56:00.000Z",
			);
			await store.hearElsewhere(
				[day({ turns: 8, cost: 8, since: `2026-12-03${second}` })],
				HEARD,
			);

			expect(await store.elsewhereTotal()).toMatchObject({ turns: 7 });
		},
	);

	it("keeps an earlier guess over a beginning said later that day", async () => {
		const store = await openTurnStore(":memory:");
		// The greater count kept may be the one that said no beginning.
		await store.recordTurns([turn("far-1", "2026-12-03T02:00:00.000Z")]);

		await store.hearElsewhere(
			[day({ turns: 5, cost: 5 })],
			"2026-12-03T18:56:00.000Z",
		);
		await store.hearElsewhere(
			[day({ turns: 8, cost: 8, since: "2026-12-03T05:00:00.000Z" })],
			HEARD,
		);

		expect(await store.elsewhereTotal()).toMatchObject({ turns: 7 });
	});

	it("never narrows a start past one a count of that day once said", async () => {
		const store = await openTurnStore(":memory:");
		// Before the beginning said, inside the second hearing's guess
		// (from 19:00Z on the 3rd) and before the third's (from 22:00Z).
		await store.recordTurns([turn("far-1", "2026-12-03T20:00:00.000Z")]);

		await store.hearElsewhere([nextDay()], "2026-12-04T01:05:00.000Z");
		const said = await store.elsewhereTotal();
		await store.hearElsewhere(
			[nextDay({ turns: 8, since: null, lastAt: "2026-12-04T20:00:00.000Z" })],
			"2026-12-04T20:05:00.000Z",
		);
		await store.hearElsewhere(
			[nextDay({ turns: 9, since: null, lastAt: "2026-12-04T23:00:00.000Z" })],
			"2026-12-04T23:05:00.000Z",
		);

		expect(said.turns).toBe(5);
		expect((await store.elsewhereTotal()).turns).toBe(8);
	});

	it("takes when a day began into a ledger written before it was said", async () => {
		const path = join(mkdtempSync(join(tmpdir(), "ledger-")), "ledger.db");
		const store = await openTurnStore(path);
		await store.recordTurns([turn("far-1", "2026-12-03T15:00:00.000Z")]);
		await store.hearElsewhere([day({ turns: 4, cost: 4 })], HEARD);
		await store.close();
		await toOlderShape(
			path,
			"ALTER TABLE days_said_elsewhere DROP COLUMN began",
		);

		const reopened = await openTurnStore(path);
		await reopened.hearElsewhere([nextDay()], "2026-12-04T01:05:00.000Z");

		expect(await reopened.elsewhereBy("day")).toEqual([
			{ key: "2026-12-04", cost: 5, turns: 5 },
			{ key: "2026-12-03", cost: 3, turns: 3 },
		]);
		await reopened.close();
	});

	it("takes off no call a session made off its own loop", async () => {
		const store = await openTurnStore(":memory:");
		await store.recordTurns([
			{ ...turn("far-1", "2026-12-03T14:00:00.000Z"), kind: "side" },
		]);

		await store.hearElsewhere([day()], HEARD);

		expect(await store.elsewhereTotal()).toMatchObject({ cost: 4, turns: 10 });
	});

	it("leaves out a day that isn't a date", async () => {
		const store = await openTurnStore(":memory:");

		const heard = await store.hearElsewhere([day({ day: "today" })], HEARD);

		expect(heard).toEqual({ said: 1, fresh: 0, grown: 0 });
	});

	it("counts a session said twice in one hearing once, at its greatest", async () => {
		const store = await openTurnStore(":memory:");

		const heard = await store.hearElsewhere(
			[day({ turns: 4, cost: 1 }), day({ turns: 10, cost: 4 })],
			HEARD,
		);

		expect(heard).toEqual({ said: 2, fresh: 1, grown: 0 });
		expect(await store.elsewhereTotal()).toMatchObject({ cost: 4, turns: 10 });
	});
});
