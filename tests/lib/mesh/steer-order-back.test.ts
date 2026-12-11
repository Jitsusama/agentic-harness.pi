/**
 * An ordered carry put back in the inbox it was taken from, as a seat
 * about to start again leaves it for its start: it reads back as the
 * same order, whoever carries it.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	giveSteer,
	inboxOf,
	steerFrom,
	takeSteers,
} from "../../../lib/mesh/steer.ts";
import {
	type OrderedCarry,
	orderedAsWritten,
	takenFrom,
} from "../../../lib/mesh/steer-who.ts";

const ORDERED: OrderedCarry = {
	to: "penelope",
	why: "its camera work needs the Mac",
	by: "WCJQSG",
};

/** A session's own address, made up. */
const OWN = "Q7T2ZK";

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "steer-back-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** `ordered` written back and read again, on the machine `here`. */
const readBack = (ordered: OrderedCarry, here?: string) =>
	steerFrom(JSON.stringify(orderedAsWritten(ordered)), "f", here)?.ordered;

describe("an ordered carry put back where it was taken from", () => {
	it("reads back as the order an orchestrator gave", () => {
		expect(readBack(ORDERED)).toEqual(ORDERED);
	});

	it("reads back as its machine's node's own, on that machine", () => {
		const eased = { ...ORDERED, by: "node@skiff", why: "skiff has stalled" };

		expect(readBack(eased, "skiff")).toEqual(eased);
	});

	it.each([
		["as the room wrote it", '{"takes":1,"roomTrees":true}'],
		["of a room that declared nothing", "unsaid"],
		["that couldn't be read", "unread"],
		["that was empty", ""],
	])("keeps the word of the room it goes to, %s", (_what, takes) => {
		expect(readBack({ ...ORDERED, takes })).toEqual({ ...ORDERED, takes });
	});

	it("leaves out what is read again as it is taken", () => {
		const taken: OrderedCarry = {
			...ORDERED,
			itself: true,
			put: new Date(1_795_093_200_000),
		};

		expect(orderedAsWritten(taken)).toEqual({
			act: "ordered-carry",
			to: "penelope",
			why: "its camera work needs the Mac",
			by: "WCJQSG",
			from: "WCJQSG",
		});
	});

	it("reads back that the seat ended a run to go, where it said so", () => {
		const raw = JSON.stringify({
			...orderedAsWritten(ORDERED),
			endedRun: true,
		});

		expect(steerFrom(raw, "f")?.ordered).toMatchObject({ endedRun: true });
	});

	it.each([false, "true", 1, null])(
		"reads no run as ended from %j",
		(endedRun) => {
			const raw = JSON.stringify({ ...orderedAsWritten(ORDERED), endedRun });

			expect(steerFrom(raw, "f")?.ordered).toEqual(ORDERED);
		},
	);

	it("is taken from the inbox as an order put when it was put back", () => {
		const before = Date.now();
		giveSteer(root, OWN, orderedAsWritten(ORDERED));

		const { steers, bad } = takeSteers(inboxOf(root, OWN), "taker");

		expect(bad).toEqual([]);
		expect(steers.map((steer) => steer.ordered)).toEqual([
			{ ...ORDERED, put: expect.any(Date) },
		]);
		expect(
			steers[0]?.ordered?.put?.getTime(),
			"so a refusal stamped with it is this carry's, not an earlier one's",
		).toBeGreaterThanOrEqual(before);
	});

	it("is the session's own asking again where it lay in the inbox it names", () => {
		const own = { ...ORDERED, by: OWN };
		giveSteer(root, OWN, orderedAsWritten(own));
		const inbox = inboxOf(root, OWN);

		const [steer] = takeSteers(inbox, "taker").steers;

		expect(steer?.ordered && takenFrom(steer.ordered, inbox)).toMatchObject({
			by: OWN,
			itself: true,
		});
	});
});
