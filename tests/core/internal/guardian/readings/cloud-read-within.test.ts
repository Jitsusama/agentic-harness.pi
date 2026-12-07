import { describe, expect, it } from "vitest";
import {
	aside,
	readAsBash,
	readWithin,
	spend,
} from "../../../../../lib/core/internal/guardian/cloud-read-budget.ts";
import {
	cloudCallsFound,
	mostCloudChanges,
} from "../../../../../lib/core/internal/guardian/production-cloud-gate.ts";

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

// A text's readings are kept and said again the next time the same
// words are read from the same budget. What ran out in their making
// is still out of them then, so the second asker is told as the
// first was: the guard asks twice of every command, to detect it and
// to parse it, and a door counts a command's changes for each yes.
describe("the same words read a second time from the same budget", () => {
	// A brace after `$$` is read a third way, beside the text's own.
	const command = "x=$$; { gcloud projects delete prod-1; }; echo $${x}";
	const sums = Array.from({ length: 60 }, (_, at) => 20 + at * 6);

	it("are said unread again where a reading beside ran out the first time", () => {
		const said = sums.map((most) => {
			const reads = () =>
				"unread" in readWithin(most, (sum) => cloudCallsFound(command, sum));
			return { first: reads(), second: reads() };
		});

		expect(said.filter((each) => each.first).length).toBeGreaterThan(0);
		expect(said.filter((each) => !each.first).length).toBeGreaterThan(0);
		expect(said.filter((each) => each.first !== each.second)).toEqual([]);
	});

	it("are counted for a door as no count again, where they were none the first time", () => {
		const said = sums.map((most) => ({
			first: mostCloudChanges(command, { left: most + 1 }),
			second: mostCloudChanges(command, { left: most + 1 }),
		}));

		expect(
			said.filter((each) => each.first === undefined).length,
		).toBeGreaterThan(0);
		expect(said.filter((each) => each.first !== each.second)).toEqual([]);
	});
});
