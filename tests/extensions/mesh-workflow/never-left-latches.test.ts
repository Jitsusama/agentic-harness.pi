/**
 * A session that carried is held as one that is closing by whichever
 * asked for the carry: a person's Carry (pausing.ts) and an ordered one
 * (ordered-carry.ts) each end every run that starts on it, and an
 * ordered one leaves every later order. Where its node then says that
 * carry failed before anything started elsewhere, the carry tells them
 * the session never left (carrying.ts), and each lets it work again: a
 * host frees a conversation's marks as it closes, so neither can read
 * that from the mark.
 */

import { describe, expect, it } from "vitest";
import { createOrderedCarrying } from "../../../extensions/mesh-workflow/ordered-carry.ts";
import { session } from "./support/pausing.ts";

/** A close that fails, as one whose engine is gone does, leaving the session open. */
const unclosed = (failed: (error: unknown) => void) =>
	failed(new Error("the engine is gone"));

const aborts = (did: readonly string[]) =>
	did.filter((done) => done === "abort").length;

describe("a session a person's Carry carried, whose close failed", () => {
	it("has each run that starts stopped, until its carry says it never left", async () => {
		const one = session(true, async () => {}, { afterwards: unclosed });
		await one.pausing.carry("penelope");
		one.pausing.started();
		const stopped = aborts(one.did);
		const told = one.told.length;

		one.pausing.neverLeft();
		one.pausing.started();

		expect(stopped, "a run stopped while it was held as closing").toBe(1);
		expect(aborts(one.did), "none stopped once it never left").toBe(1);
		expect(one.told, "and nothing says a run was stopped").toHaveLength(told);
	});

	// A run stopped for a pause is said as stopped for the carry while
	// the session is held as gone: it never went, so nothing says it did.
	it("has a run a later pause stops said as no carry's", async () => {
		const one = session(true, async () => {}, { afterwards: unclosed });
		await one.pausing.carry("penelope");

		one.pausing.neverLeft();
		one.pausing.act("pause");
		const told = one.told.length;
		one.pausing.started();

		expect(aborts(one.did), "the paused run is stopped").toBe(1);
		expect(one.told.slice(told).join(" ")).not.toContain("carried to penelope");
	});
});

/** A session an ordered carry carries, recording what the order did to it. */
function ordered() {
	const did: string[] = [];
	const told: string[] = [];
	let now = 0;
	const ordering = createOrderedCarrying({
		session: () => "01a1e0b5-43d1-7577-8e53-a727363da9a8",
		idle: () => true,
		abort: () => did.push("abort"),
		holds: async () => undefined,
		hold: () => ({ release: () => undefined, carried: () => undefined }),
		carry: async (to) => {
			did.push(`carry to ${to}`);
		},
		refuse: async () => undefined,
		tell: (text) => {
			told.push(text);
		},
		close: (_by, failed) => unclosed(failed),
		carryOn: () => undefined,
		stopping: () => [],
		note: () => undefined,
		waitMs: 10_000,
		lookMs: 1_000,
		now: () => now,
		sleep: async (ms) => {
			now += ms;
			await new Promise((done) => setImmediate(done));
		},
	});
	return { ordering, did, told };
}

const ORDER = {
	to: "penelope",
	why: "its build needs more cores",
	by: "A727363D",
};

describe("a session an ordered carry carried, whose close failed", () => {
	it("has each run that starts stopped, until its carry says it never left", async () => {
		const one = ordered();
		await one.ordering.order(ORDER);
		one.ordering.started();
		const stopped = aborts(one.did);

		one.ordering.neverLeft();
		one.ordering.started();
		one.ordering.turnEnded();

		expect(stopped, "a run stopped while it was held as closing").toBe(1);
		expect(aborts(one.did), "none stopped once it never left").toBe(1);
	});

	// Its node tries the carry again, and an order left as one that came
	// once the session was carried would leave it here for good.
	it("takes its node's next order once its carry says it never left", async () => {
		const one = ordered();
		await one.ordering.order(ORDER);
		await one.ordering.order(ORDER);
		const left = one.did.filter((done) => done.startsWith("carry")).length;

		one.ordering.neverLeft();
		await one.ordering.order(ORDER);

		expect(left, "left while it was held as closing").toBe(1);
		expect(one.did.filter((done) => done.startsWith("carry"))).toHaveLength(2);
		expect(one.told.at(-1)).not.toContain("came once this session was carried");
	});
});
