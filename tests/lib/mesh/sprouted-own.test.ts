/**
 * The lanes a session sprouted, ended by their starter once their own
 * work is over, against a node stood in for by its answers.
 */

import { describe, expect, it } from "vitest";
import {
	endSpentLanes,
	type LanesAsking,
	laneStands,
	lanesSaid,
	sproutedLanesIn,
} from "../../../lib/mesh/sprouted-own.ts";

const BELOW = { machine: "room-one", held: "aaaa1111", address: "LANE01" };
const BESIDE = { machine: "room-two", held: "bbbb2222", address: "LANE02" };
const NAMELESS = { machine: "room-two", held: "cccc3333" };

const sprouted = (lanes: readonly unknown[]) =>
	JSON.stringify({ Ok: { SproutedOwn: { lanes } } });

const ended = (lane: { machine: string; held: string }) =>
	JSON.stringify({ Ok: { Ended: { ...lane, ending: "gently" } } });

/** A node that answers the read with `lanes` and each end as `ends` says. */
function node(
	lanes: string | undefined,
	ends: (held: string) => string | undefined = (held) =>
		ended({ machine: "room-one", held }),
) {
	const asked: unknown[] = [];
	const asking: LanesAsking = {
		ask: async (request) => {
			asked.push(request);
			if (JSON.stringify(request) === JSON.stringify({ SproutedOwn: {} })) {
				return lanes;
			}
			const held = (request as { EndStarted: { held: string } }).EndStarted
				.held;
			return ends(held);
		},
		present: () => [
			{ addresses: ["LANE01"] },
			{ addresses: ["LANE02"], quest: "QEST-OPEN" },
			{ addresses: ["LANE03"], quest: "QEST-DONE" },
			{ addresses: ["LANE04"], quest: "QEST-FAR" },
		],
		questEnded: (quest) =>
			quest === "QEST-DONE" ? true : quest === "QEST-OPEN" ? false : undefined,
	};
	return { asked, asking };
}

describe("the lanes a node says a session sprouted", () => {
	it("are read with each one's machine and hold, and its address where one is kept", () => {
		expect(
			sproutedLanesIn(JSON.parse(sprouted([BELOW, BESIDE, NAMELESS]))),
		).toEqual([BELOW, BESIDE, NAMELESS]);
	});

	it("are none where the node says none", () => {
		expect(sproutedLanesIn(JSON.parse(sprouted([])))).toEqual([]);
	});

	it("are not told where the node refuses, or answers out of shape", () => {
		const unknown = { Err: "not a request: unknown variant `SproutedOwn`" };

		expect(sproutedLanesIn(unknown)).toBeUndefined();
		expect(sproutedLanesIn({ Ok: { SproutedOwn: {} } })).toBeUndefined();
		expect(
			sproutedLanesIn({ Ok: { SproutedOwn: { lanes: [{ held: "x" }] } } }),
		).toBeUndefined();
		expect(
			sproutedLanesIn({
				Ok: { SproutedOwn: { lanes: [{ machine: "m", held: "../x" }] } },
			}),
		).toBeUndefined();
	});
});

describe("how a sprouted lane's cell stands", () => {
	const { asking } = node(undefined);
	const stands = (lane: { machine: string; held: string; address?: string }) =>
		laneStands(lane, asking.present(), asking.questEnded);

	it("is spent where its cell has no quest loaded, or its quest is ended", () => {
		expect(stands(BELOW)).toEqual({ as: "spent" });
		expect(stands({ ...BELOW, address: "LANE03" })).toEqual({ as: "spent" });
	});

	it("is working where its quest is open, and says which", () => {
		expect(stands(BESIDE)).toEqual({ as: "working", quest: "QEST-OPEN" });
	});

	it("is untold where nothing here can say: no address, no cell present, a quest not read here", () => {
		expect(stands(NAMELESS).as).toBe("untold");
		expect(stands({ ...BELOW, address: "LANE09" }).as).toBe("untold");
		expect(stands({ ...BELOW, address: "LANE04" }).as).toBe("untold");
	});
});

describe("a quest's end, of the lanes its session sprouted", () => {
	it("ends as their starter each lane whose work is over, and no other", async () => {
		const { asked, asking } = node(sprouted([BELOW, BESIDE, NAMELESS]));

		const outcome = await endSpentLanes(asking);

		expect(asked).toEqual([
			{ SproutedOwn: {} },
			{ EndStarted: { held: "aaaa1111" } },
		]);
		expect(outcome.ended).toEqual([BELOW]);
		expect(outcome.working).toEqual([{ lane: BESIDE, quest: "QEST-OPEN" }]);
		expect(outcome.untold.map((one) => one.lane)).toEqual([NAMELESS]);
	});

	it("ends nothing on a guess where the node can't say the lanes, and says why", async () => {
		const refused = node(JSON.stringify({ Err: "unknown variant" }));
		const silent = node(undefined);

		const outcomes = [
			await endSpentLanes(refused.asking),
			await endSpentLanes(silent.asking),
		];

		expect(refused.asked).toEqual([{ SproutedOwn: {} }]);
		expect(silent.asked).toEqual([{ SproutedOwn: {} }]);
		for (const outcome of outcomes) {
			expect(outcome.ended).toEqual([]);
			expect(outcome.cantTell).toBeTypeOf("string");
		}
	});

	it("keeps the node's own words where it refuses an end, and goes on to the next", async () => {
		const third = { ...BELOW, held: "dddd4444" };
		const { asked, asking } = node(sprouted([BELOW, third]), (held) =>
			held === "aaaa1111"
				? JSON.stringify({ Err: "the person started that hold" })
				: ended({ machine: "room-one", held }),
		);

		const outcome = await endSpentLanes(asking);

		expect(asked).toHaveLength(3);
		expect(outcome.refused).toEqual([
			{ lane: BELOW, why: "the person started that hold" },
		]);
		expect(outcome.ended).toEqual([third]);
	});

	it("counts an end the node never answered as not ended", async () => {
		const { asking } = node(sprouted([BELOW]), () => undefined);

		const outcome = await endSpentLanes(asking);

		expect(outcome.ended).toEqual([]);
		expect(outcome.refused).toHaveLength(1);
	});
});

describe("what a quest's end says of its session's lanes", () => {
	const none = { ended: [], refused: [], working: [], untold: [] };

	it("is nothing where it sprouted none", () => {
		expect(lanesSaid(none)).toBeUndefined();
	});

	it("names each lane ended, each left working with its quest and how it ends, and each it could not tell of", () => {
		const said = lanesSaid({
			ended: [BELOW],
			refused: [{ lane: NAMELESS, why: "the person started that hold" }],
			working: [{ lane: BESIDE, quest: "QEST-OPEN" }],
			untold: [
				{ lane: { ...BELOW, address: "LANE09" }, why: "no cell is present" },
			],
		});

		expect(said).toContain("LANE01");
		expect(said).toContain("LANE02");
		expect(said).toContain("QEST-OPEN");
		expect(said).toContain("quest retire");
		expect(said).toContain("cccc3333");
		expect(said).toContain("the person started that hold");
		expect(said).toContain("LANE09");
	});

	it("says once that nothing was ended where the node could not say the lanes", () => {
		const said = lanesSaid({ ...none, cantTell: "its node said nothing" });

		expect(said).toContain("its node said nothing");
		expect(said).toMatch(/none was ended|ended none/);
	});
});
