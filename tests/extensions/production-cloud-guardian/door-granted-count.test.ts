import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	doorRecordLine,
	doorVerdict,
} from "../../../extensions/production-cloud-guardian/door.ts";
import {
	type Laid,
	listedGrants,
	yesTo,
} from "../../../extensions/production-cloud-guardian/door-granted.ts";

const WORDS = [
	"compute",
	"instances",
	"delete",
	"old-1",
	"--project=acme-prod",
];

const GRANT = {
	program: "gcloud",
	words: WORDS,
	project: "acme-prod",
	said: "2026-12-05T09:00:00Z",
	until: "2026-12-06T00:00:00Z",
	why: "retiring old-1, said on 5 December",
};

const LAID: Laid = {
	grant: {
		...GRANT,
		said: new Date(GRANT.said),
		until: new Date(GRANT.until),
	},
};

/** What the door says of a yes laid for words it can't count the changes in. */
const UNCOUNTED =
	"A yes is laid for these words, but they cost more to read than the door reads, so the changes in them can't be counted, and a yes is taken for one. Scripts within scripts, and cloud programs named over and over, cost the most: lay the yes for plainer words.";

/** The yes a door gives the grant's own words, their changes counted as `changes`. */
const yes = (changes: number | undefined) =>
	yesTo(LAID, ["gcloud", ...WORDS], {
		projects: ["acme-prod"],
		pointed: [],
		changes: () => changes,
	});

let folder = "";
let granted = "";

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "production-cloud-counted-"));
	granted = join(folder, "granted.json");
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

/** Lays `grants` as the granted list. */
const lay = (...grants: unknown[]) =>
	writeFileSync(granted, JSON.stringify({ granted: grants }));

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
		expect(yes(undefined)).toEqual({ notes: [UNCOUNTED] });
	});

	// Words the door reads whole once, as it judges them, and can't
	// pay to read again as it counts: each reading as bash is paid
	// from one sum, which the judging has spent more than half of.
	it("is left at the door, as a grave refusal the record keeps", () => {
		const list = join(folder, "config.json");
		const projects = [{ id: "acme-prod", number: 111122223333 }];
		writeFileSync(
			list,
			JSON.stringify({ sections: { "production-cloud": { projects } } }),
		);
		const second = "gcloud compute instances delete y --project=acme-prod";
		const script = `echo $'\\'' ; ${"kubectl ".repeat(750)}; ${second} #'`;
		const words = ["compute", "ssh", "db-1", "--project=acme-prod"];
		const argv = ["gcloud", ...words, `--command=${script}`];
		lay({ ...GRANT, words: argv.slice(1) });
		const now = new Date("2026-12-05T12:00:00Z");

		const answer = doorVerdict(argv, list, {}, { granted, now });

		expect(answer).toMatchObject({
			run: false,
			stop: "grave",
			ungranted: UNCOUNTED,
		});
		const line = doorRecordLine(answer, argv, now, "lane-1") ?? "";
		expect(JSON.parse(line)).toMatchObject({
			refused: "grave",
			ungranted: UNCOUNTED,
		});
	});
});

// The round on the fifth mend: of one yes laid twice neither was
// said last, so which answered rested on where each stood.
describe("a granted list that holds one yes twice", () => {
	it("grants nothing, and says which two", () => {
		lay(GRANT, { ...GRANT, words: [...WORDS, "--quiet"] }, GRANT);

		expect(listedGrants(granted)).toEqual({
			unread:
				"its grants 1 and 3 are one yes laid twice: the same words, said and ending at the same moments",
		});
	});

	it.each([
		["another program", { program: "bq" }],
		["other words", { words: [...WORDS, "--quiet"] }],
		["another moment it was said at", { said: "2026-12-05T10:00:00Z" }],
		["another moment it ends at", { until: "2026-12-05T23:00:00Z" }],
	])("holds two where the second has %s", (_, over) => {
		lay(GRANT, { ...GRANT, ...over });

		expect(listedGrants(granted)).toMatchObject({
			grants: [{ why: GRANT.why }, { why: GRANT.why }],
		});
	});
});
