/**
 * An ordered carry of a seat that could start again first: where its
 * node laid another harness than it runs, it is asked to start again
 * on that one before it carries, so that it leaves by the laid one's
 * leaving side; where it stays, the carry goes as it would have.
 */

import { describe, expect, it } from "vitest";
import {
	createOrderedCarrying,
	type OrderedCarry,
} from "../../../extensions/mesh-workflow/ordered-carry.ts";
import type { StartAgainAnswer } from "../../../lib/internal/reload/start-again.ts";

const ORDER: OrderedCarry = {
	to: "penelope",
	why: "its camera work needs the Mac",
	by: "WCJQSG",
};

const LEAVING: StartAgainAnswer = { leaving: true };

/** A seat as an ordered carry sees it, with what it asked and did. */
function seat(
	over: {
		/** How the seat answers each ask to start again; none where it has no way to ask. */
		again?: (nth: number) => StartAgainAnswer | undefined;
		/** What holds it at each look, counted from one. */
		holding?: (look: number) => string | undefined;
	} = {},
) {
	const did: string[] = [];
	const told: string[] = [];
	const kept: string[] = [];
	const refused: string[] = [];
	let holds = 0;
	let looks = 0;
	let asks = 0;
	const ordering = createOrderedCarrying({
		session: () => "s-ordered",
		idle: () => true,
		abort: () => did.push("abort"),
		holds: async () => {
			looks += 1;
			return over.holding?.(looks);
		},
		hold: () => {
			holds += 1;
			let held = true;
			return {
				release: () => {
					if (held) holds -= 1;
					held = false;
				},
				carried: () => undefined,
			};
		},
		carry: async ({ to }) => {
			did.push(`carry to ${to}, holding ${holds}`);
		},
		refuse: async (why) => {
			refused.push(why);
		},
		tell: (text) => told.push(text),
		journal: (text) => kept.push(text),
		close: (by) => did.push(`close: ${by}`),
		carryOn: (text) => did.push(`carry on: ${text}`),
		...(over.again === undefined
			? {}
			: {
					again: async (back: () => void) => {
						asks += 1;
						did.push(`again, holding ${holds}`);
						const answer = over.again?.(asks);
						if (answer?.leaving === true) back();
						return answer;
					},
				}),
		waitMs: 10_000,
		lookMs: 1_000,
		now: () => 0,
		sleep: async () => undefined,
	});
	return { ordering, did, told, kept, refused, holds: () => holds };
}

describe("an ordered carry of a seat that can start again first", () => {
	it("asks it to once nothing holds it, its doors let go while it is asked", async () => {
		const one = seat({ again: () => LEAVING });

		await one.ordering.order(ORDER, () => undefined);

		expect(one.did, "a start again waits on a carry's hold").toEqual([
			"again, holding 0",
		]);
	});

	it("carries nothing and refuses nothing where the seat is leaving", async () => {
		const one = seat({ again: () => LEAVING });

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused, "its node goes on waiting for the start").toEqual([]);
		expect(one.holds(), "and it holds no door as it goes").toBe(0);
		expect(one.told).toEqual([
			"An ordered carry to penelope by WCJQSG found this seat on another harness than its node laid: it starts again on that one first, and carries from there.",
		]);
		expect(one.kept, "kept for a conversation nobody watches").toEqual(
			one.told,
		);
	});

	it("gives the seat what puts its order back, to run as it quits", async () => {
		const one = seat({ again: () => LEAVING });
		let put = 0;

		await one.ordering.order(ORDER, () => {
			put += 1;
		});

		expect(put, "the start that follows takes the order up").toBe(1);
	});

	it("carries as it would where the seat stays, its doors held again", async () => {
		const one = seat({
			again: () => ({ leaving: false, why: "text is typed and unsent" }),
		});
		let put = 0;

		await one.ordering.order(ORDER, () => {
			put += 1;
		});

		expect(one.did).toEqual([
			"again, holding 0",
			"carry to penelope, holding 1",
			"close: an ordered carry to penelope by WCJQSG, for its camera work needs the Mac",
		]);
		expect(put, "its order is put nowhere").toBe(0);
		expect(one.kept[0], "why it didn't start again is kept").toBe(
			"It couldn't start again first on the harness its node laid (text is typed and unsent), so it carries on the one it runs.",
		);
	});

	it("says nothing of a seat that runs the harness laid", async () => {
		const one = seat({ again: () => ({ leaving: false }) });

		await one.ordering.order(ORDER, () => undefined);

		expect(one.did).toHaveLength(3);
		expect(one.told.join("\n")).not.toContain("start again");
	});

	it("carries as it would where nothing follows its node's harness", async () => {
		const one = seat({ again: () => undefined });

		await one.ordering.order(ORDER, () => undefined);

		expect(one.did.slice(1)).toEqual([
			"carry to penelope, holding 1",
			"close: an ordered carry to penelope by WCJQSG, for its camera work needs the Mac",
		]);
		expect(one.told.join("\n")).not.toContain("start again");
	});

	it("refuses where something came to hold it while it was asked", async () => {
		const one = seat({
			again: () => ({ leaving: false }),
			holding: (look) => (look === 3 ? "it holds a lease" : undefined),
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused).toEqual(["it holds a lease"]);
		expect(one.did).toEqual(["again, holding 0"]);
	});

	it("isn't asked where its order came with no way back", async () => {
		const one = seat({ again: () => LEAVING });

		await one.ordering.order(ORDER);

		expect(one.did, "a start would find no order to take up").toEqual([
			"carry to penelope, holding 1",
			"close: an ordered carry to penelope by WCJQSG, for its camera work needs the Mac",
		]);
	});

	it("isn't asked where something holds it from the carry", async () => {
		const one = seat({
			again: () => LEAVING,
			holding: () => "it holds a lease",
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.did).toEqual([]);
		expect(one.refused).toEqual(["it holds a lease"]);
	});

	it("takes the order again where the seat stayed after all", async () => {
		const one = seat({
			again: (nth) => (nth === 1 ? LEAVING : { leaving: false }),
		});
		await one.ordering.order(ORDER, () => undefined);

		await one.ordering.order(ORDER, () => undefined);

		expect(one.did).toEqual([
			"again, holding 0",
			"again, holding 0",
			"carry to penelope, holding 1",
			"close: an ordered carry to penelope by WCJQSG, for its camera work needs the Mac",
		]);
	});

	it("carries as it would where the ask itself throws", async () => {
		const one = seat({
			again: () => {
				throw new Error("This extension ctx is stale.");
			},
		});

		await one.ordering.order(ORDER, () => undefined);

		expect(one.refused).toEqual([]);
		expect(one.did.slice(1)).toEqual([
			"carry to penelope, holding 1",
			"close: an ordered carry to penelope by WCJQSG, for its camera work needs the Mac",
		]);
	});
});
