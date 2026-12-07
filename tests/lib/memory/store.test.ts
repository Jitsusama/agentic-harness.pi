import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDb } from "../../../lib/core/internal/sqlite/db.ts";
import type { MemoryStore, Scope } from "../../../lib/memory/index.ts";
import { openMemoryStore } from "../../../lib/memory/store.ts";

const quest: Scope = { kind: "quest", id: "QEST-1" };
const other: Scope = { kind: "quest", id: "QEST-2" };
const global: Scope = { kind: "global" };

let store: MemoryStore;
beforeEach(async () => {
	store = await openMemoryStore(":memory:");
});
afterEach(async () => {
	await store.close();
});

describe("memory store", () => {
	it("round-trips a retained fact within its scope", async () => {
		const fact = await store.retain({
			scope: quest,
			text: "retry lives in supervisor.ts",
		});
		expect(fact.id).toBeGreaterThan(0);
		const recalled = await store.recall({ scope: quest });
		expect(recalled.map((f) => f.text)).toEqual([
			"retry lives in supervisor.ts",
		]);
	});

	it("hands each retain back its own fact when several run at once", async () => {
		// Parallel tool calls retain side by side. Answering with the
		// newest row in the scope told one call it had saved the other's
		// fact, and the id it handed on then edited the wrong one.
		const facts = await Promise.all(
			["first", "second", "third"].map((text) =>
				store.retain({ scope: quest, text }),
			),
		);
		expect(facts.map((fact) => fact.text)).toEqual([
			"first",
			"second",
			"third",
		]);
		expect(new Set(facts.map((fact) => fact.id)).size).toBe(3);
	});

	it("does not recall facts from another quest's scope", async () => {
		await store.retain({ scope: quest, text: "mine" });
		await store.retain({ scope: other, text: "theirs" });
		const recalled = await store.recall({ scope: quest, includeGlobal: false });
		expect(recalled.map((f) => f.text)).toEqual(["mine"]);
	});

	it("widens recall to include global facts by default", async () => {
		await store.retain({ scope: quest, text: "scoped" });
		await store.retain({ scope: global, text: "everywhere" });
		const texts = (await store.recall({ scope: quest })).map((f) => f.text);
		expect(texts).toContain("scoped");
		expect(texts).toContain("everywhere");
	});

	it("excludes an invalidated fact from recall", async () => {
		const fact = await store.retain({ scope: quest, text: "wrong" });
		await store.invalidate(fact.id);
		expect(await store.recall({ scope: quest })).toEqual([]);
	});

	it("archives a whole scope on conclusion and stops recalling it", async () => {
		await store.retain({ scope: quest, text: "a" });
		await store.retain({ scope: quest, text: "b" });
		const affected = await store.concludeScope(quest, "archive");
		expect(affected).toBe(2);
		expect(await store.recall({ scope: quest, includeGlobal: false })).toEqual(
			[],
		);
	});

	it("lists a scope's active facts alone, oldest first, without counting a recall", async () => {
		await store.retain({ scope: quest, text: "first" });
		await store.retain({ scope: global, text: "everywhere" });
		await store.retain({ scope: other, text: "elsewhere" });
		const gone = await store.retain({ scope: quest, text: "wrong" });
		await store.invalidate(gone.id);
		await store.retain({ scope: quest, text: "second" });

		const listed = await store.active(quest);

		expect(listed.map((fact) => fact.text)).toEqual(["first", "second"]);
		expect(listed.map((fact) => fact.recalledCount)).toEqual([0, 0]);
		const recalled = await store.recall({ scope: quest, includeGlobal: false });
		expect(recalled.map((fact) => fact.recalledCount)).toEqual([1, 1]);
	});

	it("hands the newest facts of a scope and the global one, with how many older are kept, and counts no recall", async () => {
		for (const text of ["first", "second", "third"]) {
			await store.retain({ scope: quest, text });
		}
		await store.retain({ scope: other, text: "elsewhere" });
		await store.retain({ scope: global, text: "everywhere" });
		const gone = await store.retain({ scope: quest, text: "wrong" });
		await store.invalidate(gone.id);

		const start = await store.newest(quest, 2);

		expect(start.facts.map((fact) => fact.text)).toEqual([
			"everywhere",
			"third",
		]);
		expect(start.older).toBe(2);
		expect(start.facts.map((fact) => fact.recalledCount)).toEqual([0, 0]);
		const again = await store.newest(quest, 2);
		expect(again.facts.map((fact) => fact.recalledCount)).toEqual([0, 0]);
	});

	it("hands a fact kept after the limit was first reached, whatever was recalled before it", async () => {
		// On 7 December a quest's first twelve facts, shown once at a
		// start, led every later start: showing them had counted as a
		// recall, and the most recalled led.
		await store.retain({ scope: quest, text: "first" });
		await store.retain({ scope: quest, text: "second" });
		await store.recall({ scope: quest });
		await store.recall({ scope: quest, text: "first" });
		await store.retain({ scope: quest, text: "kept later" });

		const start = await store.newest(quest, 2);

		expect(start.facts.map((fact) => fact.text)).toEqual([
			"kept later",
			"second",
		]);
		expect(start.older).toBe(1);
	});

	it("hands them in the order they were kept, whatever the clock said as each was", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		try {
			vi.setSystemTime(Date.parse("2026-12-07T12:00:00Z"));
			await store.retain({ scope: quest, text: "kept first" });
			// A clock stepped back, as one set right after running fast is.
			vi.setSystemTime(Date.parse("2026-12-07T11:00:00Z"));
			await store.retain({ scope: quest, text: "kept second" });

			const start = await store.newest(quest, 1);

			expect(start.facts.map((fact) => fact.text)).toEqual(["kept second"]);
		} finally {
			vi.useRealTimers();
		}
	});

	it("hands the global scope's own facts once", async () => {
		await store.retain({ scope: global, text: "everywhere" });
		await store.retain({ scope: quest, text: "a quest's" });

		const start = await store.newest(global, 5);

		expect(start.facts.map((fact) => fact.text)).toEqual(["everywhere"]);
		expect(start.older).toBe(0);
	});

	it("bumps recall stats but keeps old facts (no age eviction)", async () => {
		const fact = await store.retain({ scope: quest, text: "durable" });
		await store.recall({ scope: quest });
		const again = await store.recall({ scope: quest });
		expect(again[0]?.id).toBe(fact.id);
		expect(again[0]?.recalledCount).toBeGreaterThanOrEqual(1);
	});

	it("marks a fact held once, keeping its first reason, and says which of the facts asked after are marked", async () => {
		const clean = await store.retain({ scope: quest, text: "clean" });
		const first = await store.retain({ scope: quest, text: "held first" });
		const second = await store.retain({ scope: quest, text: "held second" });
		const elsewhere = await store.retain({ scope: other, text: "another's" });

		const marked = await store.hold([
			{ id: second.id, reason: "credential" },
			{ id: first.id, reason: "person-id" },
			{ id: elsewhere.id, reason: "credential" },
		]);
		const again = await store.hold([
			{ id: first.id, reason: "credential" },
			{ id: clean.id, reason: "support-case" },
		]);

		expect(marked).toEqual([second.id, first.id, elsewhere.id]);
		expect(again, "only the fact newly marked").toEqual([clean.id]);
		const all = [second.id, elsewhere.id, first.id, clean.id, 9_999];
		expect(await store.marked(all), "those marked, lowest first").toEqual([
			clean.id,
			first.id,
			second.id,
			elsewhere.id,
		]);
		expect(await store.marked([first.id]), "of those asked alone").toEqual([
			first.id,
		]);
		expect(await store.marked([])).toEqual([]);
	});

	// The rounds on #2780 and #2784, A and C: a look reads its facts and
	// then asks for their marks, so a fact that was forgotten, archived
	// or dropped with its scope between the two keeps its mark.
	it.each([
		["invalidated", (id: number) => store.invalidate(id)],
		["amended", (id: number) => store.edit(id, { text: "amended" })],
		["archived with its scope", () => store.concludeScope(quest, "archive")],
		["dropped with its scope", () => store.concludeScope(quest, "drop")],
	] as const)("keeps the mark of a fact since %s", async (_what, change) => {
		const fact = await store.retain({ scope: quest, text: "held" });
		await store.hold([{ id: fact.id, reason: "credential" }]);

		await change(fact.id);

		expect(await store.marked([fact.id])).toEqual([fact.id]);
	});

	// The round on #2786, C: a mark is read by its fact's id alone,
	// which leans on an id never being given to a second fact, the
	// last one's among them once its scope is dropped.
	it("gives a dropped fact's id to no later fact, so its mark marks no other", async () => {
		const folder = mkdtempSync(join(tmpdir(), "store-ids-"));
		const path = join(folder, "memory.db");
		const kept = await openMemoryStore(path);
		const gone = await kept.retain({ scope: quest, text: "held" });
		await kept.hold([{ id: gone.id, reason: "credential" }]);
		await kept.concludeScope(quest, "drop");
		const next = await kept.retain({ scope: quest, text: "clean" });
		await kept.close();
		const again = await openMemoryStore(path);
		await again.concludeScope(quest, "drop");
		const last = await again.retain({ scope: quest, text: "clean too" });

		const marks = await again.marked([gone.id, next.id, last.id]);
		await again.close();
		rmSync(folder, { recursive: true, force: true });
		expect([next.id > gone.id, last.id > next.id], "each id is new").toEqual([
			true,
			true,
		]);
		expect(marks).toEqual([gone.id]);
	});

	// The round on #2755, C: a hold the record of holds didn't take was
	// owed in a session's memory, and went with the session.
	it("owes each hold it newly marks to the record of holds, until told the record took it", async () => {
		const first = await store.retain({ scope: quest, text: "held first" });
		const second = await store.retain({ scope: quest, text: "held second" });
		const elsewhere = await store.retain({ scope: other, text: "another's" });
		await store.hold([
			{ id: second.id, reason: "credential" },
			{ id: first.id, reason: "person-id" },
			{ id: elsewhere.id, reason: "talent" },
		]);
		await store.hold([{ id: first.id, reason: "credential" }]);

		expect(await store.owed(quest), "this scope's, lowest first").toEqual([
			{ id: first.id, reason: "person-id" },
			{ id: second.id, reason: "credential" },
		]);
		expect(await store.owed(global)).toEqual([]);

		await store.invalidate(first.id);
		expect(
			await store.owed(quest),
			"a forgotten fact's hold is owed still",
		).toHaveLength(2);

		await store.recorded([first.id, 9999]);
		expect(await store.owed(quest)).toEqual([
			{ id: second.id, reason: "credential" },
		]);
		expect(await store.owed(other), "another scope's is untouched").toEqual([
			{ id: elsewhere.id, reason: "talent" },
		]);

		await store.hold([{ id: first.id, reason: "credential" }]);
		expect(
			await store.owed(quest),
			"a hold once recorded is never owed again",
		).toHaveLength(1);
	});

	// The round on #2767, E: what is owed was listed through its fact,
	// so a dropped scope's holds were owed and never listed.
	it("owes a hold still where its fact's scope was dropped", async () => {
		const fact = await store.retain({ scope: quest, text: "held" });
		await store.hold([{ id: fact.id, reason: "credential" }]);

		await store.concludeScope(quest, "drop");

		expect(await store.owed(quest)).toEqual([
			{ id: fact.id, reason: "credential" },
		]);
	});

	// The second round on #2767, C: it answered such an id as newly
	// marked, and owed nothing for it.
	// Read in the table itself as well as asked of the store: what is
	// owed joins its facts, so a mark with no fact shows in none of it
	// (the round on #2778, A).
	it("marks nothing, and owes nothing, for a fact it doesn't have", async () => {
		const folder = mkdtempSync(join(tmpdir(), "store-marks-"));
		const path = join(folder, "memory.db");
		const kept = await openMemoryStore(path);
		const fact = await kept.retain({ scope: quest, text: "held" });

		const marked = await kept.hold([
			{ id: 4242, reason: "credential" },
			{ id: fact.id, reason: "credential" },
		]);

		const owed = await kept.owed(quest);
		const asked = await kept.marked([4242, fact.id]);
		await kept.close();
		const db = await openDb(path, { readOnly: true });
		const rows = await db.all<{ fact_id: number }>(
			"SELECT fact_id FROM held ORDER BY fact_id ASC",
		);
		await db.close();
		rmSync(folder, { recursive: true, force: true });
		expect(marked, "each newly marked is owed").toEqual([fact.id]);
		expect(asked, "the marks the store answers").toEqual([fact.id]);
		expect(owed).toEqual([{ id: fact.id, reason: "credential" }]);
		expect(rows, "the table holds no mark for it").toEqual([
			{ fact_id: fact.id },
		]);
	});

	it("owes a hold still where the store is opened again", async () => {
		const folder = mkdtempSync(join(tmpdir(), "store-owed-"));
		const path = join(folder, "memory.db");
		const before = await openMemoryStore(path);
		const fact = await before.retain({ scope: quest, text: "held" });
		await before.hold([{ id: fact.id, reason: "credential" }]);
		await before.close();

		const after = await openMemoryStore(path);
		const owed = await after.owed(quest);
		await after.close();
		rmSync(folder, { recursive: true, force: true });

		expect(owed).toEqual([{ id: fact.id, reason: "credential" }]);
	});
});
