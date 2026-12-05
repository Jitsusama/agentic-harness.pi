/**
 * The address a peer holds, which is what it signs with or, where it
 * signs as itself for a far node's word, the one after its own, and
 * the rules for one holder of an address that read it.
 */
import { describe, expect, it } from "vitest";
import {
	answeringTo,
	heldBy,
	signaturesOfOthers,
	yieldsTo,
} from "../../../lib/mesh/address.ts";

describe("the address a peer holds", () => {
	it("is the one it signs with", () => {
		expect(
			heldBy({ session: "02-holder", addresses: ["7M6JKG", "02HOLDER"] }),
		).toBe("7M6JKG");
		expect(heldBy({ session: "02-holder", addresses: ["02HOLDER"] })).toBe(
			"02HOLDER",
		);
		expect(heldBy({ session: "02-holder", addresses: [] })).toBeUndefined();
	});

	it("is the one after its own, where it signs as itself and still answers to more", () => {
		expect(
			heldBy({
				session: "02-holder",
				addresses: ["02HOLDER", "7M6JKG", "AF7P9P"],
			}),
		).toBe("7M6JKG");
	});
});

describe("a quest's address, when two sessions have it loaded", () => {
	const holder = { session: "02-holder", addresses: ["7M6JKG", "02HOLDER"] };
	// One a node it can't see refused the address of: it signs as itself.
	const unsigned = { session: "02-holder", addresses: ["02HOLDER", "7M6JKG"] };

	// Read by its first address alone, such a holder held nothing: a
	// second session of the quest took the address, the first then gave
	// it up to that one, and once the far node refused the second too,
	// both answered to it.
	it("is left to one that signs as itself and still holds it", () => {
		expect(yieldsTo("01-me", "7M6JKG", false, [unsigned])).toBe(unsigned);
		expect(
			yieldsTo("03-me", "7M6JKG", true, [unsigned]),
			"by id, as between two that sign with it",
		).toBe(unsigned);
		expect(
			yieldsTo("01-me", "7M6JKG", true, [unsigned]),
			"the lower id keeps it",
		).toBeUndefined();
	});

	it("is claimed from every other peer by one that signs as itself", () => {
		expect([...signaturesOfOthers("01-me", [unsigned, holder])].sort()).toEqual(
			["02HOLDER", "7M6JKG"],
		);
		expect(
			answeringTo(
				{ session: "01-me", addresses: ["P9R1KI", "7M6JKG", "01ME"] },
				[unsigned],
			),
			"an older address of another's, held so, is not answered to",
		).toEqual(["P9R1KI", "01ME"]);
	});
});
