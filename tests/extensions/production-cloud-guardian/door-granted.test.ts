import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	doorAsked,
	doorRecordLine,
	doorVerdict,
	recordedLine,
} from "../../../extensions/production-cloud-guardian/door.ts";
import { listedGrants } from "../../../extensions/production-cloud-guardian/door-granted.ts";
import type { CloudAmbient } from "../../../lib/core/internal/guardian/production-cloud-gate.ts";

// A door has nobody to ask, so it refuses every grave call. A yes the
// person gave ahead is laid beside its list as the call's own words,
// and the door runs that call and no other.

let folder = "";
let list = "";
let granted = "";

/** The moment each call here is judged at. */
const NOW = new Date("2026-12-05T12:00:00Z");

/** A production context's name, as `get-credentials` writes it. */
const PROD_CONTEXT = "gke_acme-prod_us-east1_main";

/** A delete the person said yes to, as the door is asked it. */
const DELETE = "gcloud compute instances delete old-1 --project=acme-prod";

/** A second change, as it stands within another call's words. */
const INNER = "gcloud compute instances delete y --project=acme-prod".split(
	" ",
);

/** What the door says of a yes laid for words that hold more than one change. */
const ONE_CHANGE =
	"A yes is laid for these words, but the door reads more than one change in them, and a yes is taken for one. A call within a call that is no read is run for itself. A thing named as a cloud program is, `terraform` say, reads as a call of that program: write its kind before its name, as deployment/NAME or projects/ID/secrets/NAME, in the grant too. A plain path ending in bin/NAME reads as a call of NAME.";

/** The grant of `call`, its words split at spaces, changed by `over`. */
const grant = (call: string, over: Record<string, unknown> = {}) => {
	const [program, ...words] = call.split(" ");
	return {
		program,
		words,
		project: "acme-prod",
		said: "2026-12-05T09:00:00Z",
		until: "2026-12-06T00:00:00Z",
		why: "retiring old-1, said on 5 December",
		...over,
	};
};

/** Lays `grants` as the granted list. */
const lay = (...grants: unknown[]) =>
	writeFileSync(granted, JSON.stringify({ granted: grants }));

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "production-cloud-granted-"));
	list = join(folder, "config.json");
	granted = join(folder, "granted.json");
	// Made-up projects: which are production is the person's to say.
	writeFileSync(
		list,
		JSON.stringify({
			sections: {
				"production-cloud": {
					projects: [
						{ id: "acme-prod", number: 111122223333 },
						{ id: "acme-prod-eu", number: 444455556666 },
					],
				},
			},
		}),
	);
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

/** The door's answer for `call` at {@link NOW}, by the granted list. */
const verdict = (call: string, ambient: CloudAmbient = {}, at = NOW) =>
	doorVerdict(call.split(" "), list, ambient, { granted, now: at });

/** What the door says of a yes laid for `call` that it doesn't take. */
function untaken(call: string, ambient: CloudAmbient = {}, at = NOW): string {
	const answer = verdict(call, ambient, at);
	if (answer.run) throw new Error(`${call} runs`);
	if (answer.stop !== "grave") throw new Error(`stopped as ${answer.stop}`);
	const note = answer.ungranted ?? "";
	// What the record keeps is what the caller is told.
	if (!answer.why.endsWith(note)) throw new Error(`${note} isn't told`);
	return note;
}

/** What stopped `call`, or `run`, or `recorded`, or `granted`. */
function outcome(call: string, ambient: CloudAmbient = {}, at = NOW): string {
	const answer = verdict(call, ambient, at);
	if (!answer.run) return answer.stop;
	if (answer.granted !== undefined) return "granted";
	return answer.recorded === undefined ? "run" : "recorded";
}

