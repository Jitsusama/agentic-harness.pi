/** The seed a sprouted session keeps in its own log, and reads back. */

import { describe, expect, it } from "vitest";
import {
	begunIn,
	KEPT_SEED,
	keptSeedIn,
	SEED_MOST,
} from "../../../../../lib/internal/quest/sessions/kept-seed.ts";

const SEED = JSON.stringify({ v: 1, words: "tea", id: "S1" });

/** A log entry keeping `seed` as `session` wrote it. */
function kept(seed: unknown, session: unknown = "a-session") {
	return { type: "custom", customType: KEPT_SEED, data: { session, seed } };
}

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
