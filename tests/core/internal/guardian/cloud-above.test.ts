import { describe, expect, it } from "vitest";
import { judgeProductionCloud } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// Made-up projects: which projects are production is the person's to
// say, in their own settings, never in this package.
const PROJECTS = [
	{ id: "acme-prod", number: "111122223333" },
	{ id: "acme-payments", number: "444455556666" },
];
const EVERY = ["acme-prod", "acme-payments"];

/** A change as the guard keeps it: its words, without their quotes. */
const said = (command: string) => command.replace(/["']/g, "");

const judge = (command: string) =>
	judgeProductionCloud(command, { projects: PROJECTS });

const CRM = "https://cloudresourcemanager.googleapis.com";

describe("a gcloud change over every project", () => {
	it.each([
		"gcloud organizations add-iam-policy-binding 123 --member=user:a@b.c --role=roles/owner",
		"gcloud resource-manager folders delete 5",
		"gcloud beta resource-manager folders move 5 --organization=1",
		"gcloud alpha resource-manager folders delete 5",
		"gcloud access-context-manager perimeters update p --policy=1",
		"gcloud billing accounts add-iam-policy-binding 0X0X --member=user:a@b.c --role=roles/billing.admin",
		"gcloud billing budgets create --billing-account=0X0X --display-name=b",
		"gcloud identity groups memberships add --group-email=g@x.com --member-email=a@b.c",
		"gcloud iam workforce-pools create p --location=global",
		"gcloud compute firewall-policies rules create 10 --firewall-policy=5 --action=allow",
		"gcloud compute org-security-policies create --display-name=p",
	])("is one of each production project's, by its group: `%s`", (command) => {
		const found = judge(command);
		expect(found?.projects).toEqual(EVERY);
		expect(found?.grave).toEqual([said(command)]);
	});

	it.each([
		[
			"--organization",
			"gcloud logging sinks create s storage.googleapis.com/b --organization=1",
		],
		[
			"--folder and its word",
			"gcloud logging sinks create s storage.googleapis.com/b --folder 5",
		],
		[
			"--billing-account",
			"gcloud asset feeds create f --billing-account=0X0X --pubsub-topic=t",
		],
		[
			"an organization's role",
			"gcloud iam roles create r --organization=1 --file=r.yaml",
		],
		[
			"a thing's name",
			"gcloud network-security security-profiles update organizations/1/locations/global/securityProfiles/p",
		],
		[
			"a folder's address",
			"gcloud kms keys update k --location=l --keyring=r //cloudresourcemanager.googleapis.com/folders/5",
		],
		[
			"a name an option holds",
			"gcloud asset feeds create f --pubsub-topic=t --parent=folders/5",
		],
		[
			"one name of a list",
			"gcloud asset feeds create f --pubsub-topic=t --scopes=projects/acme-dev,organizations/1",
		],
	])("is one by %s", (_, command) => {
		const found = judge(command);
		expect(found?.projects).toEqual(EVERY);
		expect(found?.grave).toEqual([said(command)]);
	});

	it.each([
		[
			"Security Command Center's",
			"gcloud scc muteconfigs create m --organization=1 --filter=x",
		],
		[
			"Security Command Center's, naming nothing",
			"gcloud scc muteconfigs create m --filter=x",
		],
		[
			"a tag's, by its key",
			"gcloud resource-manager tags keys update tagKeys/123 --description=d",
		],
		[
			"a tag's, kept by an organization",
			"gcloud resource-manager tags keys create env --parent=organizations/1",
		],
	])("is one where the group may be: %s", (_, command) => {
		expect(judge(command)?.grave).toEqual([said(command)]);
	});

	it.each([
		[
			"Security Command Center's, in a project",
			"gcloud scc muteconfigs create m --project=acme-dev --filter=x",
		],
		[
			"the same, the project a word of its own",
			"gcloud scc muteconfigs create m --project acme-dev --filter=x",
		],
		[
			"a tag's key, kept by a project",
			"gcloud resource-manager tags keys create env --parent=projects/acme-dev",
		],
		[
			"a tag bound to a project's machine",
			"gcloud resource-manager tags bindings create --tag-value=tagValues/1 --parent=//compute.googleapis.com/projects/acme-dev/zones/z/instances/1",
		],
	])("is none where the call says one project keeps it: %s", (_, command) => {
		expect(judge(command)).toBeNull();
	});

	it.each([
		["a read of an organization", "gcloud organizations get-iam-policy 123"],
		["a read by its option", "gcloud logging sinks list --organization=1"],
		[
			"a project made in a folder",
			"gcloud projects create acme-new --folder=5",
		],
		[
			"a project made in an organization",
			"gcloud projects create acme-new --organization 1",
		],
		[
			"a project's bill",
			"gcloud billing projects link acme-dev --billing-account=0X0X",
		],
		[
			"the same, the account named in full in a word of its own",
			"gcloud billing projects link acme-dev --billing-account billingAccounts/0X0X",
		],
		[
			"an organization's role, granted on a project",
			"gcloud projects add-iam-policy-binding acme-dev --member=user:a@b.c --role=organizations/1/roles/r",
		],
		[
			"the same, the role a word of its own",
			"gcloud projects add-iam-policy-binding acme-dev --member=user:a@b.c --role organizations/1/roles/r",
		],
		["a bucket's folder", "gcloud storage rm gs://bucket/folders/1"],
		["a folder of the machine's", "gcloud storage cp folders/app gs://bucket/"],
		[
			"a folder named with no number",
			"gcloud storage cp folders/app/1 gs://bucket/",
		],
		[
			"a project's own rules",
			"gcloud compute network-firewall-policies delete p --global",
		],
		[
			"an option with nothing in it",
			"gcloud logging sinks create s storage.googleapis.com/b --folder=",
		],
		[
			"a project's own change",
			"gcloud compute instances delete vm --project=acme-dev --zone=z",
		],
	])("is none: %s", (_, command) => {
		expect(judge(command)).toBeNull();
	});

	// The room's door knows each for a read (room-ask-gcloud.ts);
	// the gate's verbs alone would take them for changes.
	it.each([
		"gcloud scc findings group organizations/1 --filter=x",
		"gcloud beta scc assets group folders/5",
		"gcloud identity groups search --organization=1 --labels=l",
		"gcloud identity groups preview --customer=c --query=q",
		"gcloud identity groups memberships check-transitive-membership --group-email=g@x.com --member-email=a@b.c",
		"gcloud iam workforce-pools providers keys operations describe o --location=global",
	])("is none where the call only reads there: `%s`", (command) => {
		expect(judge(command)).toBeNull();
	});

	it.each([
		"gcloud scc findings update-marks organizations/1/sources/2/findings/3 --security-marks=a=b",
		"gcloud identity groups delete search",
		"gcloud scc sources group organizations/1",
	])(
		"is one still where a word beside such a read is none: `%s`",
		(command) => {
			expect(judge(command)?.projects).toEqual(EVERY);
		},
	);

	it("keeps the project a call names first among those it reaches", () => {
		const found = judge(
			"gcloud logging sinks create s x --organization=1 --project=acme-payments",
		);
		expect(found?.projects).toEqual(["acme-payments", "acme-prod"]);
	});
});

describe("a fetched change over every project", () => {
	it.each([
		["a folder", `curl -X DELETE ${CRM}/v3/folders/5`],
		[
			"an organization's policy",
			`curl -X POST -d @p.json ${CRM}/v3/organizations/1:setIamPolicy`,
		],
		[
			"a billing account",
			"curl -X PATCH -d @b.json https://cloudbilling.googleapis.com/v1/billingAccounts/0X0X",
		],
		["a tag's binding", `curl -X DELETE ${CRM}/v3/tagBindings/x`],
		[
			"an access policy",
			"curl -X DELETE https://accesscontextmanager.googleapis.com/v1/accessPolicies/1",
		],
		[
			"a name in what follows the path",
			`curl -X POST -d @p.json '${CRM}/v3/projects?parent=organizations/1'`,
		],
		[
			"the organization's groups",
			"curl -X POST -d @g.json https://cloudidentity.googleapis.com/v1/groups",
		],
		[
			"the same behind its mtls name",
			"curl -X POST -d @g.json https://cloudidentity.mtls.googleapis.com/v1/groups",
		],
		[
			"the organization's people",
			"curl -X DELETE https://admin.googleapis.com/admin/directory/v1/users/a@b.c",
		],
		[
			"the same by their path",
			"curl -X DELETE https://www.googleapis.com/admin/directory/v1/users/a@b.c",
		],
		[
			"the same past a batch's part",
			"curl -X POST -d @b https://www.googleapis.com/batch/admin/directory/v1",
		],
		[
			"who may join a group",
			"curl -X PATCH -d @g https://www.googleapis.com/groups/v1/groups/g@x.com",
		],
		[
			"an organization's rules, named by a number",
			"curl -X DELETE https://compute.googleapis.com/compute/v1/locations/global/firewallPolicies/5",
		],
		[
			"a host that begins content-",
			"curl -X DELETE https://content-cloudresourcemanager.googleapis.com/v3/folders/5",
		],
		[
			"a host behind clients6",
			"curl -X DELETE https://cloudresourcemanager.clients6.google.com/v3/folders/5",
		],
		["a name written with an escape", `curl -X DELETE ${CRM}/v3/%66olders/5`],
		["a path that walks back", `curl -X DELETE ${CRM}/v3/x/../folders/5`],
		["a name in curl's braces", `curl -X DELETE '${CRM}/v3/{folders}/5'`],
		[
			"a host in curl's list",
			"curl -X POST -d @g.json 'https://{cloudidentity,example}.googleapis.com/v1/groups'",
		],
		[
			"an address with no scheme",
			"curl -X DELETE cloudresourcemanager.googleapis.com/v3/folders/5",
		],
		["an address an option holds", `curl -X DELETE --url=${CRM}/v3/folders/5`],
		[
			"a host a header names",
			`curl -X DELETE -H "Host: cloudresourcemanager.googleapis.com" https://www.google.com/v3/folders/5`,
		],
		["wget", `wget --method=DELETE ${CRM}/v3/folders/5`],
		["httpie", `http DELETE ${CRM}/v3/folders/5`],
		["xh", `xh DELETE ${CRM}/v3/folders/5`],
	])("is one of each production project's: %s", (_, command) => {
		const found = judge(command);
		expect(found?.projects).toEqual(EVERY);
		expect(found?.grave).toEqual([said(command)]);
	});

	it.each([
		["a read", `curl ${CRM}/v3/folders/5`],
		[
			"a read that goes as a POST",
			`curl -X POST ${CRM}/v3/organizations/1:getIamPolicy`,
		],
		[
			"a project that is none of production's",
			`curl -X DELETE ${CRM}/v3/projects/acme-dev`,
		],
		[
			"a project's own rules",
			"curl -X DELETE https://compute.googleapis.com/compute/v1/projects/acme-dev/global/firewallPolicies/p",
		],
		[
			"rules of that name a project keeps",
			"curl -X DELETE https://compute.googleapis.com/compute/v1/projects/acme-dev/locations/global/firewallPolicies/p",
		],
		[
			"a folder a project keeps",
			"curl -X DELETE https://dataform.googleapis.com/v1/projects/acme-dev/locations/l/repositories/r/folders/5",
		],
		[
			"an object called a folder",
			"curl -X DELETE https://storage.googleapis.com/storage/v1/b/x/o/folders%2F5",
		],
		[
			"how a project's people sign in",
			"curl -X PATCH -d @c https://identitytoolkit.googleapis.com/admin/v2/projects/acme-dev/config",
		],
		[
			"a word of a body",
			`curl -X POST -d '{"folders":1}' https://run.googleapis.com/v2/projects/acme-dev/locations/l/services`,
		],
		[
			"a host that is none of Google's calls'",
			"curl -X DELETE https://example.com/v3/folders/5",
		],
		[
			"the same path with no header naming a host",
			"curl -X DELETE https://www.google.com/v3/folders/5",
		],
	])("is none: %s", (_, command) => {
		expect(judge(command)).toBeNull();
	});
});
