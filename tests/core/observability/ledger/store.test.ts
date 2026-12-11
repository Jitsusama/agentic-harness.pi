import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	openLedgerReader,
	openTurnStore,
	type TurnRecord,
} from "../../../../lib/core/observability/ledger/index.ts";

const COST = {
	input: 0.00002,
	output: 0.0056,
	cacheRead: 0.0005,
	cacheWrite: 0.887,
	total: 0.893,
} as const;

/** The same cost shape with a different total, for grouping assertions. */
function costing(total: number) {
	return { ...COST, total };
}

function turn(overrides: Partial<TurnRecord> = {}): TurnRecord {
	return {
		entryId: "a1",
		sessionId: "s1",
		timestamp: "2026-09-21T17:55:00.000Z",
		kind: "assistant",
		model: "claude-opus-5",
		thinkingLevel: null,
		tokens: {
			input: 4,
			output: 224,
			cacheRead: 1000,
			cacheWrite: 141_937,
			total: 143_165,
		},
		cost: COST,
		cacheWrite1h: 141_937,
		droppedBefore: null,
		firstKeptEntryId: null,
		digest: "d1",
		...overrides,
	};
}

describe("TurnStore", () => {
	it("totals the cost of what it recorded", async () => {
		const store = await openTurnStore(":memory:");

		await store.recordTurns([
			turn({ digest: "d1" }),
			turn({ digest: "d2", cost: costing(1.107) }),
		]);

		const total = await store.total();
		expect(total.cost).toBeCloseTo(2.0, 5);
		expect(total.turns).toBe(2);
		await store.close();
	});

	it("bills a turn once however many times it is indexed", async () => {
		// Forking a session copies entries verbatim, and a re-index sees
		// the same log again. Either one double-bills unless the address
		// is the identity.
		const store = await openTurnStore(":memory:");

		const first = await store.recordTurns([turn({ digest: "d1" })]);
		const again = await store.recordTurns([
			turn({ digest: "d1", sessionId: "fork-of-s1" }),
		]);

		expect(first.inserted).toBe(1);
		expect(again.inserted).toBe(0);
		expect(again.duplicates).toBe(1);
		const total = await store.total();
		expect(total.cost).toBeCloseTo(0.893, 5);
		expect(total.turns).toBe(1);
		await store.close();
	});

	it("keeps an unmetered turn countable without pricing it at zero", async () => {
		const store = await openTurnStore(":memory:");

		await store.recordTurns([
			turn({ digest: "d1" }),
			turn({ digest: "d2", cost: null }),
		]);

		const total = await store.total();
		expect(total.cost).toBeCloseTo(0.893, 5);
		expect(total.turns).toBe(2);
		expect(total.unmetered).toBe(1);
		await store.close();
	});

	it("groups cost by a dimension, heaviest first", async () => {
		const store = await openTurnStore(":memory:");

		await store.recordTurns([
			turn({ digest: "d1", model: "claude-opus-5" }),
			turn({
				digest: "d2",
				model: "claude-sonnet-5",
				cost: costing(0.1),
			}),
			turn({ digest: "d3", model: "claude-opus-5" }),
		]);

		const slices = await store.costBy("model");
		expect(slices).toHaveLength(2);
		expect(slices[0]?.key).toBe("claude-opus-5");
		expect(slices[0]?.cost).toBeCloseTo(1.786, 5);
		expect(slices[0]?.turns).toBe(2);
		expect(slices[1]?.key).toBe("claude-sonnet-5");
		await store.close();
	});

	it("collapses turns that repeat inside one batch", async () => {
		// A single index pass reads many logs at once, and a forked entry
		// appears in every log descended from it. If the collapse only
		// happens between batches, one batch double-bills.
		const store = await openTurnStore(":memory:");

		const outcome = await store.recordTurns([
			turn({ digest: "d1", sessionId: "s1" }),
			turn({ digest: "d1", sessionId: "fork-of-s1" }),
			turn({ digest: "d2" }),
		]);

		expect(outcome.inserted).toBe(2);
		expect(outcome.duplicates).toBe(1);
		const total = await store.total();
		expect(total.turns).toBe(2);
		expect(total.cost).toBeCloseTo(1.786, 5);
		await store.close();
	});

	// 2,500 inserts ran past five seconds beside a full suite at a load
	// of 37; a hang still fails, later.
	it("records a batch larger than SQLite's parameter limit", {
		timeout: 30_000,
	}, async () => {
		// 40,000 turns arrive from one corpus pass. Binding them as one
		// statement exceeds the variable ceiling and throws.
		const store = await openTurnStore(":memory:");

		const many = Array.from({ length: 2500 }, (_, i) =>
			turn({ digest: `d${i}`, cost: costing(0.001) }),
		);
		const outcome = await store.recordTurns(many);

		expect(outcome.inserted).toBe(2500);
		expect((await store.total()).cost).toBeCloseTo(2.5, 5);
		await store.close();
	});

	it("reports one-hour cache writes apart from the rest", async () => {
		// Zero here against a large cache-write total is what proves the
		// long-retention setting is not actually in force.
		const store = await openTurnStore(":memory:");

		await store.recordTurns([
			turn({ digest: "d1", cacheWrite1h: 0 }),
			turn({ digest: "d2", cacheWrite1h: 141_937 }),
		]);

		const total = await store.total();
		expect(total.cacheWriteTokens).toBe(283_874);
		expect(total.cacheWrite1hTokens).toBe(141_937);
		await store.close();
	});
});

