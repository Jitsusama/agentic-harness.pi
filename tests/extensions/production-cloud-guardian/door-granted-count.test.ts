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

// The round on the sixth mend: a reading left out for its cost was
// heard by the count alone, so a call it held ran with no yes (the
// first cases), and a yes taken was lost where the words couldn't
// be read once more for the program's own call (the yes cases). The
// round on the seventh: reading for that call first lost the grave
// refusal of a call with no yes laid (the case between).
describe("a call the door can't pay to read every way", () => {
	const DELETE = "gcloud compute instances delete y --project=acme-prod";
	const SSH = ["gcloud", "compute", "ssh", "db-1", "--project=acme-prod"];
	const now = new Date("2026-12-05T12:00:00Z");
	let list = "";

	beforeEach(() => {
		list = join(folder, "config.json");
		const projects = [{ id: "acme-prod", number: 111122223333 }];
		writeFileSync(
			list,
			JSON.stringify({ sections: { "production-cloud": { projects } } }),
		);
	});

	it.each([
		[
			"a guess at what a brace holds",
			(names: number) =>
				`${"docker ".repeat(names)}; echo \${ ${"docker ".repeat(names)}; ${DELETE}; }`,
			600,
		],
		[
			"what a here-document runs",
			(names: number) =>
				`cat <<E\n$(${"kubectl ".repeat(names)}; ${DELETE})\nE`,
			1_500,
		],
	])("isn't run where %s was left out for its cost", (_, script, names) => {
		const argv = (many: number) => [...SSH, `--command=${script(many)}`];

		expect(doorVerdict(argv(1), list, {})).toMatchObject({ stop: "grave" });
		const answer = doorVerdict(argv(names), list, {});
		expect(answer).toMatchObject({ run: false, stop: "words" });
		// Its own sentence: no way of writing a flag mends a script.
		expect(JSON.stringify(answer)).toContain("was left unread");
		expect(JSON.stringify(answer)).not.toContain("--flag=value");
	});

	it("says as before where it was the reading as bash that was cut short", () => {
		const script = `echo $'\\'' ; ${"kubectl ".repeat(900)}; ${DELETE} #'`;

		const answer = doorVerdict([...SSH, `--command=${script}`], list, {});

		expect(answer).toMatchObject({ run: false, stop: "words" });
		expect(JSON.stringify(answer)).toContain("--flag=value");
	});

	it("is refused as grave, as before, where no yes is laid and its words can't be read again", () => {
		const filler = Array.from({ length: 230 }).flatMap(() => [
			"kubectl",
			`pods/${"a".repeat(120)}`,
		]);
		const argv = ["gcloud", ...WORDS, ...filler];

		expect(doorVerdict(argv, list, {})).toMatchObject({
			run: false,
			stop: "grave",
		});
		// A list that lays a yes for other words lays none for these.
		lay(GRANT);
		const answer = doorVerdict(argv, list, {}, { granted, now });
		expect(answer).toMatchObject({ run: false, stop: "grave" });
		expect(answer).not.toHaveProperty("ungranted");
		// And these are words that can't be read again: a yes for them
		// isn't counted.
		lay({ ...GRANT, words: argv.slice(1) });
		expect(doorVerdict(argv, list, {}, { granted, now })).toMatchObject({
			ungranted: UNCOUNTED,
		});
	});

	/** `WORDS` with `many` more calls after them, each a read. */
	const padded = (many: number) => [
		"gcloud",
		...WORDS,
		...Array.from({ length: many }).flatMap(() => [
			"kubectl",
			"get",
			`pods/${"a".repeat(145)}`,
		]),
	];

	it("takes a yes where its words can be read once for the count and once for its own call", () => {
		const argv = padded(145);
		lay({ ...GRANT, words: argv.slice(1) });

		expect(doorVerdict(argv, list, {}, { granted, now })).toMatchObject({
			run: true,
			granted: GRANT.why,
		});
	});

	it("is refused as grave where a yes is laid and the count and its own call can't both be paid", () => {
		const argv = padded(160);
		lay({ ...GRANT, words: argv.slice(1) });

		expect(doorVerdict(argv, list, {}, { granted, now })).toMatchObject({
			run: false,
			stop: "grave",
			ungranted: UNCOUNTED,
		});
	});

	// The round on the eighth mend: the count said two and the own
	// call's read then ended the sum, so the yes was said uncountable.
	it("says the changes it counted where they are more than one and its own call can't be paid", () => {
		const argv = [...padded(160), "kubectl", "delete", "pods/a"];
		lay({ ...GRANT, words: argv.slice(1) });

		expect(doorVerdict(argv, list, {}, { granted, now })).toMatchObject({
			run: false,
			stop: "grave",
			ungranted: expect.stringContaining("reads more than one change in them"),
		});
	});

	// The same round: the own call's read left its reading as bash
	// out and threw nothing, so the yes was taken and then lost.
	it("is refused as grave where a yes is laid and its own call's reading as bash was left out", () => {
		const argv = (reads: number) => [
			"gcloud",
			"compute",
			"ssh",
			"delete-me",
			"--project=acme-prod",
			`--command=echo $'\\'' ; ${"kubectl get pods/a ".repeat(reads)} #'`,
		];
		lay({ ...GRANT, words: argv(100).slice(1) });
		expect(doorVerdict(argv(100), list, {}, { granted, now })).toMatchObject({
			run: true,
			granted: GRANT.why,
		});
		lay({ ...GRANT, words: argv(350).slice(1) });

		expect(doorVerdict(argv(350), list, {}, { granted, now })).toMatchObject({
			run: false,
			stop: "grave",
			ungranted: UNCOUNTED,
		});
	});

	it("is refused as grave where a yes is laid and a reading beside was left out", () => {
		const beside = `echo \${ ${"docker ".repeat(600)}; ${DELETE}; }`;
		const first = "gcloud compute instances delete old-1 --project=acme-prod";
		const argv = [
			...SSH,
			`--command=${"docker ".repeat(600)}; ${first}; ${beside}`,
		];
		lay({ ...GRANT, words: argv.slice(1) });

		expect(doorVerdict(argv, list, {}, { granted, now })).toMatchObject({
			run: false,
			stop: "grave",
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

	// Which reason was kept, and whether the yes was taken at all,
	// rested on where each of the two stood in the file.
	it.each([
		["another reason", { why: "another reason" }],
		["another project", { project: "acme-prod-eu" }],
		[
			"the moment it was said at written shorter",
			{ said: "2026-12-05T09:00Z" },
		],
		[
			"the moment it ends at written longer",
			{ until: "2026-12-06T00:00:00.000Z" },
		],
	])("grants nothing where the second has only %s", (_, over) => {
		lay(GRANT, { ...GRANT, ...over });

		expect(listedGrants(granted)).toEqual({
			unread:
				"its grants 1 and 2 are one yes laid twice: the same words, said and ending at the same moments",
		});
	});
});
