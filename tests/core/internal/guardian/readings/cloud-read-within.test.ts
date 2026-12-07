import { describe, expect, it } from "vitest";
import {
	aside,
	readAsBash,
	readWithin,
	spend,
} from "../../../../../lib/core/internal/guardian/cloud-read-budget.ts";

// What a guard that judges a command's own words is told of them:
// what was found, or that not all was read. Each way a reading is
// left out for its cost is one the call it judges by may stand in.
describe("a reading given so much to read", () => {
	it("says what it found where all of it was read", () => {
		const read = readWithin(10, (budget) => {
			spend(budget, 10);
			return "found";
		});

		expect(read).toEqual({ found: "found" });
	});

	it("says it wasn't read whole where its own sum ran out", () => {
		const read = readWithin(10, (budget) => {
			spend(budget, 11);
			return "found";
		});

		expect(read).toEqual({ unread: true });
	});

	it("says so where a reading as bash was cut short and left out", () => {
		const read = readWithin(10, (budget) => {
			readAsBash(budget, (sum) => spend(sum, 11));
			return "found";
		});

		expect(read).toEqual({ unread: true });
	});

	it("says so where a reading beside ran out of its sum and was left out", () => {
		const read = readWithin(10, (budget) => {
			aside(budget, (sum) => spend(sum, 11));
			return "found";
		});

		expect(read).toEqual({ unread: true });
	});

	it("leaves any other failure of the reading its own", () => {
		expect(() =>
			readWithin(10, () => {
				throw new TypeError("not a reading's cost");
			}),
		).toThrow(TypeError);
	});
});