describe("a granted list", () => {
	it("is read whole: each grant's program, words, project, two times and reason", () => {
		lay(grant(DELETE));

		expect(listedGrants(granted)).toEqual({
			grants: [
				{
					program: "gcloud",
					words: [
						"compute",
						"instances",
						"delete",
						"old-1",
						"--project=acme-prod",
					],
					project: "acme-prod",
					said: new Date("2026-12-05T09:00:00Z"),
					until: new Date("2026-12-06T00:00:00Z"),
					why: "retiring old-1, said on 5 December",
				},
			],
		});
	});

	it("that isn't there, or isn't JSON, or holds no list, grants nothing and says why", () => {
		expect(listedGrants(granted)).toEqual({
			unread: "it can't be read, ENOENT",
		});
		writeFileSync(granted, '{"granted": [');
		expect(listedGrants(granted)).toEqual({ unread: "it isn't JSON" });
		for (const held of ['{"granted": {}}', "null"]) {
			writeFileSync(granted, held);
			expect(listedGrants(granted)).toEqual({
				unread: "its `granted` is no list",
			});
		}
		writeFileSync(granted, '{"granted": [], "allowed": []}');
		expect(listedGrants(granted)).toEqual({
			unread: "it holds `allowed` beside its `granted` list",
		});
		writeFileSync(granted, `{"granted": [], "${"k".repeat(41)}": 1}`);
		expect(listedGrants(granted)).toEqual({
			unread: `it holds \`${"k".repeat(40)}\` beside its \`granted\` list`,
		});
		lay(grant(DELETE, { ["f".repeat(41)]: 1 }));
		expect(listedGrants(granted)).toEqual({
			unread: `its grant 1 has a field, \`${"f".repeat(40)}\`, that is none of a grant's (program, words, project, said, until, why)`,
		});
		lay(null);
		expect(listedGrants(granted)).toEqual({
			unread: "its grant 1 names no program by its name alone",
		});
	});

	it.each([
		["program", "/usr/bin/gcloud", "names no program by its name alone"],
		["program", undefined, "names no program by its name alone"],
		["words", "delete old-1", "has words that aren't a list of words"],
		["words", ["delete", 1], "has words that aren't a list of words"],
		["project", "", "names no project"],
		["project", 7, "names no project"],
		[
			"said",
			undefined,
			"has no time the yes was said at: one written as 2026-01-31T17:00:00Z, on a day the calendar has",
		],
		[
			"said",
			"2026-12-04T24:00:00Z",
			"has no time the yes was said at: one written as 2026-01-31T17:00:00Z, on a day the calendar has",
		],
		["said", "2026-12-06T00:00:00Z", "ends no later than its yes was said"],
		[
			"said",
			"2026-11-28T23:59:59.999Z",
			"ends more than seven days after its yes was said, which is longer than one is taken for",
		],
		[
			"zone",
			"us-east1-b",
			"has a field, `zone`, that is none of a grant's (program, words, project, said, until, why)",
		],
		[
			"until",
			undefined,
			"has no time it ends at: one written as 2026-01-31T17:00:00Z, on a day the calendar has",
		],
		// The clock reads 31 November on into December.
		[
			"until",
			"2026-11-31T12:00:00Z",
			"has no time it ends at: one written as 2026-01-31T17:00:00Z, on a day the calendar has",
		],
		[
			"until",
			"2026-12-06",
			"has no time it ends at: one written as 2026-01-31T17:00:00Z, on a day the calendar has",
		],
		[
			"until",
			"2026-12-06T00:00:00+00:00",
			"has no time it ends at: one written as 2026-01-31T17:00:00Z, on a day the calendar has",
		],
		[
			"until",
			"2026-13-45T00:00:00Z",
			"has no time it ends at: one written as 2026-01-31T17:00:00Z, on a day the calendar has",
		],
		["why", undefined, "doesn't say why in one line"],
		["why", "", "doesn't say why in one line"],
		["why", "one\ntwo", "doesn't say why in one line"],
		["why", "x".repeat(201), "doesn't say why in one line"],
	])(
		"with a grant whose %s is %j grants nothing, one beside it included",
		(field, value, why) => {
			lay(grant(DELETE), grant(DELETE, { [field]: value }));

			expect(listedGrants(granted)).toEqual({ unread: `its grant 2 ${why}` });
			expect(outcome(DELETE)).toBe("grave");
		},
	);

	it("takes a time to the minute or to the part of a second", () => {
		lay(
			grant(DELETE, { until: "2026-12-06T00:00Z" }),
			grant(DELETE, { until: "2026-12-06T00:00:00.5Z" }),
		);

		expect(listedGrants(granted)).toMatchObject({
			grants: [
				{ until: new Date("2026-12-06T00:00:00Z") },
				{ until: new Date("2026-12-06T00:00:00.500Z") },
			],
		});
	});

	it("takes a yes that ends seven days after it was said, to the moment", () => {
		lay(grant(DELETE, { said: "2026-11-29T00:00:00Z" }));

		expect(outcome(DELETE)).toBe("granted");
	});
});

