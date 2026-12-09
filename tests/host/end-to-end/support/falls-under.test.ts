/**
 * The rule reload-frees reads a reloaded host's heap by, replayed on
 * readings as a host gave them: the case itself runs only in test:host,
 * so what it waits on and when it stops is held here.
 */

import { describe, expect, it } from "vitest";
import { readUntilUnder } from "./falls-under.ts";

const MB = 1024 * 1024;

/** A reader answering `readings` in order, the last one from then on. */
function reading(readings: number[]) {
	let asked = 0;
	let rested = 0;
	return {
		read: async () => {
			const at = Math.min(asked, readings.length - 1);
			asked += 1;
			return (readings[at] ?? 0) * MB;
		},
		rest: async () => {
			rested += 1;
		},
		asked: () => asked,
		rested: () => rested,
	};
}

describe("a reading made again while it stands over its mark", () => {
	it("is made once where the first is under the mark", async () => {
		const heap = reading([148.3]);
		const read = await readUntilUnder(heap.read, 155.5 * MB, {
			most: 10,
			rest: heap.rest,
		});
		expect(read).toEqual([148.3 * MB]);
		expect(heap.rested()).toBe(0);
	});

	it("is made again until a copy still being let go has gone", async () => {
		// As the host read on 9 December, where the third stood one copy
		// over the first two, and what it read once the copy had gone.
		const heap = reading([158.8, 158.6, 149.5]);
		const read = await readUntilUnder(heap.read, 155.5 * MB, {
			most: 10,
			rest: heap.rest,
		});
		expect(read).toEqual([158.8 * MB, 158.6 * MB, 149.5 * MB]);
		expect(heap.rested()).toBe(2);
	});

	it("stops at the most readings where a copy is kept for good", async () => {
		const heap = reading([163.1]);
		const read = await readUntilUnder(heap.read, 155.5 * MB, {
			most: 4,
			rest: heap.rest,
		});
		expect(read).toEqual([163.1 * MB, 163.1 * MB, 163.1 * MB, 163.1 * MB]);
		expect(heap.asked()).toBe(4);
		expect(heap.rested(), "no rest after the last reading").toBe(3);
	});

	it("takes a reading standing at the mark as over it", async () => {
		const heap = reading([155.5, 155.4]);
		const read = await readUntilUnder(heap.read, 155.5 * MB, {
			most: 10,
			rest: heap.rest,
		});
		expect(read).toEqual([155.5 * MB, 155.4 * MB]);
	});

	it("is made once where no mark is set yet", async () => {
		const heap = reading([147.5]);
		const read = await readUntilUnder(heap.read, Number.POSITIVE_INFINITY, {
			most: 10,
			rest: heap.rest,
		});
		expect(read).toEqual([147.5 * MB]);
	});

	it("makes one reading where the most asked is none", async () => {
		const heap = reading([163.1]);
		const read = await readUntilUnder(heap.read, 155.5 * MB, {
			most: 0,
			rest: heap.rest,
		});
		expect(read).toEqual([163.1 * MB]);
	});
});
