import { describe, expect, it } from "vitest";
import {
	judgeCloudArgv,
	shellTextOf,
} from "../../../../lib/core/internal/guardian/cloud-argv.ts";
import { shellReadings } from "../../../../lib/core/internal/guardian/cloud-shell-readings.ts";
import { judgeProductionCloud } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// Made-up projects: which projects are production is the person's to
// say, in their own settings, never in this package.
const JUDGEMENT = { projects: [{ id: "acme-prod", number: "111122223333" }] };

/** The words the gate's shell reader finds in `argv` written as text. */
const readBack = (argv: readonly string[]) =>
	shellReadings(shellTextOf(argv))
		.flatMap((reading) => reading.all)[0]
		?.words.map((word) => word.text);

describe("arguments written as shell text", () => {
	it("leaves plain words as they are", () => {
		expect(
			shellTextOf(["gcloud", "compute", "ssh", "h", "--project=acme-prod"]),
		).toBe("gcloud compute ssh h --project=acme-prod");
	});

	it("reads back word for word, whatever a word holds", () => {
		const argv = [
			"gcloud",
			"a b",
			"it's",
			"",
			"$(rm -rf /)",
			"`x`",
			"a\nb",
			"#c",
			"~",
			"*",
			"a;b",
			"a|b",
			"a&b",
			">o",
			"<<EOF",
			"\\",
			"'",
			"''",
			'"q"',
			"-- x",
			"{a,b}",
			"!h",
			"é",
			"a\tb",
		];
		expect(readBack(argv)).toEqual(argv);
		// One reading of one command and no more: nothing in a word
		// runs, by any reading.
		expect(
			shellReadings(shellTextOf(argv)).map((one) => one.all.length),
		).toEqual([1]);
	});

	it("runs nothing a word names inside a substitution or after a semicolon", () => {
		const argv = [
			"echo",
			"$(gcloud projects delete acme-prod)",
			"; gcloud projects delete acme-prod",
		];
		expect(judgeCloudArgv(argv, JUDGEMENT)).toBeNull();
	});
});

describe("a program's arguments judged as the gate judges a command", () => {
	it("finds a delete in production as grave", () => {
		const found = judgeCloudArgv(
			["gcloud", "compute", "instances", "delete", "x", "--project=acme-prod"],
			JUDGEMENT,
		);
		expect(found?.projects).toEqual(["acme-prod"]);
		expect(found?.grave).toHaveLength(1);
	});

	it("finds a change that isn't grave as a write alone", () => {
		const found = judgeCloudArgv(
			["gcloud", "compute", "ssh", "h", "--project", "acme-prod"],
			JUDGEMENT,
		);
		expect(found?.writes).toHaveLength(1);
		expect(found?.grave).toEqual([]);
	});

	it("passes a read, a call that names no production project, and a program the gate doesn't know", () => {
		expect(
			judgeCloudArgv(
				["gcloud", "compute", "instances", "list", "--project", "acme-prod"],
				JUDGEMENT,
			),
		).toBeNull();
		expect(
			judgeCloudArgv(
				["gcloud", "compute", "instances", "delete", "x", "--project=other"],
				JUDGEMENT,
			),
		).toBeNull();
		expect(
			judgeCloudArgv(["python3", "delete-acme-prod.py"], JUDGEMENT),
		).toBeNull();
		expect(judgeCloudArgv([], JUDGEMENT)).toBeNull();
	});

	it("reads the script a call carries to another machine", () => {
		const found = judgeCloudArgv(
			[
				"gcloud",
				"compute",
				"ssh",
				"h",
				"--command",
				"gcloud projects delete acme-prod",
			],
			JUDGEMENT,
		);
		expect(found?.grave).toEqual(["gcloud projects delete acme-prod"]);
	});

	it("finds a program by the path it is run by", () => {
		expect(
			judgeCloudArgv(
				["/nix/store/x-sdk/bin/gcloud", "projects", "delete", "acme-prod"],
				JUDGEMENT,
			)?.grave,
		).toHaveLength(1);
	});

	it("reaches production through where gcloud and kubectl point", () => {
		expect(
			judgeCloudArgv(["gcloud", "compute", "instances", "delete", "x"], {
				...JUDGEMENT,
				ambient: { gcloudProject: "acme-prod" },
			})?.pointed,
		).toEqual(["acme-prod"]);
		expect(
			judgeCloudArgv(["kubectl", "delete", "pod", "x"], {
				...JUDGEMENT,
				ambient: { kubeContext: "gke_acme-prod_us-east1_main" },
			})?.grave,
		).toHaveLength(1);
	});

	it.each([
		["gcloud compute instances delete x --project acme-prod --quiet", 1, 1],
		["gcloud compute ssh h --project acme-prod", 1, 0],
		["kubectl --context gke_acme-prod_us-east1_main delete ns x", 1, 1],
		[
			"gcloud projects add-iam-policy-binding acme-prod --member user:a@b.c --role roles/owner",
			1,
			1,
		],
		["kubectl exec pod -- gcloud projects delete acme-prod", 2, 1],
	])(
		"finds in %s what the gate finds in it typed at a shell",
		(typed, writes, grave) => {
			const found = judgeCloudArgv(typed.split(" "), JUDGEMENT);
			expect(found?.projects).toEqual(["acme-prod"]);
			expect(found?.writes).toHaveLength(writes);
			expect(found?.grave).toHaveLength(grave);
			expect(found).toEqual(judgeProductionCloud(typed, JUDGEMENT));
		},
	);

	it("finds nothing in a read, as the gate finds nothing in it typed", () => {
		const typed = "gcloud compute instances list --project acme-prod";
		expect(judgeCloudArgv(typed.split(" "), JUDGEMENT)).toBeNull();
		expect(judgeProductionCloud(typed, JUDGEMENT)).toBeNull();
	});
});
