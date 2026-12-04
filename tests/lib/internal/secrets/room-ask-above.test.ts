/**
 * A session on another machine asks for no write that stands above
 * every project, which names none for the production check to see,
 * and has helm render no chart against the cluster, where a chart of
 * the room's own may look any secret up (HBZALA's ruling of 4
 * December, on a second sweep of the door).
 */

import { describe, expect, it } from "vitest";
import { notAsked } from "../../../../lib/internal/secrets/room-ask-programs.ts";

const HANDS_BACK = "would hand a credential of Joel's back to the room";
const ABOVE =
	"would change what stands over every project, production among them";

describe("what a room may ask of a listed program above the project", () => {
	// HBZALA's ruling of 4 December: a write above the project holds
	// every project and names none.
	it.each([
		[
			[
				"gcloud",
				"organizations",
				"add-iam-policy-binding",
				"123456",
				"--member=user:x@example.com",
				"--role=roles/owner",
			],
			"gcloud organizations run add-iam-policy-binding",
			"list, describe, get-iam-policy",
		],
		[
			["gcloud", "organizations", "set-iam-policy", "123456", "policy.json"],
			"gcloud organizations run set-iam-policy",
			"list, describe, get-iam-policy",
		],
		[
			[
				"gcloud",
				"resource-manager",
				"folders",
				"add-iam-policy-binding",
				"99",
				"--member=user:x@example.com",
				"--role=roles/owner",
			],
			"gcloud resource-manager folders run add-iam-policy-binding",
			"list, describe, get-iam-policy",
		],
		[
			["gcloud", "beta", "resource-manager", "folders", "delete", "99"],
			"gcloud resource-manager folders run delete",
			"list, describe, get-iam-policy",
		],
		[
			["gcloud", "billing", "accounts", "set-iam-policy", "0X0X0X", "p.json"],
			"gcloud billing accounts run set-iam-policy",
			"list, describe, get-iam-policy",
		],
	])("is refused where %j writes above every project", (call, runs, only) => {
		expect(notAsked(call)?.why).toBe(
			`its command has ${runs}, where only ${only} may be asked of it, and any other ${ABOVE}`,
		);
	});

	it("refuses gcloud's own group of organization policies, which is on no list", () => {
		expect(
			notAsked(["gcloud", "org-policies", "set-policy", "p.yaml"])?.why,
		).toContain("its command has gcloud run org-policies, which isn't among");
	});

	it.each([
		[["gcloud", "organizations", "list"]],
		[["gcloud", "organizations", "get-iam-policy", "123456"]],
		[["gcloud", "resource-manager", "folders", "describe", "99"]],
		[["gcloud", "resource-manager", "org-policies", "list", "--project=x"]],
		// The round on #2801: one project's policy is no write above
		// it, and is the production check's to judge.
		[
			[
				"gcloud",
				"resource-manager",
				"org-policies",
				"enable-enforce",
				"compute.disableSerialPortAccess",
				"--project=dev-x",
			],
		],
		[["gcloud", "billing", "accounts", "list"]],
		[["gcloud", "billing", "projects", "describe", "x"]],
		[["helm", "get", "values", "x"]],
		[["helm", "get", "notes", "x"]],
		[["helm", "status", "x"]],
		[["helm", "list", "--output=json"]],
		[["helm", "template", "x", "./chart"]],
		[["helm", "template", "x", "./chart", "--dry-run=client"]],
		[["helm", "install", "x", "./chart"]],
		// With none of the three options the policy is set on home's
		// own project, which the production check judges as it does
		// any call that names none.
		[["gcloud", "resource-manager", "org-policies", "set-policy", "p.yaml"]],
		// The same round: a bare dry run asks no cluster.
		[["helm", "install", "x", "./chart", "--dry-run"]],
		[["helm", "upgrade", "x", "./chart", "--dry-run", "--install"]],
		[["helm", "upgrade", "x", "./chart", "--dry-run=client"]],
		[["crane", "ls", "ghcr.io/o/i"]],
		[["bq", "ls"]],
	])("lets %j by, which reads what stands above or renders at home", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	it.each([
		[
			["helm", "template", "x", "./chart", "--dry-run=server"],
			"--dry-run=server",
		],
		[
			["helm", "install", "x", "./chart", "--dry-run=server"],
			"--dry-run=server",
		],
		[
			["helm", "upgrade", "x", "./chart", "--dry-run=Server"],
			"--dry-run=Server",
		],
	])(
		"is refused where %j renders a chart against the cluster",
		(call, word) => {
			expect(notAsked(call)?.why).toBe(
				`its command gives helm ${word}, which ${HANDS_BACK}`,
			);
		},
	);

	it.each([
		[["helm", "status", "x", "--output=json"], "--output"],
		[["helm", "status", "x", "-o", "yaml"], "-o"],
		[["helm", "status", "-oyaml", "x"], "-o"],
	])("is refused where %j prints a release whole", (call, option) => {
		expect(notAsked(call)?.why).toBe(
			`its command gives helm status ${option}, which ${HANDS_BACK}`,
		);
	});

	// An organization's policy above the project is set only with an
	// option no room may write, so no row holds it: on each track,
	// written against its value or apart from it.
	it.each([
		[
			[
				"gcloud",
				"resource-manager",
				"org-policies",
				"set-policy",
				"p.yaml",
				"--organization=1",
			],
			"--organization",
		],
		[
			[
				"gcloud",
				"resource-manager",
				"org-policies",
				"set-policy",
				"p.yaml",
				"--organization",
				"1",
			],
			"--organization",
		],
		[
			[
				"gcloud",
				"beta",
				"resource-manager",
				"org-policies",
				"set-policy",
				"p.yaml",
				"--organization=1",
			],
			"--organization",
		],
		[
			[
				"gcloud",
				"alpha",
				"resource-manager",
				"org-policies",
				"delete",
				"c",
				"--organization",
				"1",
			],
			"--organization",
		],
		[
			[
				"gcloud",
				"resource-manager",
				"org-policies",
				"enable-enforce",
				"c",
				"--folder=99",
			],
			"--folder",
		],
		[
			[
				"gcloud",
				"resource-manager",
				"org-policies",
				"enable-enforce",
				"c",
				"--folder",
				"99",
			],
			"--folder",
		],
		[
			[
				"gcloud",
				"beta",
				"resource-manager",
				"org-policies",
				"delete",
				"c",
				"--folder=99",
			],
			"--folder",
		],
		[
			[
				"gcloud",
				"alpha",
				"resource-manager",
				"org-policies",
				"delete",
				"c",
				"--folder",
				"99",
			],
			"--folder",
		],
	])(
		"is refused where %j names what stands above by an option",
		(call, option) => {
			expect(notAsked(call)?.why).toContain(
				`its command gives gcloud ${option}, which isn't among the options a room may write for gcloud`,
			);
		},
	);
});
