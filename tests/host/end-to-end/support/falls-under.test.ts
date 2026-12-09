/**
 * The rule reload-frees reads a reloaded host's heap by, replayed on
 * readings: the case itself runs only in test:host, so what it waits
 * on, when it stops and which reading it holds to which is held here.
 * The readings named as a host's are what one gave on 9 December with
 * the case's bound set under zero, so that it read every time; the
 * rest are made up, as are the marks.
 */

import { describe, expect, it } from "vitest";
import { grewBy, readAfterEach, readUntilUnder } from "./falls-under.ts";

const MB = 1024 * 1024;

/**
 * A reader answering `readings` in order, the last one from then on,
 * which keeps what was done in the order it ended: a rest ends a turn
 * of the loop after it began, so one not waited on ends after the
 * reading that should have followed it.
 */
function reading(readings: number[]) {
	const did: string[] = [];
	let asked = 0;
	return {
		read: async () => {
			const at = Math.min(asked, readings.length - 1);
			asked += 1;
			did.push("read");
			return (readings[at] ?? 0) * MB;
		},
		rest: async () => {
			await new Promise<void>((ended) => setImmediate(ended));
			did.push("rest");
		},
		step: async () => {
			did.push("step");
		},
		did: () => did.join(" "),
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
		expect(heap.did()).toBe("read");
	});

	it("is made again, a rest ended before each, until one is under", async () => {
		// A host's third reload, three seconds apart: the fourth reading
		// stood three MB under the third, and the six after it with it.
		const heap = reading([149.7, 149.8, 149.8, 146.7, 146.7]);
		const read = await readUntilUnder(heap.read, 148 * MB, {
			most: 10,
			rest: heap.rest,
		});
		expect(read).toEqual([149.7 * MB, 149.8 * MB, 149.8 * MB, 146.7 * MB]);
		expect(heap.did()).toBe("read rest read rest read rest read");
	});

	it("stops at the most readings where none falls under", async () => {
		const heap = reading([163.1]);
		const read = await readUntilUnder(heap.read, 155.5 * MB, {
			most: 4,
			rest: heap.rest,
		});
		expect(read).toEqual([163.1 * MB, 163.1 * MB, 163.1 * MB, 163.1 * MB]);
		expect(heap.did(), "no rest after the last reading").toBe(
			"read rest read rest read rest read",
		);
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

describe("a reading after each step, the last held to the first", () => {
	const again = (heap: ReturnType<typeof reading>, most = 10) => ({
		most,
		rest: heap.rest,
	});

	it("reads once after each step where the last is under the first's mark", async () => {
		// A host's first reading after each of three reloads.
		const heap = reading([147.5, 148.4, 149.9]);
		const steps = [heap.step, heap.step, heap.step];
		const read = await readAfterEach(steps, heap.read, 8 * MB, again(heap));
		expect(read).toEqual([[147.5 * MB], [148.4 * MB], [149.9 * MB]]);
		expect(heap.did()).toBe("step read step read step read");
	});

	it("reads the last again against the first's reading and the growth", async () => {
		const heap = reading([147.5, 148.3, 158.8, 155.5, 155.4]);
		const steps = [heap.step, heap.step, heap.step];
		const read = await readAfterEach(steps, heap.read, 8 * MB, again(heap));
		expect(read).toEqual([
			[147.5 * MB],
			[148.3 * MB],
			[158.8 * MB, 155.5 * MB, 155.4 * MB],
		]);
		expect(heap.did()).toBe(
			"step read step read step read rest read rest read",
		);
	});

	it("reads a step between them once, however far over it stands", async () => {
		const heap = reading([147.5, 170.2, 149.5]);
		const steps = [heap.step, heap.step, heap.step];
		const read = await readAfterEach(steps, heap.read, 8 * MB, again(heap));
		expect(read).toEqual([[147.5 * MB], [170.2 * MB], [149.5 * MB]]);
	});

	it("reads the first once, a lone step's too, since nothing marks it", async () => {
		const heap = reading([163.1]);
		const read = await readAfterEach(
			[heap.step],
			heap.read,
			8 * MB,
			again(heap),
		);
		expect(read).toEqual([[163.1 * MB]]);
	});

	it("stops at the most readings of the last where a copy is kept", async () => {
		const heap = reading([147.5, 157.9, 168.4]);
		const steps = [heap.step, heap.step, heap.step];
		const read = await readAfterEach(steps, heap.read, 8 * MB, again(heap, 3));
		expect(read).toEqual([
			[147.5 * MB],
			[157.9 * MB],
			[168.4 * MB, 168.4 * MB, 168.4 * MB],
		]);
	});
});

describe("how far the last reading stands over the first", () => {
	it("is the last step's last reading less the first step's", () => {
		expect(grewBy([[147.5], [170.2], [158.8, 149.5]])).toBeCloseTo(2, 5);
	});

	it("is under no bound where nothing was read", () => {
		expect(grewBy([]) < 8, "no reading passes as no growth").toBe(false);
		expect(grewBy([[], []]) < 8, "an empty step's neither").toBe(false);
	});
});
