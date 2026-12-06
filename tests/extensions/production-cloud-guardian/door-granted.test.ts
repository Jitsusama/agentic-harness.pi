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

/** The grant of `call`, its words split at spaces, changed by `over`. */
const grant = (call: string, over: Record<string, unknown> = {}) => {
	const [program, ...words] = call.split(" ");
	return {
		program,
		words,
		project: "acme-prod",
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

/** What stopped `call`, or `run`, or `recorded`, or `granted`. */
function outcome(call: string, ambient: CloudAmbient = {}, at = NOW): string {
	const answer = verdict(call, ambient, at);
	if (!answer.run) return answer.stop;
	if (answer.granted !== undefined) return "granted";
	return answer.recorded === undefined ? "run" : "recorded";
}

describe("a granted list", () => {
	it("is read whole: each grant's program, words, project, end and reason", () => {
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
		["until", undefined, "has no time it ends at, as 2026-01-31T17:00:00Z"],
		["until", "2026-12-06", "has no time it ends at, as 2026-01-31T17:00:00Z"],
		[
			"until",
			"2026-13-45T00:00:00Z",
			"has no time it ends at, as 2026-01-31T17:00:00Z",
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
			"The yes laid for these words ended at 2026-12-06T00:00:00.000Z.",
		);
	});

	it("is refused once the last grant laid for its words has ended, an earlier one aside", () => {
		lay(grant(DELETE, { until: "2026-12-05T11:00:00Z" }), grant(DELETE));
		expect(outcome(DELETE)).toBe("granted");

		lay(grant(DELETE), grant(DELETE, { until: "2026-12-05T11:00:00Z" }));
		expect(outcome(DELETE)).toBe("grave");
	});

	it("is refused where the grant ends more than seven days on", () => {
		lay(grant(DELETE, { until: "2026-12-12T12:00:00Z" }));
		expect(outcome(DELETE)).toBe("granted");

		lay(grant(DELETE, { until: "2026-12-12T12:00:00.001Z" }));
		const answer = verdict(DELETE);
		expect(answer).toMatchObject({ run: false, stop: "grave" });
		if (answer.run) throw new Error("run");
		expect(answer.why).toContain(
			"The yes laid for these words ends more than seven days from now, which is longer than one is taken for.",
		);
	});

	it("is refused where the grant names another project than the call reaches", () => {
		lay(grant(DELETE, { project: "acme-prod-eu" }));

		const answer = verdict(DELETE);
		expect(answer).toMatchObject({ run: false, stop: "grave" });
		if (answer.run) throw new Error("run");
		expect(answer.why).toContain(
			"A yes is laid for these words in acme-prod-eu, and they reach acme-prod.",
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

	it("is refused where it leaves its project to where the tools point", () => {
		const unsaid = "gcloud compute instances delete old-1";
		lay(grant(unsaid));

		const answer = verdict(unsaid, { gcloudProject: "acme-prod" });
		expect(answer).toMatchObject({ run: false, stop: "grave" });
		if (answer.run) throw new Error("run");
		expect(answer.why).toContain(
			"A yes is laid for these words, but they leave their project to where the tools point, which can move before the run: name it in the call, and in the grant.",
		);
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
		expect(answer.why).not.toContain("yes");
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

		expect(outcome(elsewhere)).toBe("words");
	});

	it("is a grave call that names its project twice", () => {
		const twice = `${DELETE} --project=acme-prod`;
		lay(grant(twice));

		expect(outcome(twice)).toBe("words");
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
