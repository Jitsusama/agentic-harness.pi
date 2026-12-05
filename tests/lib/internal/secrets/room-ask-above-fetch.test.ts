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

/** What a refusal says of a call that asks for another method by `what`, whatever it shows of it. */
function asks(program: string, what: string): RegExp {
	return new RegExp(
		`^its command gives ${program} ${what} that asks for another method \\(.*\\), which a server may go by whatever method is sent; a room's ask names its method where ${program} takes one, and asks for no other$`,
		"s",
	);
}

const NETRC = ["--max-redirect=0", "--no-netrc"];

describe("what a room may have a fetching program send above the project", () => {
	it.each([
		[["curl", "-X", "POST", FOLDER]],
		[["curl", "-XPOST", FOLDER]],
		[["curl", "--request", "DELETE", FOLDER]],
		[["curl", "-X", "patch", FOLDER]],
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
		// `--get` with no data to put in the address: a form is still
		// sent. With data, room-ask-above-get.test.ts holds the words.
		[["curl", "-G", "-F", "a=b", FOLDER]],
	])("is refused where %j sends more than a read to a folder", (call) => {
		expect(notAsked(call)?.why).toBe(sent("curl", FOLDER));
	});

	// Google's calls go by a header or a name in the address that
	// asks for another method than the one sent (HBZALA's measure on
	// #2808), and the production check reads the call as the read it
	// is sent as: so it is refused wherever it is sent (the round on
	// #2808, F17), by each way it reaches the address or the head.
	it.each([
		[["curl", "-H", "X-HTTP-Method-Override: DELETE", FOLDER], "a header"],
		[["curl", "--header", "x-http-method-override:PATCH", FOLDER], "a header"],
		[["curl", "-H", "X-HTTP-Method: DELETE", FOLDER], "a header"],
		[
			["curl", "-X", "POST", "-H", "X-HTTP-Method-Override: PUT", FOLDER],
			"a header",
		],
		[
			["curl", "-H", "x-http-method-override: delete", "https://example.com/x"],
			"a header",
		],
		[
			["wget", ...NETRC, "--header=X-HTTP-Method-Override: DELETE", FOLDER],
			"a header",
		],
		// What --get puts in the address.
		[
			["curl", "-G", "-d", "%24httpMethod=DELETE", FOLDER],
			"data for its address",
		],
		[
			["curl", "--get", "--data", "a=b&X-HTTP-Method-Override=DELETE", FOLDER],
			"data for its address",
		],
		[
			["curl", "-G", "--data-urlencode", "_method=delete", FOLDER],
			"data for its address",
		],
		[
			["curl", "-G", "--data-urlencode", "_method@m.txt", FOLDER],
			"data for its address",
		],
		[
			[
				"curl",
				"-G",
				"-d",
				"$httpHeaders=X-HTTP-Method-Override:DELETE",
				FOLDER,
			],
			"data for its address",
		],
		// The address as written.
		[["curl", `${FOLDER}?$httpMethod=DELETE`], "an address"],
		[["curl", `${FOLDER}?alt=json&X-HTTP-Method-Override=PATCH`], "an address"],
		[["curl", `${FOLDER}?%24httpMethod=DELETE`], "an address"],
		[["curl", `${FOLDER}?_method=delete`], "an address"],
		[["curl", `${FOLDER}?a=1;_method=delete`], "an address"],
		[
			["curl", "-G", "-d", "a=1;_method=delete", FOLDER],
			"data for its address",
		],
		[
			["curl", `${FOLDER}?%24httpHeaders=X-HTTP-Method-Override%3ADELETE`],
			"an address",
		],
		// As written, where curl is told to make nothing of it.
		[["curl", "-g", `${FOLDER}?_method=delete&x={a}`], "an address"],
		[["curl", "-sg", `${FOLDER}?_method=delete`], "an address"],
		// curl puts --json's value in the address too.
		[
			["curl", "-G", "--json", "%24httpMethod=DELETE", FOLDER],
			"data for its address",
		],
		// And joins --json's pieces with nothing between them, so a
		// name may be written over two (the third round on #2808).
		[
			[
				"curl",
				"-G",
				"--json",
				"%24httpMe",
				"--json",
				"thod=DELETE",
				`${RESOURCES}/projects/dev-x`,
			],
			"data for its address",
		],
		[
			[
				"curl",
				"-G",
				"-d",
				"a=1&_met",
				"--json",
				"hod=delete",
				"https://example.com/x",
			],
			"data for its address",
		],
		// And a piece after an & with --json's after it.
		[
			[
				"curl",
				"-G",
				"--data-urlencode",
				"=",
				"-d",
				"_met",
				"--json",
				"hod=delete",
				"https://example.com/x",
			],
			"data for its address",
		],
		[["curl", "-X", "POST", `${FOLDER}?_method=delete`], "an address"],
		// A project's own thing, and another's server.
		[["curl", `${RESOURCES}/projects/dev-x?$httpMethod=DELETE`], "an address"],
		[
			[
				"curl",
				"-H",
				"X-HTTP-Method-Override: DELETE",
				"https://compute.googleapis.com/compute/v1/projects/dev-x/zones/z/instances/i",
			],
			"a header",
		],
		[["curl", "https://example.com/x?_method=delete"], "an address"],
		// httpie and xh: a header, on any line of its word, and what
		// `==` puts in the address.
		[
			[
				"http",
				"GET",
				FOLDER,
				"X-HTTP-Method-Override:DELETE",
				"--ignore-netrc",
			],
			"a header",
		],
		[["xh", "get", FOLDER, "x-http-method;", "--ignore-netrc"], "a header"],
		[["http", "GET", FOLDER, "_method==delete", "--ignore-netrc"], "a word"],
		[["xh", "get", FOLDER, "$httpMethod==DELETE", "--ignore-netrc"], "a word"],
		[
			["http", "POST", FOLDER, "X-HTTP-Method-Override:PUT", "--ignore-netrc"],
			"a header",
		],
	])(
		"refuses %j, which asks for another method than the one it sends",
		(call, what) => {
			expect(notAsked(call)?.why).toMatch(asks(call[0] ?? "", what));
		},
	);

	// A piece is read as if it opened the query too: curl makes
	// nothing of the ones before it in the first three (HBZALA's
	// measure on curl 8.23). No rule knows what each option makes of
	// its value, so the last is refused with them, and the words say
	// when it asks: curl sends it `x_method=1`, which asks for nothing
	// (the fifth round on #2808). The piece shown is the one the name
	// ends in, and where that is not the one that would lead, that is
	// named too.
	it.each([
		[
			["--data-urlencode", "=", "--json", "%24httpMethod=DELETE"],
			"%24httpMethod=DELETE",
			"it",
		],
		[
			["--data-urlencode", "=", "--json", "%24httpMe", "--json", "thod=DELETE"],
			"thod=DELETE",
			"%24httpMe",
		],
		[
			[
				"--data-urlencode",
				"@empty.txt",
				"--data-urlencode",
				"=",
				"--json",
				"_met",
				"--json",
				"hod=delete",
			],
			"hod=delete",
			"_met",
		],
		[["-d", "x", "--json", "_method=1"], "_method=1", "it"],
	])(
		"refuses curl -G %j, whose piece would ask if it led the data",
		(data, ends, led) => {
			const call = ["curl", "-G", ...data, `${RESOURCES}/projects/dev-x`];
			expect(notAsked(call)?.why).toBe(
				`its command gives curl data for its address that asks for another method (${ends}) where curl makes nothing of the data before ${led}, which a server may go by whatever method is sent; a room's ask names its method where curl takes one, and asks for no other`,
			);
		},
	);

	// A refusal shows the piece that completes the name asked for
	// and the = after it, a word of the command's, and not the first
	// letters of the join, which may hold none (the fifth round on
	// #2808).
	it.each([
		[["-d", "a".repeat(80), "-d", "_method=delete"], "_method=delete"],
		[["-d", "a=1&_met", "--json", "hod=delete"], "hod=delete"],
		[["-d", "_method=delete", "-d", "b=2"], "_method=delete"],
		[["-d", "_method", "--json", "=delete"], "=delete"],
	])("says of curl -G %j the piece that asks", (data, piece) => {
		const call = ["curl", "-G", ...data, "https://example.com/x"];
		expect(notAsked(call)?.why).toBe(
			`its command gives curl data for its address that asks for another method (${piece}), which a server may go by whatever method is sent; a room's ask names its method where curl takes one, and asks for no other`,
		);
	});

	it.each([
		[["curl", "-G", "-d", "@query.txt", FOLDER]],
		[["curl", "-G", "--data-binary", "@query.txt", FOLDER]],
	])("refuses %j, whose data for the address is read from a file", (call) => {
		expect(notAsked(call)?.why).toBe(
			"its command gives curl data for its address read from a file (@query.txt), which may ask for another method than the one sent; a room's ask names its method where curl takes one, and asks for no other",
		);
	});

	// A body's field of that name is no header, and a field that
	// names no method asks for none.
	it.each([
		[
			[
				"http",
				"POST",
				`${RESOURCES}/projects/dev-x`,
				"x-http-method:=1",
				"--ignore-netrc",
			],
		],
		[
			[
				"http",
				"POST",
				`${RESOURCES}/projects/dev-x`,
				"note=_method==x",
				"--ignore-netrc",
			],
		],
		// curl reads no file for --data-raw, and encodes what the
		// file it reads for --data-urlencode holds.
		[["curl", "-G", "--data-raw", "@x", `${RESOURCES}/folders`]],
		[["curl", "-G", "--data-urlencode", "@q.txt", `${RESOURCES}/folders`]],
	])("lets %j by, which names no header and no method", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	it("refuses --json's value read from a file for the address", () => {
		const call = ["curl", "-G", "--json", "@q.json", FOLDER];
		expect(notAsked(call)?.why).toBe(
			"its command gives curl data for its address read from a file (@q.json), which may ask for another method than the one sent; a room's ask names its method where curl takes one, and asks for no other",
		);
	});

	it("reads an address sent as written for what stands above", () => {
		const address = `${FOLDER}[]`;
		const call = ["curl", "--globoff", "-X", "POST", address];
		expect(notAsked(call)?.why).toBe(sent("curl", address));
	});

	it.each([
		// A name that only holds one of the names.
		[["curl", "https://example.com/x?my_method=delete"]],
		[["http", "GET", FOLDER, "filter==_method", "--ignore-netrc"]],
		[["curl", "-H", "X-Method-Used: x", "https://example.com/x"]],
		// A name written over two pieces with --json's between
		// them and an & before the last is none.
		[
			[
				"curl",
				"-G",
				"--json",
				"%24httpMe",
				"-d",
				"thod=DELETE",
				"https://example.com/x",
			],
		],
		// curl joins -d's pieces with an &, so a name written over
		// two of them is none.
		[
			[
				"curl",
				"-G",
				"-d",
				"%24httpMe",
				"-d",
				"thod=DELETE",
				"https://example.com/x",
			],
		],
	])("lets %j by, which asks for no other method", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	it.each([
		[ORGANIZATION],
		[BILLING],
		[`${RESOURCES}/folders`],
		[`${RESOURCES}/projects?parent=organizations/1`],
		[`${RESOURCES}/projects?x=1&parent=folders%2F1`],
		// A lone dot is taken out before the address is sent, so it
		// names no project and what follows the path is read.
		[`${RESOURCES}/projects/.?parent=organizations/1`],
		[`${RESOURCES}/projects/%2e?parent=folders/1`],
		[`${RESOURCES}/projects/./?parent=organizations/1`],
		// In the path that is a project's own under `admin/` too:
		// each program sends `admin/v2/projects/`, every project's.
		["https://identitytoolkit.googleapis.com/admin/v2/projects/."],
		["https://identitytoolkit.googleapis.com/admin/v2/projects/./"],
		// A dot before a project's name is taken out and the path is
		// that project's; what follows such a path is read whole and
		// refused, the safe side of a spelling nobody needs.
		[`${RESOURCES}/projects/./dev-x?parent=folders/1`],
		// Read as the server reads it: a letter by its number, any case.
		[`${RESOURCES}/%6frganizations/1:setIamPolicy`],
		[`${RESOURCES}/ORGANIZATIONS/1:setIamPolicy`],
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
		// The same on a front that carries storage's name, which is
		// none of the hosts that keep objects (the round on #2808,
		// F19).
		["https://content-storage.googleapis.com/v3/folders/1"],
		["https://storage.clients6.google.com/v3/folders/1"],
		["https://content-storage.googleapis.com/admin/directory/v1/groups"],
		// A project named only in what follows the path hides no
		// organization named after it.
		[`${RESOURCES}/projects?x=a/projects/y&parent=organizations/1`],
		// As xh sends it, by the web's rules: a backslash for a
		// slash (the round on #2808, F2).
		[`${RESOURCES}\\folders/9`],
		["https://www.googleapis.com/upload\\admin/directory/v1/users/u"],
		// A mark that ends a line is no end of the address. The door
		// refuses an ask that holds one first (room-ask.ts), and the
		// reading stands without it.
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
			"https://compute.googleapis.com/compute/v1/locations/global/firewallPolicies",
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
		[`${RESOURCES}/organizations/1:getIamPolicy/x`],
	])("is refused where curl writes to %s", (address) => {
		expect(notAsked(["curl", "-X", "POST", address])?.why).toContain(
			`and a write there ${ABOVE}`,
		);
	});

	it("refuses a write where one of several addresses stands above", () => {
		const call = ["curl", "-X", "POST", `${RESOURCES}/projects/dev-x`, FOLDER];
		expect(notAsked(call)?.why).toBe(sent("curl", FOLDER));
	});

	it("refuses a write to an address given by --url", () => {
		const call = ["curl", "-X", "POST", "--url", FOLDER];
		expect(notAsked(call)?.why).toBe(sent("curl", FOLDER));
	});

	it.each([
		[["wget", "--max-redirect=0", "--no-netrc", "--method=POST", FOLDER]],
		[["wget", "--max-redirect=0", "--no-netrc", "--post-data={}", FOLDER]],
		[["wget", "--max-redirect=0", "--no-netrc", "--post-file=p.json", FOLDER]],
		[["wget", "--max-redirect=0", "--no-netrc", "--body-data={}", FOLDER]],
		[["wget", "--max-redirect=0", "--no-netrc", "--body-file=p.json", FOLDER]],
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
		[["curl", "-d", "{}", "https://content-googleapis.com/v3/folders/1"]],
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
				"-X",
				"PATCH",
				"https://identitytoolkit.googleapis.com/admin/v2/projects/./dev-x/config",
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
