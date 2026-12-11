/**
 * A spawn naming neither a machine nor a need asks for a cloud machine.
 *
 * A node weighs how new a machine's kit is only for work that needs a
 * cloud machine: asked with no needs it placed a start on whichever had
 * headroom, an old one among them (10 December).
 */

import { describe, expect, it } from "vitest";
import {
	machineByDefault,
	type PlaceOnNode,
} from "../../../../extensions/quest-workflow/verbs/spawn-held.ts";
import type { Need } from "../../../../lib/mesh/placement.ts";

const plain = { resumes: false };

describe("a spawn naming neither a machine nor a need", () => {
	// A realm with no cloud machine still starts its work: nothing the
	// caller asked for is refused for a need it never named.
	it("is where the node places plain work when no cloud machine takes it, said whole", async () => {
		const asked: (readonly Need[])[] = [];
		const nowhere =
			"nowhere: optimus isn't a cloud machine; and no provider offers a machine";
		const place: PlaceOnNode = async (needs) => {
			asked.push(needs);
			return needs.length > 0
				? { ok: false, reason: nowhere }
				: { ok: true, machine: "optimus" };
		};
		const told: string[] = [];
		expect(
			await machineByDefault(
				undefined,
				[],
				{
					...plain,
					noCloud: (why, machine) => told.push(`${machine}: ${why}`),
				},
				place,
			),
		).toBe("optimus");
		expect(asked, "for a cloud machine, then with no needs").toEqual([
			[{ kind: "cloud" }],
			[],
		]);
		expect(told, "the machine it fell to and the node's line, whole").toEqual([
			`optimus: ${nowhere}`,
		]);
	});

	it("asks with no needs for an idle session it would reopen, which stays where it is", async () => {
		const asked: (readonly Need[])[] = [];
		const place: PlaceOnNode = async (needs) => {
			asked.push(needs);
			return { ok: true, machine: "optimus" };
		};
		expect(
			await machineByDefault(
				undefined,
				[],
				{ resumes: false, reopens: true },
				place,
				"optimus",
			),
			"placed here, it reopens as before rather than held",
		).toBeUndefined();
		expect(asked).toEqual([[]]);
	});

	// Council 000025, A: a session in a sandbox gives another machine
	// only the quest it was started on, so a cloud machine it can't give
	// the quest to turned a spawn that started here into a refusal.
	it("is where the node places plain work when the spawn can't use the cloud machine chosen", async () => {
		const asked: (readonly Need[])[] = [];
		const place: PlaceOnNode = async (needs) => {
			asked.push(needs);
			return { ok: true, machine: needs.length > 0 ? "skiff" : "optimus" };
		};
		const told: string[] = [];
		expect(
			await machineByDefault(
				undefined,
				[],
				{
					...plain,
					cloudRefuses: (machine) =>
						machine === "skiff" ? "skiff can't be given this quest" : undefined,
					noCloud: (why, machine) => told.push(`${machine}: ${why}`),
				},
				place,
			),
		).toBe("optimus");
		expect(asked).toEqual([[{ kind: "cloud" }], []]);
		expect(told).toEqual(["optimus: skiff can't be given this quest"]);
	});

	it("takes the cloud machine chosen where the spawn can use it", async () => {
		const place: PlaceOnNode = async () => ({ ok: true, machine: "skiff" });
		expect(
			await machineByDefault(
				undefined,
				[],
				{ ...plain, cloudRefuses: () => undefined },
				place,
			),
		).toBe("skiff");
	});

	// Council 000025, G: a node that answers nothing was asked twice,
	// ten seconds of a spawn for an answer the first ask already gave.
	it("asks a node that isn't there once, and leaves the spawn to a window here", async () => {
		const asked: (readonly Need[])[] = [];
		const place: PlaceOnNode = async (needs) => {
			asked.push(needs);
			return {
				ok: false,
				reason: "no mycelium node answered at /run/mycelium/work.sock",
				unreached: true,
			};
		};
		const told: string[] = [];
		expect(
			await machineByDefault(
				undefined,
				[],
				{ ...plain, noCloud: (why) => told.push(why) },
				place,
			),
		).toBeUndefined();
		expect(asked, "once").toEqual([[{ kind: "cloud" }]]);
		expect(told, "and no machine is said to have refused").toEqual([]);
	});

	// Council 000025, D: the node's line may relay another machine's
	// words, so it is said as it shows and never as it was written.
	it("says the node's line as it shows, with what a terminal hides dropped", async () => {
		const place: PlaceOnNode = async (needs) =>
			needs.length > 0
				? { ok: false, reason: "nowhere: no provider\u001b[2J offers one" }
				: { ok: true, machine: "optimus" };
		const told: string[] = [];
		await machineByDefault(
			undefined,
			[],
			{ ...plain, noCloud: (why) => told.push(why) },
			place,
		);
		expect(told).toEqual(["nowhere: no provider offers one"]);
	});
});
