/**
 * The person's words from outside the window, sent to a session that
 * takes nothing here, as one being carried does (carrying.ts): handed
 * on as a user's message they would come to nothing unsaid, their talk
 * standing at delivered and their answer said as taken.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createOrderedCarrying } from "../../../extensions/mesh-workflow/ordered-carry.ts";
import type { MeshState } from "../../../extensions/mesh-workflow/peer/mesh.ts";
import { createSteerer } from "../../../extensions/mesh-workflow/peer/steerer.ts";
import { PERSON_TALKED } from "../../../lib/internal/priority/typed.ts";
import {
	letIn,
	turnAway,
	turnedAway,
} from "../../../lib/internal/session/turned-away.ts";
import { giveSteer, inboxOf } from "../../../lib/mesh/steer.ts";
import { talkEvents } from "../../../lib/mesh/talk.ts";

const ADDRESS = "A1B2C3";
const SESSION = "s-steered-away";
const LINE = "This session is being carried to penelope.";

let roots: string[] = [];
afterEach(() => {
	letIn(SESSION);
	for (const root of roots) rmSync(root, { recursive: true, force: true });
	roots = [];
});

/** What a carry steered in reaches: an ordered one, and a person's. */
interface Carries {
	readonly order: (ordered: { to: string; why: string; by: string }) => unknown;
	readonly carry: (to: string) => unknown;
}

/** An idle session's state with what the steerer reaches, and what reached it. */
function sessionTaking(carries?: Carries) {
	const sent: string[] = [];
	const emitted: string[] = [];
	const turned: [string | undefined, string][] = [];
	const told: string[] = [];
	const lives = new Map<string, ((event: unknown) => void)[]>();
	const state = {
		peer: { addresses: [ADDRESS], session: SESSION },
		paths: {},
		pausing: {
			act: () => undefined,
			talked: () => undefined,
			ahead: () => undefined,
			paused: false,
			carry: (to: string) => carries?.carry(to),
		},
		ordering: { order: carries?.order ?? (() => undefined) },
		moving: { cancel: () => undefined },
		talks: {
			opened: () => undefined,
			turned: (id: string | undefined, why: string) => turned.push([id, why]),
		},
		ctx: {
			isIdle: () => true,
			hasUI: true,
			ui: { notify: (text: string) => told.push(text) },
		},
		pi: {
			sendUserMessage: (text: string) => sent.push(text),
			on: (name: string, handler: (event: unknown) => void) =>
				lives.set(name, [...(lives.get(name) ?? []), handler]),
			events: {
				emit: (name: string) => emitted.push(name),
				on: () => () => undefined,
			},
		},
		steering: undefined,
		steerRoot: undefined,
	};
	// The steerer is wired against the whole peer state; these are the
	// parts a talk and an answer reach.
	const m = state as unknown as MeshState;
	const start = () => {
		for (const handler of lives.get("session_start") ?? []) handler({});
	};
	return { m, sent, emitted, turned, told, start };
}

/** Hands the session a talk from the person through its inbox. */
async function talkedTo(one: ReturnType<typeof sessionTaking>) {
	const root = mkdtempSync(join(tmpdir(), "steerer-away-"));
	roots.push(root);
	giveSteer(root, ADDRESS, { text: "look at X", from: "joel", id: "t1" });
	createSteerer(one.m).steer(root);
	one.start();
	await one.m.steering?.look();
	one.m.steering?.stop();
	return root;
}

describe("a talk sent to a session that takes nothing here", () => {
	it("is said to have failed, with what the session says of itself, and handed on as nothing", async () => {
		const one = sessionTaking();
		turnAway(SESSION, LINE, "open");

		await talkedTo(one);

		expect(one.turned).toEqual([["t1", LINE]]);
		expect(one.sent, "sent as a user's message").toEqual([]);
		expect(one.emitted, "counted as the person talking").not.toContain(
			PERSON_TALKED,
		);
	});

	// Its carry's mark asks at each look whether its node said the carry
	// failed, so a steer finds the session let in just as a prompt does,
	// whichever of the two comes first.
	it("is handed on once the mark its carry left has lifted, and the mark is gone", async () => {
		const one = sessionTaking();
		let looks = 0;
		turnAway(SESSION, LINE, {
			until: () => {
				looks += 1;
				return true;
			},
		});

		await talkedTo(one);

		expect(one.turned).toEqual([]);
		expect(one.sent).toHaveLength(1);
		// Asked here, the mark would lift whether the steer looked or not.
		expect(looks, "looks the steer made at its mark").toBe(1);
		expect(turnedAway(SESSION)).toBeUndefined();
	});

	it("is turned away while that mark stands", async () => {
		const one = sessionTaking();
		turnAway(SESSION, LINE, { until: () => false });

		await talkedTo(one);

		expect(one.turned).toEqual([["t1", LINE]]);
		expect(one.sent).toEqual([]);
	});

	it("is handed on as ever to a session nothing turned away", async () => {
		const one = sessionTaking();

		await talkedTo(one);

		expect(one.turned).toEqual([]);
		expect(one.sent).toHaveLength(1);
		expect(one.emitted).toContain(PERSON_TALKED);
	});
});

