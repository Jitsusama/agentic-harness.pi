/** A host about to restart starts no spare, for a while and no longer. */
import { describe, expect, it } from "vitest";
import { SPARE_HELD_MS, spareHeldBy } from "../../../host/service/spare.ts";

const MOVED = "the install's two changes the host's own code";
// What moved is the whole reason: a host nothing restarts is held too.
const HELD = MOVED;
const LIMIT_MS = 90_000;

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

	it("is held five minutes where no limit is said", async () => {
		let now = 0;
		const held = spareHeldBy(
			async () => MOVED,
			undefined,
			() => now,
		);

		expect(SPARE_HELD_MS).toBe(5 * 60_000);
		expect(await held()).toBe(HELD);
		now = SPARE_HELD_MS - 1;
		expect(await held()).toBe(HELD);
		now = SPARE_HELD_MS;
		expect(await held()).toBeUndefined();
	});
});
