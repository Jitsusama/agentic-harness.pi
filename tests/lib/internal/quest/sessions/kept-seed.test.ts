/** The seed a sprouted session keeps in its own log, and reads back. */

import { describe, expect, it } from "vitest";
import {
	begunIn,
	KEPT_SEED,
	keepSeed,
	keptSeedIn,
	SEED_MOST,
	wasSprouted,
} from "../../../../../lib/internal/quest/sessions/kept-seed.ts";

const SEED = JSON.stringify({ v: 1, words: "tea", id: "S1" });

/** A log entry keeping `seed` as `session` wrote it. */
function kept(seed: unknown, session: unknown = "a-session") {
	return { type: "custom", customType: KEPT_SEED, data: { session, seed } };
}

describe("a session that was sprouted", () => {
	it.each([
		["a start handed it a seed", SEED, []],
		["its log keeps one as its own", undefined, [kept(SEED)]],
	])("is one where %s", (_, handed, entries) => {
		expect(
			wasSprouted(handed, entries, "a-session"),
			"a seed, handed or kept",
		).toBe(true);
	});

	it.each([
		["nothing was handed or kept", undefined, []],
		["what it was handed is no seed", "not a seed", []],
		["its log keeps another session's", undefined, [kept(SEED, "its-parent")]],
		["what its log keeps is no seed", undefined, [kept("not a seed")]],
	])("is none where %s", (_, handed, entries) => {
		expect(
			wasSprouted(handed, entries, "a-session"),
			"no seed of its own",
		).toBe(false);
	});
});

describe("the seed a session's log keeps", () => {
	it("is the newest one the session wrote", () => {
		const older = JSON.stringify({ v: 1, words: "coffee", id: "S0" });

		expect(
			keptSeedIn([kept(older), { type: "message" }, kept(SEED)], "a-session"),
		).toBe(SEED);
	});

	it("is none where the log keeps none", () => {
		expect(keptSeedIn([], "a-session")).toBeUndefined();
		expect(
			keptSeedIn(
				[
					{ type: "message" },
					{ type: "custom", customType: "another", data: { seed: SEED } },
				],
				"a-session",
			),
		).toBeUndefined();
	});

	it("is none where another session wrote it, as a fork carries one", () => {
		expect(keptSeedIn([kept(SEED, "its-parent")], "a-session")).toBeUndefined();
	});

	it("is none where another session wrote the newest, though its own is older", () => {
		expect(
			keptSeedIn([kept(SEED), kept(SEED, "its-parent")], "a-session"),
		).toBeUndefined();
	});

	it.each([
		["no words", 7],
		["nothing", ""],
		["more than a seed holds", "s".repeat(SEED_MOST + 1)],
	])(
		"is none where the newest holds %s, whatever an older one held",
		(_, seed) => {
			expect(keptSeedIn([kept(SEED), kept(seed)], "a-session")).toBeUndefined();
		},
	);

	it("is none where the newest entry is out of shape", () => {
		expect(
			keptSeedIn(
				[kept(SEED), { type: "custom", customType: KEPT_SEED, data: SEED }],
				"a-session",
			),
		).toBeUndefined();
	});

	it("is read at the most a seed holds", () => {
		const most = "s".repeat(SEED_MOST);

		expect(keptSeedIn([kept(most)], "a-session")).toBe(most);
	});
});

describe("keeping a seed in a session's log", () => {
	/** What keeping `seed` writes to a log holding `entries`. */
	function written(seed: string, entries: readonly unknown[] = []) {
		const wrote: unknown[][] = [];
		keepSeed(
			{
				session: "a-session",
				entries,
				write: (customType, data) => wrote.push([customType, data]),
			},
			seed,
		);
		return wrote;
	}
	const keeps = [KEPT_SEED, { session: "a-session", seed: SEED }];

	it("writes it, as the session's own", () => {
		expect(written(SEED)).toEqual([keeps]);
	});

	it("writes nothing where the log's newest is the same", () => {
		expect(written(SEED, [kept(SEED)])).toEqual([]);
	});

	it("says whether it stands in the log, and throws nothing where the write does", () => {
		const log = { session: "a-session", entries: [] };
		const refused = keepSeed(
			{
				...log,
				write: () => {
					throw new Error("the log can't be written");
				},
			},
			SEED,
		);

		expect(refused, "a write that threw kept nothing").toBe(false);
		expect(
			keepSeed({ ...log, write: () => undefined }, SEED),
			"a write that went through kept it",
		).toBe(true);
		expect(
			keepSeed({ ...log, entries: [kept(SEED)], write: () => undefined }, SEED),
			"one already kept stands",
		).toBe(true);
	});

	it.each([
		["another seed", kept("an older seed")],
		["another session's", kept(SEED, "its-parent")],
	])("writes it over %s", (_, newest) => {
		expect(written(SEED, [newest])).toEqual([keeps]);
	});

	it.each([
		["nothing", ""],
		["more than is read back", "s".repeat(SEED_MOST + 1)],
	])("writes nothing for a seed that holds %s", (_, seed) => {
		expect(written(seed)).toEqual([]);
	});
});

describe("a conversation that has begun", () => {
	it("holds a message", () => {
		expect(
			begunIn([kept(SEED), { type: "message" }]),
			"a message begins it",
		).toBe(true);
	});

	it.each([
		["nothing", []],
		[
			"only what a start writes before its first words",
			[kept(SEED), { type: "model_change" }, { type: "custom" }, "a word"],
		],
	])("is not one whose log holds %s", (_, entries) => {
		expect(begunIn(entries), "nothing there is a message").toBe(false);
	});
});