describe("a grave call the person said yes to ahead", () => {
	it("is refused where no grant is laid, or none is named", () => {
		expect(outcome(DELETE)).toBe("grave");
		lay(grant(DELETE));
		expect(doorVerdict(DELETE.split(" "), list, {})).toMatchObject({
			stop: "grave",
		});
	});

	it("runs where its words are a grant's, and is recorded with the grant's reason", () => {
		lay(grant(DELETE));

		expect(verdict(DELETE)).toEqual({
			run: true,
			recorded: expect.objectContaining({ projects: ["acme-prod"] }),
			call: "gcloud compute instances delete old-1",
			granted: "retiring old-1, said on 5 December",
		});
	});

	it("runs by a path to the program a grant names", () => {
		lay(grant(DELETE));

		expect(outcome(`/usr/bin/${DELETE}`)).toBe("granted");
	});

	it.each([
		["another instance", DELETE.replace("old-1", "old-2")],
		["a word more", `${DELETE} --quiet`],
		["a word fewer", "gcloud compute instances delete --project=acme-prod"],
		[
			"its words in another order",
			"gcloud compute instances delete --project=acme-prod old-1",
		],
	])("is refused with %s than the grant's", (_what, call) => {
		lay(grant(DELETE));

		expect(outcome(call)).toBe("grave");
	});

	it("is refused where two of its words are one word of the grant's", () => {
		lay(
			grant(DELETE, {
				words: ["compute", "instances", "delete", "old-1 --project=acme-prod"],
			}),
		);

		expect(outcome(DELETE)).toBe("grave");
	});

	it("is refused where the grant names another program", () => {
		const call = `kubectl delete ns x --context=${PROD_CONTEXT}`;
		lay(grant(call));
		expect(outcome(call)).toBe("granted");

		lay(grant(call, { program: "gcloud" }));
		expect(outcome(call)).toBe("grave");
	});

	it("is refused once the grant has ended, saying when it did", () => {
		lay(grant(DELETE));
		const ended = new Date("2026-12-06T00:00:00Z");

		expect(outcome(DELETE, {}, new Date(ended.getTime() - 1))).toBe("granted");
		const answer = verdict(DELETE, {}, ended);
		expect(answer).toMatchObject({ run: false, stop: "grave" });
		if (answer.run) throw new Error("run");
		expect(answer.why).toContain(
			"The yes laid for these words, said at 2026-12-05T09:00:00.000Z, ended at 2026-12-06T00:00:00.000Z.",
		);
	});

	it("leaves the whole list granting nothing while a yes in it is said more than seven days ahead", () => {
		// A yes dated far ahead would else lie ready for whoever holds the list by then.
		const sleeper = grant("bq --project_id=acme-prod rm ds.t", {
			said: "2026-12-12T12:00:00.001Z",
			until: "2026-12-13T12:00:00Z",
		});
		lay(grant(DELETE), sleeper);

		expect(untaken(DELETE)).toBe(
			`The granted list at ${granted} can't be judged by (its grant 2 is said at 2026-12-12T12:00:00.001Z, more than seven days ahead of 2026-12-05T12:00:00.000Z, the door's clock).`,
		);
		lay(grant(DELETE), { ...sleeper, said: "2026-12-12T12:00:00Z" });
		expect(outcome(DELETE)).toBe("granted");
	});

	it("runs by the yes that holds while one laid after it for the same words is yet to come", () => {
		const next = grant(DELETE, {
			said: "2026-12-06T00:00:00Z",
			until: "2026-12-07T00:00:00Z",
		});
		lay(grant(DELETE), next);

		expect(outcome(DELETE)).toBe("granted");
		expect(outcome(DELETE, {}, new Date("2026-12-06T12:00:00Z"))).toBe(
			"granted",
		);
	});

	it("answers by the yes said last by now, wherever it stands in the file", () => {
		const first = {
			said: "2026-12-04T00:00:00Z",
			until: "2026-12-06T00:00:00Z",
		};
		const last = {
			said: "2026-12-05T10:00:00Z",
			until: "2026-12-05T11:00:00Z",
		};
		const swapped = [
			{ ...last, until: first.until },
			{ ...first, until: last.until },
		];
		for (const laid of [
			[first, last],
			[last, first],
		]) {
			// The later yes has ended: the earlier one doesn't answer for it.
			lay(...laid.map((over) => grant(DELETE, over)));
			expect(untaken(DELETE)).toBe(
				"The yes laid for these words, said at 2026-12-05T10:00:00.000Z, ended at 2026-12-05T11:00:00.000Z.",
			);
		}
		for (const laid of [[...swapped].reverse(), swapped]) {
			// The later yes holds, and the earlier one has ended.
			lay(...laid.map((over) => grant(DELETE, over)));
			expect(outcome(DELETE)).toBe("granted");
		}
	});

	it("answers by the one that ends first, of two said at one moment", () => {
		const ended = grant(DELETE, { until: "2026-12-05T11:00:00Z" });
		const pair = [ended, grant(DELETE)];
		for (const laid of [pair, [...pair].reverse()]) {
			lay(...laid);
			expect(untaken(DELETE)).toContain("ended at 2026-12-05T11:00:00.000Z");
		}
	});

	it("is refused until its yes is said", () => {
		lay(
			grant(DELETE, {
				said: "2026-12-08T12:00:00Z",
				until: "2026-12-10T12:00:00Z",
			}),
		);
		const said = new Date("2026-12-08T12:00:00Z");

		expect(untaken(DELETE)).toBe(
			"The yes laid for these words is said at 2026-12-08T12:00:00.000Z, which is yet to come.",
		);
		expect(untaken(DELETE, {}, new Date(said.getTime() - 1))).toContain(
			"yet to come",
		);
		expect(outcome(DELETE, {}, said)).toBe("granted");
	});

	it("says the first yes to come where several are laid, and it beside one that ended", () => {
		const later = grant(DELETE, {
			said: "2026-12-09T12:00:00Z",
			until: "2026-12-10T12:00:00Z",
		});
		const sooner = grant(DELETE, {
			said: "2026-12-07T12:00:00Z",
			until: "2026-12-08T12:00:00Z",
		});
		const soon = "is said at 2026-12-07T12:00:00.000Z, which is yet to come.";
		// Whichever is laid first: it goes by when each is said.
		for (const laid of [
			[later, sooner],
			[sooner, later],
		]) {
			lay(...laid);
			expect(untaken(DELETE)).toBe(`The yes laid for these words ${soon}`);
		}

		lay(sooner, grant(DELETE, { until: "2026-12-05T11:00:00Z" }), later);
		expect(untaken(DELETE)).toBe(
			"The yes laid for these words, said at 2026-12-05T09:00:00.000Z, ended at 2026-12-05T11:00:00.000Z, and the next is said at 2026-12-07T12:00:00.000Z, which is yet to come.",
		);
	});

	it.each([
		["a label", "gcloud compute instances delete old-1 --labels=acme-prod"],
		[
			"the name of what it deletes",
			"gcloud compute instances delete acme-prod",
		],
		[
			"a path",
			"gcloud compute instances delete projects/acme-prod/zones/z/instances/x",
		],
		[
			"a word past the `--`, which is the command's own",
			"gcloud compute instances delete old-1 --labels=acme-prod -- --project=acme-prod",
		],
	])(
		"is refused where it names the grant's project only in %s",
		(_where, call) => {
			// Such a call runs wherever gcloud points, which may be elsewhere.
			lay(grant(call));

			expect(untaken(call)).toBe(
				"A yes is laid for these words in acme-prod, but they don't say --project=acme-prod once among the program's own words, and a call that doesn't is run wherever the tools point by then: say it in the call, and in the grant.",
			);
		},
	);

	it.each([
		["another production project", "acme-prod-eu"],
		["a project that isn't production", "dev-1"],
		["the grant's project by its number", "111122223333"],
	])(
		"is refused where its flag names %s, a label naming the grant's",
		(_what, held) => {
			const call = `gcloud compute instances delete old-1 --labels=acme-prod --project=${held}`;
			lay(grant(call));

			expect(untaken(call)).toBe(
				`A yes is laid for these words in acme-prod, but they say --project=${held}, which isn't --project=acme-prod: a yes is taken where the call says the grant's project as the grant writes it.`,
			);
		},
	);

	it("runs where its flag and the word after it name the grant's project", () => {
		const call = "gcloud compute instances delete old-1 --project acme-prod";
		lay(grant(call));

		expect(outcome(call)).toBe("granted");
	});

	it.each([
		["another name", "acme-prod"],
		["another project's cluster", "gke_acme-prod-eu_us-east1_main"],
		["a part more", `${PROD_CONTEXT}_x`],
		["another start", "eks_acme-prod_us-east1_main"],
	])(
		"is refused where kubectl's context has %s than gcloud gives the project's cluster",
		(_what, context) => {
			const call = `kubectl delete ns x --selector=p=acme-prod --context=${context}`;
			lay(grant(call));

			expect(untaken(call)).toContain(
				`they say --context=${context}, which isn't --context=gke_acme-prod_PLACE_CLUSTER`,
			);
		},
	);

	it("runs where bq names the grant's project in its own flag, and not by a table's name", () => {
		const named = "bq --project_id=acme-prod rm ds.t";
		lay(grant(named));
		expect(outcome(named)).toBe("granted");

		const unnamed = "bq rm acme-prod:ds.t";
		lay(grant(unnamed));
		expect(untaken(unnamed)).toContain(
			"they don't say --project_id=acme-prod once",
		);
	});

	it("is refused for gsutil, which has no flag to name a project by", () => {
		const call = "gsutil rm gs://acme-prod/x";
		lay(grant(call));

		expect(untaken(call)).toBe(
			"A yes is laid for these words, but gsutil has no flag that names its project, so no call of its is granted: `gcloud storage` does the same, takes --project, and names the bucket in its words.",
		);
		const storage = "gcloud storage rm gs://acme-prod/x --project=acme-prod";
		lay(grant(storage));
		expect(outcome(storage)).toBe("granted");
	});

	it("is refused where the grant names another project than the call says", () => {
		lay(grant(DELETE, { project: "acme-prod-eu" }));

		expect(untaken(DELETE)).toBe(
			"A yes is laid for these words in acme-prod-eu, but they say --project=acme-prod, which isn't --project=acme-prod-eu: a yes is taken where the call says the grant's project as the grant writes it.",
		);
	});

	it("is refused where it says the grant's project and is found reaching another", () => {
		const call =
			"gcloud compute instances delete old-1 --labels=acme-prod --project=dev-1";
		lay(grant(call, { project: "dev-1" }));

		expect(untaken(call)).toBe(
			"A yes is laid for these words in dev-1, and they reach acme-prod.",
		);
	});

	it("is refused where it reaches a second production project beside the grant's", () => {
		const both = `${DELETE} --labels=from=acme-prod-eu`;
		lay(grant(both));

		expect(verdict(both)).toMatchObject({
			stop: "grave",
			projects: ["acme-prod", "acme-prod-eu"],
		});
	});

	it.each([
		["a second production project", { gcloudProject: "acme-prod-eu" }],
		["the grant's own project", { gcloudProject: "acme-prod" }],
		["no project", {}],
	])(
		"is refused where a call within its words is a change too, the tools pointing at %s",
		(_where, ambient) => {
			const argv = [
				"gcloud",
				"compute",
				"ssh",
				"old-1",
				"--project=acme-prod",
				"--command=gcloud compute instances delete y",
			];
			lay(grant(DELETE, { program: "gcloud", words: argv.slice(1) }));

			expect(
				doorVerdict(argv, list, ambient, { granted, now: NOW }),
			).toMatchObject({
				run: false,
				stop: "grave",
				ungranted: ONE_CHANGE,
			});
		},
	);

	it.each([
		["past a --", ["--", ...INNER]],
		["in a shell's script", [`--command=sh -c '${INNER.join(" ")}'`]],
		["twice in a script", [`--command=${INNER.join(" ")}; ${INNER.join(" ")}`]],
		// Main ended the dollar-brace at its first `}` and ran what stood past it.
		["as main read it", [`--command=echo \${A:-\${B}; ${INNER.join(" ")}}`]],
		// Bash ends the dollar-quoted string at its second quote.
		["as bash reads it", [`--command=echo $'\\'' ; ${INNER.join(" ")} #'`]],
		["as a plain word", INNER.slice(0, -1)],
		["as a path ending in a bin folder", ["gs://acme-tools/bin/kubectl"]],
	])("is refused where a second change stands %s", (_where, more) => {
		const argv = [...DELETE.split(" "), ...more];
		lay(grant(DELETE, { words: argv.slice(1) }));

		expect(doorVerdict(argv, list, {}, { granted, now: NOW })).toMatchObject({
			run: false,
			stop: "grave",
			ungranted: ONE_CHANGE,
		});
	});

	it.each([
		`--command=psql -c 'DROP TABLE t' -d \${DB:-\${PGDATABASE}}`,
		`--command=psql -c 'DROP TABLE t' -d \${DB:-"{}"}`,
	])(
		"counts one change once however many ways its script reads: %s",
		(script) => {
			const argv = [
				"gcloud",
				"compute",
				"ssh",
				"db-1",
				"--project=acme-prod",
				script,
			];
			lay(grant(DELETE, { words: argv.slice(1) }));

			expect(doorVerdict(argv, list, {}, { granted, now: NOW })).toMatchObject({
				run: true,
				granted: "retiring old-1, said on 5 December",
			});
		},
	);

	it("takes a thing named as a cloud program is for a call of it, until its kind stands before the name", () => {
		const bare = `kubectl delete deployment cloud-sql-proxy --context=${PROD_CONTEXT}`;
		lay(grant(bare));
		expect(untaken(bare)).toBe(ONE_CHANGE);

		const kinded = `kubectl delete deployment/cloud-sql-proxy --context=${PROD_CONTEXT}`;
		lay(grant(kinded));
		expect(outcome(kinded)).toBe("granted");

		const pathed =
			"gcloud secrets delete projects/acme-prod/secrets/helm --project=acme-prod";
		lay(grant(pathed));
		expect(outcome(pathed)).toBe("granted");
	});

	it("is refused where a read within its words leaves its project to where the tools point", () => {
		const argv = [
			...DELETE.split(" "),
			"--command=gcloud compute instances list",
		];
		lay(grant(DELETE, { program: "gcloud", words: argv.slice(1) }));

		expect(
			doorVerdict(
				argv,
				list,
				{ gcloudProject: "acme-prod-eu" },
				{ granted, now: NOW },
			),
		).toMatchObject({
			run: false,
			stop: "grave",
			ungranted:
				"A yes is laid for these words, but a call within them leaves its project to where the tools point, which can move before the run: name it there, and in the grant.",
		});
	});

	it("is refused where its words read more than one way, saying how to write them", () => {
		const loose =
			"gcloud compute instances delete --frob old-1 --project=acme-prod";
		lay(grant(loose));

		const answer = verdict(loose);
		expect(answer).toMatchObject({ run: false, stop: "grave" });
		if (answer.run) throw new Error("run");
		expect(answer.why).toContain(
			"A yes is laid for these words, but they read more than one way: write each flag's value as --flag=value, in the grant too.",
		);
	});

	it("says a granted list that can't be read, and runs what isn't grave all the same", () => {
		writeFileSync(granted, "{");

		const answer = verdict(DELETE);
		expect(answer).toMatchObject({ run: false, stop: "grave" });
		if (answer.run) throw new Error("run");
		expect(answer.why).toContain(
			`The granted list at ${granted} can't be judged by (it isn't JSON).`,
		);
		expect(outcome("gcloud compute instances list --project=acme-prod")).toBe(
			"run",
		);
		expect(
			outcome("gcloud compute instances stop old-1 --project=acme-prod"),
		).toBe("recorded");
	});

	it("says nothing of a granted list to a call no grant is laid for", () => {
		lay(grant(DELETE));

		const answer = verdict(DELETE.replace("old-1", "old-2"));
		if (answer.run) throw new Error("run");
		expect(answer.why).toMatch(/use .*\.$/);
		// The way past is named for every such call; what is laid, and
		// for which words, is said only to the call it was laid for.
		expect(answer.why).not.toContain("is laid for");
		expect(answer.why).not.toContain("old-1");
		expect(answer).not.toHaveProperty("ungranted");
	});
});

