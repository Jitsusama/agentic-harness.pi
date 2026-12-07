/** A host about to restart starts no spare, for a while and no longer. */
import { describe, expect, it } from "vitest";
import { spareHeldBy } from "../../../host/service/spare.ts";

const MOVED = "the install's two changes the host's own code";
const HELD = `it restarts once settled, as ${MOVED}`;
const LIMIT_MS = 300_000;

describe("a host whose install moved to other host code", () => {
	it("starts no spare from when it first reads so, and only until its limit", async () => {
		let moved: string | undefined;
		let now = 0;
		const held = spareHeldBy(
			async () => moved,
			LIMIT_MS,
			() => now,
		);

		expect(await held()).toBeUndefined();
		moved = MOVED;
		now = 1_000;
		expect(await held()).toBe(HELD);
		now = 1_000 + LIMIT_MS - 1;
		expect(await held()).toBe(HELD);
		// Still running past it: held for its person, so wakes want a spare.
		now = 1_000 + LIMIT_MS;
		expect(await held()).toBeUndefined();
	});

	it("counts its limit afresh once its install reads as its own again", async () => {
		let moved: string | undefined = MOVED;
		let now = 0;
		const held = spareHeldBy(
			async () => moved,
			LIMIT_MS,
			() => now,
		);

		expect(await held()).toBe(HELD);
		moved = undefined;
		now = LIMIT_MS + 5_000;
		expect(await held()).toBeUndefined();
		moved = MOVED;
		now = LIMIT_MS + 6_000;
		expect(await held()).toBe(HELD);
	});
});
