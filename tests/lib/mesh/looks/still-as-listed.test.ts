/**
 * The re-read a look's every rewrite makes before it writes: a look
 * changed since it was listed is left as it is now, which narrows the
 * race of two late picks from two sessions of a quest (council 000014
 * of harness #2645, A; 000023, F2: nothing pinned it).
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	type Look,
	looksIn,
	pointAt,
	stillAsListed,
} from "../../../../lib/mesh/looks/looks.ts";

describe("a look still as listed", () => {
	let looks: string;
	afterEach(() => rmSync(looks, { recursive: true, force: true }));

	/** A look as listed, on a fresh list. */
	function listed(): Look {
		looks = mkdtempSync(join(tmpdir(), "looks-"));
		pointAt(
			looks,
			{
				kind: "page",
				target: "https://example.com/draft",
				title: "The reply to Sam",
				why: "A reply is drafted for the thread you asked about.",
				ask: "Say whether you posted it.",
				choices: ["Posted", "Not yet"],
			},
			{ session: "s1" },
		);
		const [look] = looksIn(looks);
		if (!look) throw new Error("the look was not listed");
		return look;
	}

	it("is the look as its file holds it, unchanged", () => {
		const look = listed();

		expect(stillAsListed({ ...look }, look), "a look read anew").toBe(true);
	});

	it("is not a look answered since, however else it stands", () => {
		const look = listed();
		const answered: Look = {
			...look,
			answer: "Posted",
			answeredAt: "2026-12-02T19:00:00.000Z",
		};

		expect(stillAsListed(answered, look), "answered by a racing pick").toBe(
			false,
		);
	});

	it("is not a look opened or resolved since", () => {
		const look = listed();
		const changes: Partial<Look>[] = [
			{ openedAt: "2026-12-02T19:00:00.000Z" },
			{ resolvedAt: "2026-12-02T19:00:00.000Z" },
			{ state: "resolved" },
		];

		expect(
			changes.map((change) => stillAsListed({ ...look, ...change }, look)),
		).toEqual([false, false, false]);
	});
});
