/**
 * A session on another machine asks for no write that stands above
 * every project, which names none for the production check to see,
 * and has helm render no chart against the cluster, where a chart of
 * the room's own may look any secret up (HBZALA's ruling of 4
 * December, on a second sweep of the door).
 */

import { describe, expect, it } from "vitest";
import { GCLOUD } from "../../../../lib/internal/secrets/room-ask-gcloud.ts";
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

	// HBZALA's ruling on the round on #2801, E: the smaller groups
	// that stand over every project too, each held to the words that
	// read, so one added later is refused until someone reads it.
	it.each([
		[
			[
				"gcloud",
				"scc",
				"notifications",
				"delete",
				"organizations/1/notificationConfigs/x",
			],
			"gcloud scc notifications run delete",
			"list, describe",
		],
		[
			["gcloud", "scc", "muteconfigs", "create", "m"],
			"gcloud scc muteconfigs run create",
			"list, get",
		],
		[
			["gcloud", "scc", "sources", "set-iam-policy", "s", "p.json"],
			"gcloud scc sources run set-iam-policy",
			"describe, get-iam-policy",
		],
		[
			["gcloud", "scc", "custom-modules", "sha", "delete", "m"],
			"gcloud scc custom-modules sha run delete",
			"list, get, get-effective, list-descendant, list-effective",
		],
		[
			["gcloud", "scc", "custom-modules", "later", "list"],
			"gcloud scc custom-modules run later",
			"sha, etd",
		],
		// HBZALA's probe of #2804: rules for every project under an
		// organization or a folder, which is named by a number alone.
		[
			["gcloud", "compute", "firewall-policies", "delete", "123"],
			"gcloud compute firewall-policies run delete",
			"list, describe, list-rules, rules, associations",
		],
		[
			["gcloud", "beta", "compute", "firewall-policies", "clone-rules", "1"],
			"gcloud compute firewall-policies run clone-rules",
			"list, describe, list-rules, rules, associations",
		],
		[
			["gcloud", "compute", "firewall-policies", "rules", "delete", "10"],
			"gcloud compute firewall-policies rules run delete",
			"describe",
		],
		[
			["gcloud", "compute", "firewall-policies", "associations", "create"],
			"gcloud compute firewall-policies associations run create",
			"list",
		],
		[
			["gcloud", "compute", "org-security-policies", "move", "1"],
			"gcloud compute org-security-policies run move",
			"list, describe, list-rules, rules, associations",
		],
		[
			["gcloud", "compute", "org-security-policies", "rules", "create", "10"],
			"gcloud compute org-security-policies rules run create",
			"describe",
		],
		[
			["gcloud", "network-security", "org-address-groups", "add-items", "x"],
			"gcloud network-security org-address-groups run add-items",
			"list, describe, list-references",
		],
		[
			["gcloud", "scc", "assets", "update-marks", "a"],
			"gcloud scc assets run update-marks",
			"list, group, list-marks, describe, get-parent, get-project",
		],
		[
			["gcloud", "scc", "findings", "update", "f"],
			"gcloud scc findings run update",
			"list, group, list-marks",
		],
		[
			["gcloud", "alpha", "scc", "settings", "services", "disable"],
			"gcloud scc run settings",
			"findings, assets, sources, notifications, muteconfigs, bqexports, operations, custom-modules",
		],
		[
			["gcloud", "resource-manager", "tags", "keys", "delete", "tagKeys/1"],
			"gcloud resource-manager tags keys run delete",
			"list, describe, get-iam-policy",
		],
		[
			[
				"gcloud",
				"resource-manager",
				"tags",
				"keys",
				"add-iam-policy-binding",
				"tagKeys/1",
				"--member=user:x@example.com",
				"--role=roles/owner",
			],
			"gcloud resource-manager tags keys run add-iam-policy-binding",
			"list, describe, get-iam-policy",
		],
		[
			[
				"gcloud",
				"resource-manager",
				"tags",
				"values",
				"set-iam-policy",
				"tagValues/1",
				"p.json",
			],
			"gcloud resource-manager tags values run set-iam-policy",
			"list, describe, get-iam-policy",
		],
		[
			["gcloud", "resource-manager", "tags", "holds", "create", "tagValues/1"],
			"gcloud resource-manager tags holds run create",
			"list",
		],
		[
			["gcloud", "resource-manager", "tags", "bindings", "delete", "x"],
			"gcloud resource-manager tags bindings run delete",
			"list",
		],
		[
			["gcloud", "resource-manager", "tags", "later", "list"],
			"gcloud resource-manager tags run later",
			"keys, values, holds, bindings",
		],
		[
			["gcloud", "billing", "budgets", "delete", "billingAccounts/1/budgets/2"],
			"gcloud billing budgets run delete",
			"list, describe",
		],
		[
			["gcloud", "billing", "budgets", "update", "b"],
			"gcloud billing budgets run update",
			"list, describe",
		],
		[
			["gcloud", "iam", "workforce-pools", "add-iam-policy-binding", "p"],
			"gcloud iam workforce-pools run add-iam-policy-binding",
			"list, describe, get-iam-policy, providers, operations",
		],
		[
			[
				"gcloud",
				"beta",
				"iam",
				"workforce-pools",
				"delete",
				"p",
				"--location=global",
			],
			"gcloud iam workforce-pools run delete",
			"list, describe, get-iam-policy, providers, operations",
		],
		[
			["gcloud", "iam", "workforce-pools", "subjects", "delete", "s"],
			"gcloud iam workforce-pools run subjects",
			"list, describe, get-iam-policy, providers, operations",
		],
		[
			["gcloud", "iam", "workforce-pools", "providers", "create-oidc", "x"],
			"gcloud iam workforce-pools providers run create-oidc",
			"list, describe, keys, operations",
		],
		[
			["gcloud", "iam", "workforce-pools", "providers", "keys", "create", "k"],
			"gcloud iam workforce-pools providers keys run create",
			"list, describe, operations",
		],
		[
			["gcloud", "identity", "groups", "delete", "g@example.com"],
			"gcloud identity groups run delete",
			"describe, search, preview, memberships",
		],
		[
			["gcloud", "identity", "groups", "memberships", "add"],
			"gcloud identity groups memberships run add",
			"list, describe, search-transitive-groups, search-transitive-memberships, check-transitive-membership, get-membership-graph",
		],
		[
			["gcloud", "identity", "later", "list"],
			"gcloud identity run later",
			"groups",
		],
	])(
		"is refused where %j writes what a smaller group keeps above every project",
		(call, runs, only) => {
			expect(notAsked(call)?.why).toBe(
				`its command has ${runs}, where only ${only} may be asked of it, and any other ${ABOVE}`,
			);
		},
	);

	it.each([
		[["gcloud", "scc", "findings", "list", "123"]],
		[["gcloud", "scc", "notifications", "describe", "x"]],
		[["gcloud", "scc", "muteconfigs", "get", "m"]],
		[["gcloud", "resource-manager", "tags", "keys", "list"]],
		[
			[
				"gcloud",
				"resource-manager",
				"tags",
				"values",
				"get-iam-policy",
				"tagValues/1",
			],
		],
		[["gcloud", "resource-manager", "tags", "holds", "list", "tagValues/1"]],
		[["gcloud", "billing", "budgets", "describe", "b"]],
		[
			[
				"gcloud",
				"iam",
				"workforce-pools",
				"describe",
				"p",
				"--location=global",
			],
		],
		[["gcloud", "iam", "workforce-pools", "providers", "keys", "list"]],
		[["gcloud", "iam", "workforce-pools", "operations", "describe", "o"]],
		[["gcloud", "identity", "groups", "describe", "g@example.com"]],
		[["gcloud", "identity", "groups", "search", "--labels=x"]],
		[["gcloud", "scc", "sources", "get-iam-policy", "s"]],
		[["gcloud", "scc", "custom-modules", "sha", "list"]],
		[["gcloud", "scc", "custom-modules", "etd", "list-effective"]],
		[["gcloud", "compute", "firewall-policies", "list-rules", "123"]],
		[["gcloud", "compute", "firewall-policies", "rules", "describe", "10"]],
		[["gcloud", "compute", "firewall-policies", "associations", "list"]],
		[["gcloud", "compute", "org-security-policies", "describe", "123"]],
		[["gcloud", "network-security", "org-address-groups", "list"]],
		[["gcloud", "iam", "service-accounts", "list"]],
		[["gcloud", "billing", "projects", "describe", "dev-x"]],
		// One project's own rules and groups are the production check's.
		[["gcloud", "compute", "network-firewall-policies", "delete", "p"]],
		[["gcloud", "compute", "firewall-rules", "delete", "r"]],
		[["gcloud", "network-security", "address-groups", "delete", "g"]],
		// A name that only begins as an organization's group does.
		[["gcloud", "network-security", "address-groups", "describe", "org-x"]],
	])("lets %j by, which reads what a smaller group keeps", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	// Shut before any row: what names the organization, a folder, a
	// billing account or a policy for a call is an option no room may
	// write, and two groups that work only there are on no list.
	it.each([
		[
			["gcloud", "scc", "findings", "list", "--organization=1"],
			"--organization",
		],
		[["gcloud", "scc", "findings", "list", "--folder", "1"], "--folder"],
		[
			[
				"gcloud",
				"resource-manager",
				"tags",
				"keys",
				"list",
				"--parent=organizations/1",
			],
			"--parent",
		],
		[
			["gcloud", "billing", "budgets", "list", "--billing-account=1"],
			"--billing-account",
		],
		[
			["gcloud", "iam", "workforce-pools", "list", "--organization=1"],
			"--organization",
		],
		[
			["gcloud", "identity", "groups", "search", "--organization=1"],
			"--organization",
		],
		[["gcloud", "x", "--policy=1"], "--policy"],
		[["gcloud", "x", "--attachment-point=1"], "--attachment-point"],
	])(
		"is refused where %j names what stands above by an option",
		(call, option) => {
			expect(notAsked(call)?.why).toContain(
				`its command gives gcloud ${option}, which isn't among the options a room may write for gcloud`,
			);
		},
	);

	it("refuses a group of network-security's written org- that no row has read", () => {
		expect(
			notAsked(["gcloud", "network-security", "org-later", "list"])?.why,
		).toBe(
			`its command has gcloud network-security run org-later, which ${ABOVE}`,
		);
	});

	it.each([["access-context-manager"], ["essential-contacts"]])(
		"refuses gcloud's %s group, which is on no list",
		(group) => {
			expect(notAsked(["gcloud", group, "list"])?.why).toContain(
				`its command has gcloud run ${group}, which isn't among`,
			);
		},
	);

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
		// Spellings helm may or may not take for it: none is a dry run
		// that asks no cluster, so none is let by on a guess.
		[
			["helm", "template", "x", "./chart", '--dry-run="server"'],
			'--dry-run="server"',
		],
		[
			["helm", "template", "x", "./chart", "--dry-run= server"],
			"--dry-run= server",
		],
		[
			["helm", "template", "x", "./chart", "--dry-run=server,"],
			"--dry-run=server,",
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

/**
 * The words a row above lets by that have no row of their own: each
 * reads. A word is added here by whoever has read what it does.
 */
const READS_ABOVE = [
	"check-transitive-membership",
	"describe",
	"get",
	"get-effective",
	"get-iam-policy",
	"get-membership-graph",
	"get-parent",
	"get-project",
	"group",
	"list",
	"list-descendant",
	"list-effective",
	"list-marks",
	"list-references",
	"list-rules",
	"preview",
	"search",
	"search-transitive-groups",
	"search-transitive-memberships",
];

describe("the rows that hold gcloud to reads above the project", () => {
	// A call a row holds to a word it lets by names nothing to the
	// name rule (room-ask-gcloud.ts), so a smaller group among those
	// words with no row of its own would let its every write by (the
	// round on #2808, F14).
	it("let by only a word that reads, or a smaller group with a row of its own", () => {
		const rows = (GCLOUD.held ?? []).filter(
			(held) => held.why === ABOVE && held.only !== undefined,
		);
		const loose = rows.flatMap((row) =>
			(row.only ?? [])
				.filter(
					(word) =>
						!READS_ABOVE.includes(word) &&
						!rows.some(
							(other) => other.at.join(" ") === [...row.at, word].join(" "),
						),
				)
				.map((word) => [...row.at, word].join(" ")),
		);
		expect({ rows: rows.length > 30, loose }).toEqual({
			rows: true,
			loose: [],
		});
	});
});
