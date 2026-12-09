/**
 * A carry a session asked of itself is said as its own on the machine
 * it leaves. The node stamps such a carry with the session's own
 * address, where an orchestrator's carries the orchestrator's, and what
 * the leaving session says goes on its screen, into its close and into
 * the conversation it carries: read as an order, it told the session
 * that its own address ordered it.
 */

import { describe, expect, it } from "vitest";
import {
	createOrderedCarrying,
	type OrderedCarryHost,
} from "../../../extensions/mesh-workflow/ordered-carry.ts";

const SESSION = "01a1e0b5-43d1-7577-8e53-a727363da9a8";
/** The session's own address: the last eight of its id. */
const OWN = "363DA9A8";
/** Another session's own address, as an orchestrator on no quest signs. */
const ANOTHER = "A727363D";

const order = (by: string) => ({
	to: "penelope",
	why: "its build needs more cores",
	by,
});

/** A session recording what an ordered carry said and did to it. */
function session(over: Partial<OrderedCarryHost> & { busy?: boolean } = {}) {
	const said: string[] = [];
	const did: string[] = [];
	let now = 0;
	const at = { idle: !(over.busy ?? false) };
	const { busy: _busy, ...host } = over;
	const ordering = createOrderedCarrying({
		idle: () => at.idle,
		abort: () => {
			at.idle = true;
		},
		holds: async () => undefined,
		hold: () => ({ release: () => undefined, carried: () => undefined }),
		carry: async () => undefined,
		refuse: async () => undefined,
		tell: (text) => {
			said.push(text);
		},
		close: (by, _failed, closed) => {
			did.push(`close: ${by}`);
			closed();
		},
		carryOn: () => undefined,
		stopping: () => [],
		note: () => undefined,
		session: () => SESSION,
		waitMs: 10_000,
		lookMs: 1_000,
		now: () => now,
		sleep: async (ms) => {
			now += ms;
			await new Promise((done) => setImmediate(done));
		},
		...host,
	});
	return { ordering, said, did, at };
}

describe("a carry a session asked of itself, on the machine it leaves", () => {
	it.each([
		["as the node stamps it", OWN],
		["in small letters", OWN.toLowerCase()],
	])(
		"closes as its own asking, never as an order, its address %s",
		async (_how, by) => {
			const one = session();

			await one.ordering.order(order(by));

			expect(one.said).toEqual([
				"Carried to penelope, as it asked itself for its build needs more cores; closing.",
			]);
			expect(one.did).toEqual([
				"close: a carry to penelope it asked of itself, for its build needs more cores",
			]);
		},
	);

	it("says it asked while it lets the turn under way end", async () => {
		const one = session({ busy: true });

		const carrying = one.ordering.order(order(OWN));
		await new Promise((done) => setImmediate(done));
		one.at.idle = true;
		one.ordering.turnEnded();
		await carrying;

		expect(one.said[0]).toBe(
			"This session asked to be carried to penelope, for its build needs more cores: letting the turn under way end first.",
		);
	});

	it("refuses it as its own asking", async () => {
		const one = session({ holds: async () => "a work job is out" });

		await one.ordering.order(order(OWN));

		expect(one.said).toEqual([
			"This session refused a carry to penelope it asked of itself: a work job is out. It stays here, working.",
		]);
	});
});

// A session on a quest goes by its quest's address, which the node
// stamps its own carry with: it is known as its own by the inbox it
// lay in (lib/mesh/steer-who.ts), never by the session's id.
describe("a carry a session on a quest asked of itself, on the machine it leaves", () => {
	const own = { ...order("SEAT01"), itself: true } as const;

	it("closes as its own asking, never as its quest's address's order", async () => {
		const one = session();

		await one.ordering.order(own);

		expect(one.said).toEqual([
			"Carried to penelope, as it asked itself for its build needs more cores; closing.",
		]);
		expect(one.did).toEqual([
			"close: a carry to penelope it asked of itself, for its build needs more cores",
		]);
	});

	it("refuses it as its own asking, though it has no session yet", async () => {
		const one = session({
			holds: async () => "a work job is out",
			session: () => undefined,
		});

		await one.ordering.order(own);

		expect(one.said).toEqual([
			"This session refused a carry to penelope it asked of itself: a work job is out. It stays here, working.",
		]);
	});
});

describe("a carry another address ordered, on the machine it leaves", () => {
	it.each([
		["another session's own address", ANOTHER, () => SESSION],
		["this session's, where it has no session yet", OWN, () => undefined],
	])("closes as that address's order: %s", async (_whose, by, whose) => {
		const one = session({ session: whose });

		await one.ordering.order(order(by));

		expect(one.said).toEqual([
			`Carried to penelope, as ${by} ordered for its build needs more cores; closing.`,
		]);
		expect(one.did).toEqual([
			`close: an ordered carry to penelope by ${by}, for its build needs more cores`,
		]);
	});
});
