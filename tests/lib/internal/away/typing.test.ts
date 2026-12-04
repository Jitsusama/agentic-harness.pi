/**
 * The lines the person types, as what listens for them is told: each
 * listener at each line, whatever another makes of it, and in a state
 * an older copy of this package made, which a reload hands on.
 */

import { afterEach, describe, expect, it } from "vitest";
import { sessionSlot } from "../../../../lib/core/session/slot.ts";
import {
	onTyping,
	resetAway,
	sawTyping,
} from "../../../../lib/internal/away/state.ts";

afterEach(() => resetAway());

describe("a line the person types", () => {
	it("is told to each listener until it stops listening", () => {
		const told: string[] = [];
		const stop = onTyping(() => told.push("one"));
		const stopOther = onTyping(() => told.push("other"));

		sawTyping();
		stop();
		sawTyping();
		stopOther();

		expect(told).toEqual(["one", "other", "other"]);
	});

	it("is told to the rest where one listener throws, and throws nothing itself", () => {
		const told: string[] = [];
		const stop = onTyping(() => {
			throw new Error("a stale copy's listener");
		});
		const stopOther = onTyping(() => told.push("other"));

		expect(() => sawTyping()).not.toThrow();
		stop();
		stopOther();

		expect(told).toEqual(["other"]);
	});

	// The round on #2751: the state outlives a reload, and one made
	// before listeners were kept has none, so every ask threw.
	it("is heard in a state an older copy made, which kept no listeners", () => {
		const older = sessionSlot<{ typing?: unknown }>(
			"pi:away",
			undefined,
			() => ({}),
		);
		delete older.typing;
		const told: string[] = [];

		expect(() => sawTyping(), "a line with none kept").not.toThrow();
		const stop = onTyping(() => told.push("heard"));
		sawTyping();
		stop();

		expect(told).toEqual(["heard"]);
	});
});
