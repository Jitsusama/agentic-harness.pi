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

import { afterEach, describe, expect, it, vi } from "vitest";
import type { HandOver } from "../../../extensions/mesh-workflow/in-place.ts";
import { createOrderedCarrying } from "../../../extensions/mesh-workflow/ordered-carry.ts";
import { session } from "./support/pausing.ts";

/** A close that fails, as one whose engine is gone does, leaving the session open. */
const unclosed = (failed: (error: unknown) => void) =>
	failed(new Error("the engine is gone"));

const aborts = (did: readonly string[]) =>
	did.filter((done) => done === "abort").length;

/** A close that neither lands nor fails, as one whose host hangs. */
const hangs = () => undefined;

/** How long a test's close may take before it counts as failed. */
const CLOSE_MS = 1_000;

/** Only the close's deadline runs on a clock the test moves. */
const deadlineInHand = () =>
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

/** A window's hand-over to the join, recording what was told and taken back. */
function handOver(did: string[]): () => HandOver {
	return () => ({
		tell: () => {
			did.push("told the join");
			return undefined;
		},
		untell: () => did.push("took the join back"),
		quiet: () => undefined,
	});
}

const tookBack = (did: readonly string[]) =>
	did.filter((done) => done === "took the join back").length;

afterEach(() => vi.useRealTimers());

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

	// A Carry asked while the one before it is found never to have left
	// is at its own carrying: the word is of the carry before, and this
	// one's session is leaving.
	it("keeps the latch of a Carry that is at its carrying as the word comes", async () => {
		const one = session(
			true,
			async () => {
				one.pausing.neverLeft();
			},
			{ afterwards: unclosed },
		);
		await one.pausing.carry("penelope");

		one.pausing.started();

		expect(aborts(one.did), "a run stopped once it carried").toBe(1);
	});

	// Its close was asked and neither landed nor failed. A line that its
	// runs are stopped, said at the deadline once it takes them again,
	// would be the newest one its journal's reader believes.
	it("says nothing more of a close still asked once its carry says it never left", async () => {
		deadlineInHand();
		const closing = { afterwards: hangs, closeMs: CLOSE_MS };
		const left = session(true, async () => {}, closing);
		await left.pausing.carry("penelope");
		const one = session(true, async () => {}, closing);
		await one.pausing.carry("penelope");
		const said = [one.told.length, one.journal.length];

		one.pausing.neverLeft();
		vi.advanceTimersByTime(CLOSE_MS * 3);

		expect([one.told.length, one.journal.length]).toEqual(said);
		expect(left.journal.join(" "), "one that did leave").toContain(
			"it couldn't close here: it hadn't closed after 1 s",
		);
	});

	// Told the join, its holder would open the session where it never
	// went once the window ends.
	it("takes back the join its window was handed to, once", async () => {
		deadlineInHand();
		const did: string[] = [];
		const one = session(true, async () => {}, {
			afterwards: hangs,
			closeMs: CLOSE_MS,
			carriedHandOver: handOver(did),
		});
		await one.pausing.carry("penelope");
		const failed: string[] = [];
		const other = session(true, async () => {}, {
			afterwards: unclosed,
			carriedHandOver: handOver(failed),
		});
		await other.pausing.carry("penelope");

		one.pausing.neverLeft();
		other.pausing.neverLeft();
		const atOnce = tookBack(did);
		vi.advanceTimersByTime(CLOSE_MS * 3);

		expect(atOnce, "a close still asked, as the word came").toBe(1);
		expect(tookBack(did), "and not again at its deadline").toBe(1);
		expect(tookBack(failed), "one that failed took it back as it did").toBe(1);
	});
});

/**
 * A session an ordered carry carries, recording what the order did to
 * it; its close fails at once unless `close` says otherwise, and its
 * carry is done at once unless `carry` is given.
 */
function ordered({
	close = unclosed,
	carry = async () => undefined,
}: {
	close?: (failed: (error: unknown) => void) => void;
	carry?: () => Promise<void>;
} = {}) {
	const did: string[] = [];
	const told: string[] = [];
	let now = 0;
	const ordering = createOrderedCarrying({
		session: () => "01a1e0b5-43d1-7577-8e53-a727363da9a8",
		idle: () => true,
		abort: () => did.push("abort"),
		holds: async () => undefined,
		hold: () => ({ release: () => undefined, carried: () => undefined }),
		carry: async ({ to }) => {
			did.push(`carry to ${to}`);
			await carry();
		},
		refuse: async () => undefined,
		tell: (text) => {
			told.push(text);
		},
		close: (_by, failed) => close(failed),
		closeMs: CLOSE_MS,
		carriedHandOver: handOver(did),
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

	// Its node's next order carries it again, and a run that starts as
	// that one gathers is stopped for it: not for the carry that failed,
	// which took the session nowhere.
	it("has a run its next order stops said as no carry's that went", async () => {
		let gathered = () => {};
		const gathering = new Promise<void>((done) => {
			gathered = done;
		});
		let carries = 0;
		const one = ordered({
			carry: async () => {
				carries += 1;
				if (carries > 1) await gathering;
			},
		});
		await one.ordering.order(ORDER);
		one.ordering.neverLeft();
		const again = one.ordering.order(ORDER);
		await vi.waitFor(() => expect(carries).toBe(2));
		const told = one.told.length;

		one.ordering.started();
		gathered();
		await again;

		expect(aborts(one.did), "the run is stopped").toBe(1);
		expect(one.told.slice(told).join(" ")).not.toContain(
			"was carried to penelope and runs there",
		);
	});

	it("says nothing more of a close still asked, and takes back the join its window was handed to, once its carry says it never left", async () => {
		deadlineInHand();
		const left = ordered({ close: hangs });
		await left.ordering.order(ORDER);
		const one = ordered({ close: hangs });
		await one.ordering.order(ORDER);
		const said = one.told.length;

		one.ordering.neverLeft();
		const atOnce = tookBack(one.did);
		vi.advanceTimersByTime(CLOSE_MS * 3);

		expect(one.told).toHaveLength(said);
		expect(atOnce, "the join its window was handed to").toBe(1);
		expect(tookBack(one.did), "and not again at its deadline").toBe(1);
		expect(left.told.join(" "), "one that did leave").toContain(
			"it couldn't close here: it hadn't closed after 1 s",
		);
	});
});
