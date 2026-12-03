/**
 * What sessions on other machines said they took, kept by session and
 * day beside the turns read from this machine's logs, on a ledger in
 * memory.
 */

import { describe, expect, it } from "vitest";
import {
	type DayElsewhere,
	openTurnStore,
	type TurnRecord,
} from "../../../../lib/core/observability/ledger/index.ts";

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
		...over,
	};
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

	it("takes off what a day held when first heard, for a session that worked here that day", async () => {
		const store = await openTurnStore(":memory:");
		// Made here at 09:00, before the session moved to another machine.
		await store.recordTurns([turn("far-1", "2026-12-03T09:00:00.000Z")]);

		await store.hearElsewhere([day({ turns: 6, cost: 2 })], HEARD);
		await store.hearElsewhere(
			[day({ turns: 10, cost: 4 })],
			"2026-12-03T19:30:00.000Z",
		);

		expect(await store.elsewhereTotal()).toMatchObject({ cost: 2, turns: 4 });
	});

	it("takes nothing off for turns made here days before", async () => {
		const store = await openTurnStore(":memory:");
		await store.recordTurns([turn("far-1", "2026-11-30T09:00:00.000Z")]);

		await store.hearElsewhere([day()], HEARD);

		expect(await store.elsewhereTotal()).toMatchObject({ cost: 4, turns: 10 });
	});

	it("leaves out a session whose log has since come here", async () => {
		const store = await openTurnStore(":memory:");
		await store.hearElsewhere([day(), day({ sessionId: "far-2" })], HEARD);

		// The session's log, carried here whole, holds a turn made after
		// it was first heard elsewhere.
		await store.recordTurns([turn("far-1", "2026-12-03T19:05:00.000Z")]);

		expect(await store.elsewhereBy("session")).toEqual([
			{ key: "far-2", cost: 4, turns: 10 },
		]);
		expect((await store.total()).turns).toBe(1);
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
