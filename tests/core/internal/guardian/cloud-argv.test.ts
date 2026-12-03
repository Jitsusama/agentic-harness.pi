import { describe, expect, it } from "vitest";
import {
	judgeCloudArgv,
	shellTextOf,
} from "../../../../lib/core/internal/guardian/cloud-argv.ts";
import { shellCommands } from "../../../../lib/core/internal/guardian/cloud-shell.ts";
import { judgeProductionCloud } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// Made-up projects: which projects are production is the person's to
// say, in their own settings, never in this package.
const JUDGEMENT = { projects: [{ id: "acme-prod", number: "111122223333" }] };

/** The words the gate's shell reader finds in `argv` written as text. */
const readBack = (argv: readonly string[]) =>
	shellCommands(shellTextOf(argv))[0]?.words.map((word) => word.text);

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
		// One command and no more: nothing in a word runs.
		expect(shellCommands(shellTextOf(argv))).toHaveLength(1);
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

	it("answers as the gate does for the same call typed at a shell", () => {
		for (const typed of [
			"gcloud compute instances delete x --project acme-prod --quiet",
			"gcloud compute ssh h --project acme-prod",
			"kubectl --context gke_acme-prod_us-east1_main delete ns x",
			"gcloud projects add-iam-policy-binding acme-prod --member user:a@b.c --role roles/owner",
			"gcloud compute instances list --project acme-prod",
			"kubectl exec pod -- gcloud projects delete acme-prod",
		]) {
			const typedFound = judgeProductionCloud(typed, JUDGEMENT);
			const argvFound = judgeCloudArgv(typed.split(" "), JUDGEMENT);
			expect(argvFound?.writes).toEqual(typedFound?.writes);
			expect(argvFound?.grave).toEqual(typedFound?.grave);
			expect(argvFound?.projects).toEqual(typedFound?.projects);
		}
	});
});
