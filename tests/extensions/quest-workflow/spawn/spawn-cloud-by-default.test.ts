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
		await machineByDefault(
			undefined,
			[],
			{ resumes: false, reopens: true },
			place,
		);
		expect(asked).toEqual([[]]);
	});
});
