/**
 * A quest's notes, carried: its facts read from one machine's memory
 * store and taken up by another's, each once, and nothing of another
 * quest's; and, each way, nothing the drop rule holds.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	isCarriedNote,
	keepingHolds,
	notesOf,
	recordOwed,
	takeNotes,
} from "../../../../lib/internal/carry/notes.ts";
import type { MemoryStore } from "../../../../lib/memory/index.ts";
import { openMemoryStore } from "../../../../lib/memory/store.ts";

const QUEST = "QEST-20261116-NOTES1";
const OTHER = "QEST-20261116-NOTES2";

let leaving: MemoryStore;
let arriving: MemoryStore;
beforeEach(async () => {
	leaving = await openMemoryStore(":memory:");
	arriving = await openMemoryStore(":memory:");
});
afterEach(async () => {
	vi.unstubAllEnvs();
	await leaving.close();
	await arriving.close();
});

describe("the holds a store owes the record of holds", () => {
	const scope = { kind: "quest", id: QUEST } as const;
	const leavingHold = (fact: number) =>
		({ quest: QUEST, way: "leaving", reason: "credential", fact }) as const;
	const heldFact = async () => {
		const fact = await leaving.retain({ scope, text: "held" });
		await leaving.hold([{ id: fact.id, reason: "credential" }]);
		return fact;
	};

	it("are owed no more once the record took them", async () => {
		const fact = await heldFact();
		const written: unknown[] = [];

		const took = await recordOwed(leaving, QUEST, async (entries) => {
			written.push(...entries);
		});

		expect(took).toBe("recorded");
		expect(written).toEqual([leavingHold(fact.id)]);
		expect(await leaving.owed(scope)).toEqual([]);
	});

	// The round on #2755, C: a carry's holds the record didn't take were
	// told to nobody again.
	it("stay owed where the record of holds couldn't be written", async () => {
		const fact = await heldFact();

		const took = await recordOwed(leaving, QUEST, async () => false);

		expect(took).toBe("record unwritten");
		expect(await leaving.owed(scope)).toEqual([
			{ id: fact.id, reason: "credential" },
		]);
	});

	// The round on #2767, A: a carry and a sharing never stop for their
	// record, so nothing it meets is thrown on.
	it("stay owed where the record of holds threw, and nothing is thrown on", async () => {
		await heldFact();

		const took = await recordOwed(leaving, QUEST, async () => {
			throw new Error("no disk");
		});

		expect(took).toBe("record unwritten");
		expect(await leaving.owed(scope)).toHaveLength(1);
	});

	// The second round on #2767, B: this and a record that refused
	// answered alike, so the record was said unwritable unasked.
	it("are said unread, the record unasked, where the store can't say what it owes", async () => {
		await heldFact();
		vi.spyOn(leaving, "owed").mockRejectedValueOnce(new Error("SQLITE_BUSY"));
		let asked = 0;

		const took = await recordOwed(leaving, QUEST, async () => {
			asked += 1;
		});

		expect(took).toBe("store unread");
		expect(asked).toBe(0);
	});

	// The same round, C: the record took them, so it isn't said that it
	// couldn't; they are written once more, not lost.
	it("are said written, and owed still, where the store couldn't be told the record took them", async () => {
		const fact = await heldFact();
		vi.spyOn(leaving, "recorded").mockRejectedValueOnce(
			new Error("SQLITE_BUSY"),
		);

		const took = await recordOwed(leaving, QUEST, async () => undefined);

		expect(took).toBe("recorded");
		expect(await leaving.owed(scope)).toEqual([
			{ id: fact.id, reason: "credential" },
		]);
	});

	it("ask nothing of the record where none is owed, or only another quest's is", async () => {
		const elsewhere = await leaving.retain({
			scope: { kind: "quest", id: OTHER },
			text: "another's",
		});
		await leaving.hold([{ id: elsewhere.id, reason: "credential" }]);
		let asked = 0;

		const took = await recordOwed(leaving, QUEST, async () => {
			asked += 1;
		});

		expect(took).toBe("recorded");
		expect(asked).toBe(0);
	});

	// The same round, D: a carry wrote what its own look judged, so it
	// wrote a recorded hold again at every carry, and never one whose
	// fact its look no longer judges.
	it("are what a carry writes: each its look marked once, and one a look no longer judges", async () => {
		const value = `pk${"9zQ".repeat(8)}`;
		vi.stubEnv("NOTES_TEST_TOKEN", value);
		await leaving.retain({ scope, text: "clean" });
		const held = await leaving.retain({
			scope,
			text: `it answers to ${value}`,
		});
		const written: unknown[][] = [];
		const record = async (entries: readonly unknown[]) => {
			written.push([...entries]);
		};

		await notesOf(leaving, QUEST, keepingHolds().judging);
		expect(await leaving.owed(scope)).toEqual([
			{ id: held.id, reason: "credential" },
		]);
		await recordOwed(leaving, QUEST, record);
		await notesOf(leaving, QUEST, keepingHolds().judging);
		await recordOwed(leaving, QUEST, record);

		expect(written, "written at the first carry alone").toEqual([
			[leavingHold(held.id)],
		]);

		const gone = await heldFact();
		await leaving.invalidate(gone.id);
		await notesOf(leaving, QUEST, keepingHolds().judging);
		await recordOwed(leaving, QUEST, record);

		expect(written[1], "a forgotten fact's hold is written too").toEqual([
			leavingHold(gone.id),
		]);
	});
});

describe("a quest's carried notes", () => {
	it("are its own facts, with their tags and source, and no other quest's or global ones", async () => {
		await leaving.retain({
			scope: { kind: "quest", id: QUEST },
			text: "the gate is host-gate.sh",
			tags: ["gate"],
			source: "AGENTS.md",
		});
		await leaving.retain({
			scope: { kind: "quest", id: OTHER },
			text: "not ours",
		});
		await leaving.retain({ scope: { kind: "global" }, text: "everyone's" });

		expect(await notesOf(leaving, QUEST, keepingHolds().judging)).toEqual([
			{ text: "the gate is host-gate.sh", tags: ["gate"], source: "AGENTS.md" },
		]);
	});

	it("are taken up once, however often they arrive, beside what was already known", async () => {
		await arriving.retain({
			scope: { kind: "quest", id: QUEST },
			text: "known here already",
		});
		const notes = [
			{ text: "known here already", tags: [] },
			{ text: "carried", tags: ["move"] },
		];

		const { judging } = keepingHolds();
		const first = await takeNotes(arriving, QUEST, notes, judging);
		const again = await takeNotes(arriving, QUEST, notes, judging);

		expect(first, "only the note it lacked was added").toBe(1);
		expect(again, "arriving again adds nothing").toBe(0);
		const facts = await arriving.active({ kind: "quest", id: QUEST });
		expect(facts.map((fact) => [fact.text, fact.tags])).toEqual([
			["known here already", []],
			["carried", ["move"]],
		]);
		expect(await arriving.active({ kind: "quest", id: OTHER })).toEqual([]);
	});

	it("never leave when the drop rule holds them, each hold told by its id and reason", async () => {
		const scope = { kind: "quest", id: QUEST } as const;
		await leaving.retain({ scope, text: "the gate is host-gate.sh" });
		const held = await leaving.retain({
			scope,
			text: "the shop in support case #881234 was charged twice",
		});
		const { judging, holds } = keepingHolds();

		const notes = await notesOf(leaving, QUEST, judging);

		expect(notes.map((note) => note.text)).toEqual([
			"the gate is host-gate.sh",
		]);
		expect(holds).toEqual([
			{ quest: QUEST, way: "leaving", reason: "support-case", fact: held.id },
		]);
	});

	it("are not taken up when the drop rule holds them, each hold told by its origin", async () => {
		const holds: unknown[] = [];
		const judging = {
			tools: {
				readsOthers: (tool: string) => tool === "slack_search_public",
				answersCredential: () => false,
			},
			held: (entry: unknown) => holds.push(entry),
		};

		const added = await takeNotes(
			arriving,
			QUEST,
			[
				{ text: "kept", tags: [] },
				{
					text: "from a channel",
					tags: [],
					origin: { tool: "slack_search_public" },
				},
				{
					text: "from a profile",
					tags: [],
					origin: { tool: "talent_profile", call: "c9" },
				},
			],
			judging,
		);

		expect(added).toBe(1);
		const facts = await arriving.active({ kind: "quest", id: QUEST });
		expect(facts.map((fact) => fact.text)).toEqual(["kept"]);
		expect(holds).toEqual([
			{
				quest: QUEST,
				way: "arriving",
				reason: "reads-others",
				origin: { tool: "slack_search_public" },
			},
			{
				quest: QUEST,
				way: "arriving",
				reason: "talent",
				origin: { tool: "talent_profile", call: "c9" },
			},
		]);
		expect(
			JSON.stringify(holds),
			"no hold carries the note's words",
		).not.toMatch(/from a /);
	});

	// Council 000185, B: a carry judges with what this machine holds.
	it("never leave when they give a credential this machine holds, by its value alone", async () => {
		const value = `pk${"9qZ".repeat(8)}`;
		vi.stubEnv("NOTES_TEST_TOKEN", value);
		const scope = { kind: "quest", id: QUEST } as const;
		await leaving.retain({ scope, text: "the gate is host-gate.sh" });
		const held = await leaving.retain({
			scope,
			text: `the proxy answers to ${value}`,
		});
		const { judging, holds } = keepingHolds();

		const notes = await notesOf(leaving, QUEST, judging);

		expect(notes.map((note) => note.text)).toEqual([
			"the gate is host-gate.sh",
		]);
		expect(holds).toEqual([
			{ quest: QUEST, way: "leaving", reason: "credential", fact: held.id },
		]);
	});

	// #2632's round, A: the carry read the rule alone, so a fact the store
	// had marked held left once the rule no longer held it.
	it("stay home once held, though this machine no longer holds the credential they gave", async () => {
		const value = `pk${"7hK".repeat(8)}`;
		vi.stubEnv("NOTES_TEST_TOKEN", value);
		const scope = { kind: "quest", id: QUEST } as const;
		await leaving.retain({ scope, text: "the gate is host-gate.sh" });
		await leaving.retain({ scope, text: `the proxy answers to ${value}` });
		await notesOf(leaving, QUEST, keepingHolds().judging);
		vi.unstubAllEnvs();
		const { judging, holds } = keepingHolds();

		const notes = await notesOf(leaving, QUEST, judging);

		expect(notes.map((note) => note.text)).toEqual([
			"the gate is host-gate.sh",
		]);
		expect(holds).toEqual([]);
	});

	it("stay home once held, whatever their words are amended to", async () => {
		const scope = { kind: "quest", id: QUEST } as const;
		const held = await leaving.retain({
			scope,
			text: "the shop in support case #881234 was charged twice",
		});
		await notesOf(leaving, QUEST, keepingHolds().judging);
		await leaving.edit(held.id, { text: "a shop was charged twice" });

		const notes = await notesOf(leaving, QUEST, keepingHolds().judging);

		expect(notes).toEqual([]);
	});

	it("stay home once the quest's shared notes marked them held", async () => {
		const scope = { kind: "quest", id: QUEST } as const;
		const kept = await leaving.retain({ scope, text: "the gate is green" });
		const held = await leaving.retain({ scope, text: "held by another look" });
		await leaving.hold([{ id: held.id, reason: "credential" }]);

		const notes = await notesOf(leaving, QUEST, keepingHolds().judging);

		expect(notes.map((note) => note.text)).toEqual([kept.text]);
	});

	it("mark each fact the carry holds, so the quest's shared notes hold it too", async () => {
		const scope = { kind: "quest", id: QUEST } as const;
		const clean = await leaving.retain({
			scope,
			text: "the gate is host-gate.sh",
		});
		const held = await leaving.retain({
			scope,
			text: "the shop in support case #881234 was charged twice",
		});

		await notesOf(leaving, QUEST, keepingHolds().judging);

		// Asked of both: a carry that marked every fact would pass a
		// question about the held one alone (the round on #2786, B).
		expect(await leaving.marked([clean.id, held.id])).toEqual([held.id]);
	});

	// Council 000185, D: a hold keeps the origin's tool and call, never
	// what else a sender put beside them.
	it("tell a hold by its origin's tool and call alone", async () => {
		const { judging, holds } = keepingHolds();

		await takeNotes(
			arriving,
			QUEST,
			[
				{
					text: "from a profile",
					tags: [],
					origin: { tool: "talent_profile", call: "c9", asked: "Jane Roe" },
				},
			],
			judging,
		);

		expect(holds).toEqual([
			{
				quest: QUEST,
				way: "arriving",
				reason: "talent",
				origin: { tool: "talent_profile", call: "c9" },
			},
		]);
	});

	// The council on #2634: an origin of the wrong shape turned the whole
	// done file away, so the session never arrived.
	it("hold a note whose origin can't be read, taking up the rest", async () => {
		const odd = { text: "from somewhere", tags: [], origin: { tool: 7 } };
		expect(isCarriedNote(odd), "the done file still reads").toBe(true);
		const { judging, holds } = keepingHolds();

		const added = await takeNotes(
			arriving,
			QUEST,
			[{ text: "kept", tags: [] }, odd],
			judging,
		);

		expect(added).toBe(1);
		expect(holds).toEqual([
			{ quest: QUEST, way: "arriving", reason: "unreadable-origin" },
		]);
	});
});
