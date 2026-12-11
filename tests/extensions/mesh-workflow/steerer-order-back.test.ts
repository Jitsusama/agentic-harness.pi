/**
 * An ordered carry taken from a session's inbox comes with a way to
 * put it back there, which a seat about to start again runs so that
 * its start takes the order up (ordered-carry.ts).
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { MeshState } from "../../../extensions/mesh-workflow/peer/mesh.ts";
import { createSteerer } from "../../../extensions/mesh-workflow/peer/steerer.ts";
import { inboxOf, takeSteers } from "../../../lib/mesh/steer.ts";
import type { OrderedCarry } from "../../../lib/mesh/steer-who.ts";

/** The session's own address and its quest's, both made up. */
const OWN = "A1B2C3";
const QUEST = "D4E5F6";
const SESSION = "s-order-back";

const ORDERED = {
	act: "ordered-carry",
	to: "penelope",
	why: "its build needs more cores",
	by: "Z9Y8X7",
	from: "Z9Y8X7",
	takes: "unsaid",
};

let roots: string[] = [];
afterEach(() => {
	for (const root of roots) rmSync(root, { recursive: true, force: true });
	roots = [];
});

/**
 * A session with two addresses that is steered with `body` in the
 * inbox of `address`, and each order that reached it with its way back.
 */
async function ordered(address: string, body: Record<string, string>) {
	const orders: {
		ordered: OrderedCarry;
		back: ((endedRun: boolean) => void) | undefined;
	}[] = [];
	const lives = new Map<string, ((event: unknown) => void)[]>();
	const state = {
		peer: { addresses: [OWN, QUEST], session: SESSION },
		paths: {},
		pausing: {
			act: () => undefined,
			talked: () => undefined,
			ahead: () => undefined,
			paused: false,
			carry: () => undefined,
		},
		ordering: {
			order: (ordered: OrderedCarry, back?: (endedRun: boolean) => void) => {
				orders.push({ ordered, back });
			},
		},
		moving: { cancel: () => undefined },
		talks: { opened: () => undefined, turned: () => undefined },
		ctx: {
			isIdle: () => true,
			hasUI: true,
			ui: { notify: () => undefined },
		},
		pi: {
			sendUserMessage: () => undefined,
			on: (name: string, handler: (event: unknown) => void) =>
				lives.set(name, [...(lives.get(name) ?? []), handler]),
			events: { emit: () => undefined, on: () => () => undefined },
		},
		steering: undefined,
		steerRoot: undefined,
	};
	// The steerer is wired against the whole peer state; these are the
	// parts an ordered carry reaches.
	const m = state as unknown as MeshState;
	const root = mkdtempSync(join(tmpdir(), "steerer-back-"));
	roots.push(root);
	mkdirSync(inboxOf(root, address), { recursive: true });
	writeFileSync(
		join(inboxOf(root, address), "1-0a1b.json"),
		JSON.stringify(body),
	);
	createSteerer(m).steer(root);
	for (const handler of lives.get("session_start") ?? []) handler({});
	await m.steering?.look();
	m.steering?.stop();
	return { root, orders };
}

describe("an ordered carry taken from a session's inbox", () => {
	it("comes with a way to put it back in the inbox it lay in", async () => {
		const { root, orders } = await ordered(QUEST, ORDERED);
		expect(orders, "the order reached the session").toHaveLength(1);
		expect(
			takeSteers(inboxOf(root, QUEST), "reader").steers,
			"and its inbox is empty",
		).toEqual([]);

		orders[0]?.back?.(false);

		const again = takeSteers(inboxOf(root, QUEST), "reader").steers;
		expect(
			again.map((steer) => steer.ordered),
			"as the order it was, put when it was put back",
		).toEqual([
			{
				to: "penelope",
				why: "its build needs more cores",
				by: "Z9Y8X7",
				takes: "unsaid",
				put: expect.any(Date),
			},
		]);
		expect(
			takeSteers(inboxOf(root, OWN), "reader").steers,
			"and in no other inbox of the session's",
		).toEqual([]);
	});

	it("is put back as often as it is asked", async () => {
		const { root, orders } = await ordered(OWN, ORDERED);

		orders[0]?.back?.(false);
		orders[0]?.back?.(false);

		expect(takeSteers(inboxOf(root, OWN), "reader").steers).toHaveLength(2);
	});

	it("is put back saying the seat ended a run to go, where it did", async () => {
		const { root, orders } = await ordered(QUEST, ORDERED);

		orders[0]?.back?.(true);

		const [again] = takeSteers(inboxOf(root, QUEST), "reader").steers;
		expect(
			again?.ordered,
			"so a refusal of the order taken again takes that run up",
		).toMatchObject({ endedRun: true });
	});
});