describe("what recording writes to the ledger's file", () => {
	let folder: string;
	let db: string;

	beforeEach(() => {
		folder = mkdtempSync(join(tmpdir(), "ledger-writes-"));
		db = join(folder, "ledger.db");
	});

	afterEach(() => {
		rmSync(folder, { recursive: true, force: true });
	});

	/**
	 * How many bytes the ledger's write-ahead log holds. It throws where
	 * there is none, as on a folder that can't hold one: a measure that
	 * read that as nothing written would pass whatever the store wrote.
	 */
	function logged(): number {
		return statSync(`${db}-wal`).size;
	}

	/**
	 * Turns a log holds. Each says a thinking level, so a held one still
	 * runs the statement that fills a fact it lacks, which is the one
	 * statement left for a held turn: the cases hold that it writes
	 * nothing where nothing is lacking.
	 */
	function history(session: string): TurnRecord[] {
		return Array.from({ length: 200 }, (_, i) =>
			turn({
				digest: `d${i}`,
				entryId: `e${i}`,
				sessionId: session,
				thinkingLevel: "high",
			}),
		);
	}

	/** A ledger that holds `history("s1")`, opened again. */
	async function holding() {
		const first = await openTurnStore(db);
		await first.recordTurns(history("s1"));
		await first.close();
		return await openTurnStore(db);
	}

	// On 11 December 2026 two passes that each met 27,400 held turns
	// wrote 606 and 622 MiB to grow a 9.2 GB ledger by 7 MB: a session's
	// log that copies another's history gave a row for every turn of
	// it, each landing on a leaf of its own in an index keyed by the
	// turn's digest.
	it("writes nothing for turns it holds that another session's log copies", async () => {
		const store = await holding();
		const before = logged();

		const outcome = await store.recordTurns(history("a-copy-of-s1"));
		const after = logged();
		await store.recordTurns([turn({ digest: "new", entryId: "new" })]);
		const grown = logged();
		await store.close();

		expect(outcome.inserted).toBe(0);
		expect(outcome.duplicates).toBe(200);
		expect(after - before).toBe(0);
		// Or the measure would say nothing of a store that writes.
		expect(grown).toBeGreaterThan(after);
	});

	it("writes nothing for a log read whole again", async () => {
		const store = await holding();
		const before = logged();

		const outcome = await store.recordTurns(history("s1"));
		const after = logged();
		await store.recordTurns([turn({ digest: "new", entryId: "new" })]);
		const grown = logged();
		await store.close();

		expect(outcome.inserted).toBe(0);
		expect(after - before).toBe(0);
		// Or the measure would say nothing of a store that writes.
		expect(grown).toBeGreaterThan(after);
	});

	it("makes a new ledger with no table of the sessions a turn was seen in", async () => {
		const store = await openTurnStore(db);
		await store.recordTurns(history("s1"));
		await store.close();

		const reader = await openLedgerReader(db);
		const tables = await reader.query(
			"SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
		);
		await reader.close();

		const names = tables.rows.map((row) => Object.values(row)[0]);
		expect(names).toContain("turns");
		expect(names).not.toContain("sightings");
	});
});
