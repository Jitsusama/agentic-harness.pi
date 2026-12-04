/**
 * A session on another machine has no fetching program write to
 * Google's own call for what stands over every project: the grant
 * gcloud is refused (room-ask-above.test.ts), made by its address
 * (HBZALA's ruling on the round on #2801, F).
 */

import { describe, expect, it } from "vitest";
import { notAsked } from "../../../../lib/internal/secrets/room-ask-programs.ts";

const ABOVE =
	"would change what stands over every project, production among them";

const RESOURCES = "https://cloudresourcemanager.googleapis.com/v3";
const ORGANIZATION = `${RESOURCES}/organizations/123:setIamPolicy`;
const FOLDER = `${RESOURCES}/folders/9`;
const BILLING =
	"https://cloudbilling.googleapis.com/v1/billingAccounts/0X0X0X:setIamPolicy";

/** What a refusal says of a write by curl or wget to `address`. */
function sent(program: string, address: string): string {
	return `its command has ${program} send more than a read to ${address}, and a write there ${ABOVE}; it is read with no method but GET or HEAD and nothing sent`;
}

describe("what a room may have a fetching program send above the project", () => {
	it.each([
		[["curl", "-X", "POST", FOLDER]],
		[["curl", "-XPOST", FOLDER]],
		[["curl", "--request", "DELETE", FOLDER]],
		[["curl", "-X", "patch", FOLDER]],
		[["curl", "-X=PUT", FOLDER]],
		[["curl", "-d", "{}", FOLDER]],
		[["curl", "-d{}", FOLDER]],
		[["curl", FOLDER, "--data", "{}"]],
		[["curl", "--data-raw", "{}", FOLDER]],
		[["curl", "--data-binary", "{}", FOLDER]],
		[["curl", "--data-urlencode", "a=b", FOLDER]],
		[["curl", "--data-ascii", "a=b", FOLDER]],
		[["curl", "--json", "{}", FOLDER]],
		[["curl", "-F", "a=b", FOLDER]],
		[["curl", "--form-string", "a=b", FOLDER]],
		[["curl", "-T", "policy.json", FOLDER]],
		[["curl", "--upload-file", "policy.json", FOLDER]],
		// A body sent by GET is more than a read all the same.
		[["curl", "-X", "GET", "-d", "{}", FOLDER]],
		// `--get` puts data in the address; a form is still sent.
		[["curl", "-G", "-F", "a=b", FOLDER]],
		[["curl", "-G", "-d", "a=b", "-X", "POST", FOLDER]],
		// What --get puts in the address may ask there for another
		// method, by its words or from a file.
		[["curl", "-G", "-d", "%24httpMethod=DELETE", FOLDER]],
		[["curl", "--get", "--data", "a=b&X-HTTP-Method-Override=DELETE", FOLDER]],
		[["curl", "-G", "--data-urlencode", "_method=delete", FOLDER]],
		[["curl", "-G", "--data-urlencode", "_method@m.txt", FOLDER]],
		[["curl", "-G", "-d", "@query.txt", FOLDER]],
		[["curl", "-G", "--data-binary", "@query.txt", FOLDER]],
		// Google takes the method a header names for the one sent.
		[["curl", "-H", "X-HTTP-Method-Override: DELETE", FOLDER]],
		[["curl", "--header", "x-http-method-override:PATCH", FOLDER]],
		[["curl", "-H", "X-HTTP-Method: DELETE", FOLDER]],
	])("is refused where %j sends more than a read to a folder", (call) => {
		expect(notAsked(call)?.why).toBe(sent("curl", FOLDER));
	});

	it.each([
		[ORGANIZATION],
		[BILLING],
		[`${RESOURCES}/folders`],
		[`${RESOURCES}/projects?parent=organizations/1`],
		[`${RESOURCES}/projects?x=1&parent=folders%2F1`],
		// Read as the server reads it: a letter by its number, any case.
		[`${RESOURCES}/%6frganizations/1:setIamPolicy`],
		[`${RESOURCES}/ORGANIZATIONS/1:setIamPolicy`],
		// And in each address curl makes of a list or a range.
		[`${RESOURCES}/{organizations,x}/1:setIamPolicy`],
		[`${RESOURCES}/organization[r-t]/1:setIamPolicy`],
		// The host however it is written.
		["https://CloudResourceManager.GoogleAPIs.com/v3/organizations/1"],
		["https://cloudresourcemanager.googleapis.com./v3/organizations/1"],
		["https://u@cloudresourcemanager.googleapis.com:443/v3/folders/1"],
		// Any of Google's calls, not the resource manager's alone.
		["https://orgpolicy.googleapis.com/v2/organizations/1/policies"],
		["https://iam.googleapis.com/v1/organizations/1/roles"],
		["https://logging.googleapis.com/v2/folders/1/sinks"],
		["https://securitycenter.googleapis.com/v1/organizations/1/sources"],
		[
			"https://iam.googleapis.com/v2/policies/cloudresourcemanager.googleapis.com%2Forganizations%2F1/denypolicies",
		],
		// What gcloud's smaller groups keep there.
		[`${RESOURCES}/tagKeys/1`],
		[`${RESOURCES}/tagValues/1:setIamPolicy`],
		["https://iam.googleapis.com/v1/locations/global/workforcePools/p"],
		["https://accesscontextmanager.googleapis.com/v1/accessPolicies/1"],
		["https://cloudidentity.googleapis.com/v1/groups/1/memberships"],
		["https://admin.googleapis.com/admin/directory/v1/groups"],
		[
			"https://admin.googleapis.com/admin/directory/v1/customer/c/roleassignments",
		],
		// The same call behind another of Google's fronts.
		["https://cloudresourcemanager.clients6.google.com/v3/folders/1"],
		["https://clients6.google.com/v3/organizations/1"],
		["https://content-cloudresourcemanager.googleapis.com/v3/folders/1"],
		["https://content-cloudidentity.googleapis.com/v1/groups/1/memberships"],
		["https://admin.clients6.google.com/admin/directory/v1/groups"],
		// Who may join a group, and what binds a tag to a thing.
		["https://groupssettings.googleapis.com/groups/v1/groups/g@example.com"],
		["https://www.googleapis.com/groups/v1/groups/g@example.com"],
		[`${RESOURCES}/tagBindings`],
		[`${RESOURCES}/tagHolds`],
		// A service whose every write stands above, behind any front.
		["https://cloudidentity.mtls.googleapis.com/v1/groups/x"],
		["https://admin.mtls.googleapis.com/x"],
		["https://cloudidentity.us-central1.rep.googleapis.com/v1/groups/x"],
		["https://cloudidentity-ep.p.googleapis.com/v1/groups/x"],
		["https://content-admin.mtls.googleapis.com/x"],
		["https://admin.clients6.google.com/x"],
		// The same people and groups by Google's older address.
		["https://www.googleapis.com/admin/directory/v1/groups"],
		["https://WWW.googleapis.com//ADMIN/directory/v1/users/u"],
		["https://www.googleapis.com/./admin/directory/v1/groups"],
		["https://www.googleapis.com/%61dmin/reports/v1/x"],
		["https://www.googleapis.com/batch/admin/directory_v1"],
		["https://www.googleapis.com/upload/admin/directory/v1/users/u/photos"],
		["https://content.googleapis.com/admin/directory/v1/groups"],
		["https://content-admin.googleapis.com/admin/directory/v1/groups"],
		["https://googleapis.com/admin/directory/v1/groups"],
		["https://run.googleapis.com/admin/v1/x"],
		// A part of the organization that someone named projects.
		[
			"https://www.googleapis.com/admin/directory/v1/customer/c/orgunits/projects/x",
		],
		// An address that holds a line's end, which curl sends. The
		// door refuses an ask that holds one before this is asked
		// (room-ask.ts); the reading stands without it.
		[`${RESOURCES}/folders/5?x=\n`],
		[`${RESOURCES}/folders/5?x=\u2028`],
		[`${RESOURCES}/folders/5\u2029`],
		["https://admin.googleapis.com/admin/directory/v1/groups\u2028"],
		["https://www.googleapis.com/admin/\u2029directory/v1/groups"],
		// The rules compute keeps for an organization or a folder,
		// which its address names by a number alone.
		[
			"https://compute.googleapis.com/compute/v1/locations/global/firewallPolicies/1",
		],
		[
			"https://compute.googleapis.com/compute/v1/locations/global/firewallPolicies/1/addRule",
		],
		[
			"https://compute.googleapis.com/compute/beta/locations/global/securityPolicies/1/addRule",
		],
		[
			"https://compute.googleapis.com/compute/v1/locations/global/firewallPolicies?parentId=folders/1",
		],
		// As curl sends them: /./ taken out, and // as one.
		[
			"https://compute.googleapis.com/compute/v1/locations/global/./firewallPolicies/1",
		],
		[
			"https://compute.googleapis.com/compute/v1/locations//global/firewallPolicies/1",
		],
		[
			"https://compute.googleapis.com/compute/v1/locations/%2e/global/.//firewallPolicies/1",
		],
		// A read by POST is one only where the path ends in it, and
		// holds nothing no address of Google's does.
		[`${RESOURCES}/organizations/1 :getIamPolicy`],
		[`${RESOURCES}/organizations/1%20:getIamPolicy`],
		[`${RESOURCES}/organizations/1%09:getIamPolicy`],
		[`${RESOURCES}/organizations/1%00:testIamPermissions`],
		[`${RESOURCES}/organizations/1:setIamPolicy?x=:getIamPolicy`],
		[`${RESOURCES}/organizations/1:setIamPolicy#:getIamPolicy`],
		[`${RESOURCES}/organizations/1:setIamPolicy%23:getIamPolicy`],
		[`${RESOURCES}/organizations/1:setIamPolicy%3F:testIamPermissions`],
		[`${RESOURCES}/organizations/1{:getIamPolicy,:setIamPolicy}`],
		[`${RESOURCES}/organizations/1:getIamPolicy/x`],
	])("is refused where curl writes to %s", (address) => {
		expect(notAsked(["curl", "-X", "POST", address])?.why).toContain(
			`and a write there ${ABOVE}`,
		);
	});

	it.each([
		[`${FOLDER}?$httpMethod=DELETE`],
		[`${FOLDER}?alt=json&X-HTTP-Method-Override=PATCH`],
		[`${FOLDER}?%24httpMethod=DELETE`],
		[`${FOLDER}?_method=delete`],
	])(
		"refuses a read of %s, which asks for another method in its address",
		(address) => {
			expect(notAsked(["curl", address])?.why).toContain(
				`and a write there ${ABOVE}`,
			);
		},
	);

	it("refuses a write where one of several addresses stands above", () => {
		const call = ["curl", "-X", "POST", `${RESOURCES}/projects/dev-x`, FOLDER];
		expect(notAsked(call)?.why).toBe(sent("curl", FOLDER));
	});

	it("refuses a write to an address given by --url", () => {
		const call = ["curl", "-X", "POST", "--url", FOLDER];
		expect(notAsked(call)?.why).toBe(sent("curl", FOLDER));
	});

	it("takes an address that makes more than are read for one above", () => {
		const many = `${RESOURCES}/x${"{a,b}".repeat(9)}`;
		expect(notAsked(["curl", "-X", "POST", many])?.why).toContain(
			`and a write there ${ABOVE}`,
		);
	});

	it.each([
		[["wget", "--max-redirect=0", "--no-netrc", "--method=POST", FOLDER]],
		[["wget", "--max-redirect=0", "--no-netrc", "--post-data={}", FOLDER]],
		[["wget", "--max-redirect=0", "--no-netrc", "--post-file=p.json", FOLDER]],
		[["wget", "--max-redirect=0", "--no-netrc", "--body-data={}", FOLDER]],
		[["wget", "--max-redirect=0", "--no-netrc", "--body-file=p.json", FOLDER]],
		[
			[
				"wget",
				"--max-redirect=0",
				"--no-netrc",
				"--header=X-HTTP-Method-Override: DELETE",
				FOLDER,
			],
		],
	])("is refused where %j sends more than a read", (call) => {
		expect(notAsked(call)?.why).toBe(sent("wget", FOLDER));
	});

	// httpie and xh choose POST by themselves where anything is sent,
	// a piped input among it, so only a GET or HEAD written out reads.
	it.each([
		[["http", "POST", FOLDER, "--ignore-netrc"], FOLDER],
		[["http", FOLDER, "a=b", "--ignore-netrc"], FOLDER],
		[["http", FOLDER, "--ignore-netrc"], FOLDER],
		[["xh", "put", FOLDER, "--ignore-netrc"], FOLDER],
		[["http", "OPTIONS", FOLDER, "--ignore-netrc"], FOLDER],
		[
			[
				"http",
				"GET",
				FOLDER,
				"X-HTTP-Method-Override:DELETE",
				"--ignore-netrc",
			],
			FOLDER,
		],
		[
			[
				"https",
				"DELETE",
				"cloudresourcemanager.googleapis.com/v3/folders/9",
				"--ignore-netrc",
			],
			"cloudresourcemanager.googleapis.com/v3/folders/9",
		],
	])("is refused where %j may send more than a read", (call, address) => {
		expect(notAsked(call)?.why).toBe(
			`its command has ${call[0]} send more than a read to ${address}, and a write there ${ABOVE}; it is read with GET or HEAD written before its address`,
		);
	});

	it.each([
		// Google reads who may reach a thing with a POST.
		[["curl", "-X", "POST", `${RESOURCES}/organizations/1:getIamPolicy`]],
		[
			[
				"curl",
				"-d",
				"{}",
				`${RESOURCES}/folders/1:testIamPermissions?alt=json`,
			],
		],
		[
			[
				"curl",
				"-X",
				"POST",
				"https://cloudidentity.googleapis.com/v1/groups/1:getIamPolicy",
			],
		],
		[["curl", "https://admin.googleapis.com/admin/directory/v1/groups"]],
		[["curl", "https://www.googleapis.com/admin/directory/v1/groups"]],
		[
			[
				"curl",
				"-X",
				"POST",
				"https://compute.googleapis.com/compute/v1/locations/global/firewallPolicies/1:getIamPolicy",
			],
		],
		[
			[
				"curl",
				"https://compute.googleapis.com/compute/v1/locations/global/firewallPolicies/1",
			],
		],
		// Another of Google's fronts, read; and a host that only looks one.
		[["curl", "https://cloudresourcemanager.clients6.google.com/v3/folders/1"]],
		[
			[
				"curl",
				"-d",
				"{}",
				"https://clients6.google.com.example.com/v3/folders/1",
			],
		],
		[["curl", "-d", "{}", "https://content-x.example.com/v3/folders/1"]],
		// A method named in the address of a project's own thing.
		[["curl", `${RESOURCES}/projects/dev-x?$httpMethod=DELETE`]],
		// A service whose name only begins the same.
		[["curl", "-d", "{}", "https://administration.googleapis.com/v1/x"]],
		[["curl", "-d", "{}", "https://x.admin.example.com/v1/x"]],
		// What --get puts in the address, asking for nothing.
		[["curl", "-G", "-d", "filter=httpMethod=x", FOLDER]],
		[["curl", "-G", "-d", "x_method=1", FOLDER]],
		// A read of what stands above, however it is written.
		[["curl", FOLDER]],
		[["curl", "-X", "GET", FOLDER]],
		[["curl", "-X", "HEAD", FOLDER]],
		[["curl", "-I", FOLDER]],
		[["curl", "-H", "Accept: application/json", `${RESOURCES}/organizations`]],
		[["curl", "-G", "-d", "pageSize=5", `${RESOURCES}/folders`]],
		[["curl", "--get", "--data-urlencode", "query=x", `${RESOURCES}/folders`]],
		[["wget", "--max-redirect=0", "--no-netrc", FOLDER]],
		[["wget", "--max-redirect=0", "--no-netrc", "--method=GET", FOLDER]],
		// wget's -T is how long it waits, where curl's sends a file.
		[["wget", "--max-redirect=0", "--no-netrc", "-T", "5", FOLDER]],
		[["wget", "--max-redirect=0", "--no-netrc", "-T5", FOLDER]],
		[["wget", "--max-redirect=0", "--no-netrc", "--timeout=5", FOLDER]],
		[["http", "GET", FOLDER, "--ignore-netrc"]],
		[["xh", "head", FOLDER, "--ignore-netrc"]],
		[
			[
				"https",
				"GET",
				"cloudresourcemanager.googleapis.com/v3/folders/9",
				"--ignore-netrc",
			],
		],
		// A write to one project, which the production check judges.
		[["curl", "-X", "POST", `${RESOURCES}/projects/dev-x:setIamPolicy`]],
		[["http", "POST", `${RESOURCES}/projects/dev-x`, "--ignore-netrc"]],
		// What a project keeps under a name that reads the same.
		[
			[
				"curl",
				"-d",
				"{}",
				"https://dataform.googleapis.com/v1/projects/dev-x/locations/l/folders/f",
			],
		],
		// An object's name is whatever a person called it.
		[
			[
				"curl",
				"-T",
				"x.txt",
				"https://storage.googleapis.com/upload/storage/v1/b/x/o/folders%2Fy",
			],
		],
		[
			[
				"curl",
				"-d",
				"{}",
				"https://storage.googleapis.com/storage/v1/b/x/folders",
			],
		],
		// A project's own rules, and what else the older address serves.
		[
			[
				"curl",
				"-X",
				"DELETE",
				"https://compute.googleapis.com/compute/v1/projects/dev-x/global/firewallPolicies/p",
			],
		],
		[["curl", "-d", "{}", "https://www.googleapis.com/administer/x"]],
		[["curl", "-d", "{}", "https://run.googleapis.com/v2/admin/x"]],
		// How a project's people sign in, which names the project.
		[
			[
				"curl",
				"-X",
				"PATCH",
				"https://identitytoolkit.googleapis.com/admin/v2/projects/dev-x/config",
			],
		],
		[
			[
				"curl",
				"-d",
				"{}",
				"https://example.googleapis.com/v1/projects/dev-x/locations/global/firewallPolicies/p",
			],
		],
		[["curl", "-d", "{}", "https://www.googleapis.com/storage/v1/b/x/o"]],
		// A word that holds the name is not the name.
		[["curl", "-d", "{}", "https://run.googleapis.com/v2/myfolders/x"]],
		// Another host's organizations are no part of Google's cloud.
		[["curl", "-X", "POST", "https://example.com/organizations/1"]],
		[["curl", "-X", "POST", "https://api.example.com/v1/folders"]],
		[
			[
				"curl",
				"-X",
				"POST",
				"https://googleapis.com.example.com/v3/organizations/1",
			],
		],
	])("lets %j by, which writes nothing above every project", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});
});
