import { describe, expect, it } from "vitest";
import {
	type Laid,
	yesTo,
} from "../../../extensions/production-cloud-guardian/door-granted.ts";

const WORDS = [
	"compute",
	"instances",
	"delete",
	"old-1",
	"--project=acme-prod",
];

const LAID: Laid = {
	grant: {
		program: "gcloud",
		words: WORDS,
		project: "acme-prod",
		said: new Date("2026-12-05T09:00:00Z"),
		until: new Date("2026-12-06T00:00:00Z"),
		why: "retiring old-1, said on 5 December",
	},
};

/** The yes a door gives the grant's own words, their changes counted as `changes`. */
const yes = (changes: number | undefined) =>
	yesTo(LAID, ["gcloud", ...WORDS], {
		projects: ["acme-prod"],
		pointed: [],
		changes: () => changes,
	});

// The round on the granted list's fourth mend: a count that can't be
// said is kept with the yes it left untaken, as a grave refusal, and
// never as words nobody read.
describe("a yes laid for words whose changes are counted", () => {
	it("is taken where they hold one change", () => {
		expect(yes(1)).toEqual({ why: "retiring old-1, said on 5 December" });
	});

	it.each([0, 2])("is left where they hold %i", (changes) => {
		expect(yes(changes)).toEqual({
			notes: [expect.stringContaining("reads more than one change in them")],
		});
	});

	it("is left, saying why, where they cost more to read than is read", () => {
		expect(yes(undefined)).toEqual({
			notes: [
				"A yes is laid for these words, but they cost more to read than the door reads, so the changes in them can't be counted, and a yes is taken for one.",
			],
		});
	});
});