/** Hands the session a steer as it is written, through its inbox. */
async function steeredWith(
	one: ReturnType<typeof sessionTaking>,
	body: Record<string, string>,
) {
	const root = mkdtempSync(join(tmpdir(), "steerer-away-"));
	roots.push(root);
	mkdirSync(inboxOf(root, ADDRESS), { recursive: true });
	writeFileSync(
		join(inboxOf(root, ADDRESS), "1-0a1b.json"),
		JSON.stringify(body),
	);
	createSteerer(one.m).steer(root);
	one.start();
	await one.m.steering?.look();
	one.m.steering?.stop();
}

const ORDERED = {
	act: "ordered-carry",
	to: "penelope",
	why: "its build needs more cores",
	by: "Z9Y8X7",
	from: "Z9Y8X7",
};

/** An ordered carry whose close fails, leaving the session open, and what it did. */
function orderedHere() {
	const did: string[] = [];
	const told: string[] = [];
	let now = 0;
	const ordering = createOrderedCarrying({
		session: () => SESSION,
		idle: () => true,
		abort: () => did.push("abort"),
		holds: async () => undefined,
		hold: () => ({ release: () => undefined, carried: () => undefined }),
		carry: async ({ to }) => {
			did.push(`carry to ${to}`);
		},
		refuse: async () => undefined,
		tell: (text) => {
			told.push(text);
		},
		close: (_by, failed) => failed(new Error("the engine is gone")),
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

// A carry is judged by what the last one latched: an ordered one leaves
// every order after it, and a person's is left to the one under way.
// The mark lets both go only as it is looked at, and a session nobody
// prompts is looked at by nothing but the carry its node tries again.
describe("a carry steered in to a session whose last carry never left", () => {
	it("is taken as its node's next order, with nothing having looked at the session since", async () => {
		const first = orderedHere();
		let taken: unknown;
		const one = sessionTaking({
			order: (ordered) => {
				taken = first.ordering.order(ordered);
			},
			carry: () => undefined,
		});
		await first.ordering.order({ to: "penelope", why: "x", by: "Z9Y8X7" });
		let looks = 0;
		turnAway(SESSION, LINE, {
			until: () => {
				looks += 1;
				first.ordering.neverLeft();
				return true;
			},
		});

		await steeredWith(one, ORDERED);
		await taken;

		expect(
			first.did.filter((done) => done === "carry to penelope"),
			`carried again; it was told ${JSON.stringify(first.told)}`,
		).toHaveLength(2);
		// Asked here, the mark would lift whether the steer looked or not.
		expect(looks, "looks the steer made at its mark").toBe(1);
		expect(turnedAway(SESSION), "the mark is gone").toBeUndefined();
	});

	it("is left as ever while the mark of that carry stands", async () => {
		const first = orderedHere();
		let taken: unknown;
		const one = sessionTaking({
			order: (ordered) => {
				taken = first.ordering.order(ordered);
			},
			carry: () => undefined,
		});
		await first.ordering.order({ to: "penelope", why: "x", by: "Z9Y8X7" });
		turnAway(SESSION, LINE, { until: () => false });

		await steeredWith(one, ORDERED);
		await taken;

		expect(
			first.did.filter((done) => done === "carry to penelope"),
		).toHaveLength(1);
		expect(first.told.at(-1)).toContain("came once this session was carried");
	});

	it("has its mark looked at before a person's Carry is weighed", async () => {
		const order: string[] = [];
		const one = sessionTaking({
			order: () => undefined,
			carry: (to) => order.push(`carry to ${to}`),
		});
		turnAway(SESSION, LINE, {
			until: () => {
				order.push("looked");
				return true;
			},
		});

		await steeredWith(one, { act: "carry", to: "penelope", from: "joel" });

		expect(order).toEqual(["looked", "carry to penelope"]);
	});
});

// The session here goes by an address that isn't its id's, as one on a
// quest goes by its quest's: the node stamps its own carry with it.
describe("a carry steered in through the inbox of the address it names", () => {
	const taking = () => {
		const taken: unknown[] = [];
		const one = sessionTaking({
			order: (ordered) => taken.push(ordered),
			carry: () => undefined,
		});
		return { one, taken };
	};

	it("reaches the session as the carry it asked of itself", async () => {
		const { one, taken } = taking();

		await steeredWith(one, { ...ORDERED, by: ADDRESS, from: ADDRESS });

		expect(taken).toEqual([
			expect.objectContaining({ to: "penelope", by: ADDRESS, itself: true }),
		]);
	});

	it("reaches it as an order where it names another address", async () => {
		const { one, taken } = taking();

		await steeredWith(one, ORDERED);

		expect(taken).toEqual([
			expect.objectContaining({ to: "penelope", by: "Z9Y8X7" }),
		]);
		expect(taken[0]).not.toHaveProperty("itself");
	});
});

describe("an answer given from away to a session that takes nothing here", () => {
	it("is taken by nothing, said so under its talk, and the window says why", () => {
		const one = sessionTaking();
		const root = mkdtempSync(join(tmpdir(), "steerer-away-"));
		roots.push(root);
		turnAway(SESSION, LINE, "open");

		createSteerer(one.m).answerFromAway(
			{
				text: "",
				act: "answer",
				from: "joel",
				look: "L1",
				given: { value: "Posted" },
				file: "f",
				id: "a1",
			},
			inboxOf(root, ADDRESS),
		);

		expect(one.told).toEqual([LINE]);
		expect(one.sent).toEqual([]);
		expect(
			talkEvents(inboxOf(root, ADDRESS), "a1").map(({ stage }) => stage),
			"what the person's list reads of the answer",
		).toEqual(["failed"]);
	});
});