describe("what no grant lets by", () => {
	it("is a call that replaces the sign-in or sends it elsewhere", () => {
		const shown = `${DELETE} --no-log-http-redact-token`;
		lay(grant(shown));

		expect(outcome(shown)).toBe("sign-in");
	});

	it("is a grave call that prints a token of the sign-in's", () => {
		const prints = "gcloud sql generate-login-token delete --project=acme-prod";
		lay(grant(prints));

		expect(outcome(prints)).toBe("grave");
	});

	it("is a grave call that acts on more than its words", () => {
		const elsewhere = `${DELETE} --configuration=other`;
		lay(grant(elsewhere));

		expect(untaken(elsewhere)).toMatch(/leave it out.*written otherwise/);
	});

	it("is a grave call that names its project twice, which takes no grant", () => {
		const twice = `${DELETE} --project=acme-prod`;
		lay(grant(twice));

		expect(outcome(twice)).toBe("grave");
	});

	it("is a call that isn't grave, which runs and is recorded as any other", () => {
		const stop = "gcloud compute instances stop old-1 --project=acme-prod";
		lay(grant(stop));

		expect(outcome(stop)).toBe("recorded");
	});
});

describe("a granted call's lines", () => {
	it("keep the grant's reason in the record, and say it to the caller", () => {
		lay(grant(DELETE));
		const answer = verdict(DELETE);
		if (!answer.run || answer.recorded === undefined) throw new Error("stop");

		expect(
			JSON.parse(
				doorRecordLine(answer, DELETE.split(" "), NOW, "lane-1") ?? "",
			),
		).toEqual({
			at: "2026-12-05T12:00:00.000Z",
			caller: "lane-1",
			projects: ["acme-prod"],
			pointed: [],
			changes: ["gcloud compute instances delete old-1"],
			granted: "retiring old-1, said on 5 December",
		});
		expect(
			recordedLine(answer.recorded, answer.call ?? "", answer.granted),
		).toBe(
			"Recorded: a change in production cloud project acme-prod (gcloud compute instances delete old-1), granted ahead: retiring old-1, said on 5 December.",
		);
	});

	it("keep why a laid yes wasn't taken in the record of the refusal", () => {
		lay(grant(DELETE));
		const late = new Date("2026-12-06T00:00:00Z");
		const answer = verdict(DELETE, {}, late);

		expect(
			JSON.parse(
				doorRecordLine(answer, DELETE.split(" "), late, "lane-1") ?? "",
			),
		).toEqual({
			at: "2026-12-06T00:00:00.000Z",
			caller: "lane-1",
			refused: "grave",
			call: "gcloud compute instances delete old-1",
			projects: ["acme-prod"],
			ungranted:
				"The yes laid for these words, said at 2026-12-05T09:00:00.000Z, ended at 2026-12-06T00:00:00.000Z.",
		});
	});

	it("are asked for by naming the granted list before the `--`", () => {
		expect(
			doorAsked([
				"--list",
				"/l",
				"--record",
				"/r",
				"--granted",
				"/g",
				"--",
				"gcloud",
				"version",
			]),
		).toEqual({
			argv: ["gcloud", "version"],
			list: "/l",
			record: "/r",
			granted: "/g",
		});
	});
});
