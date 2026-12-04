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

// ACZWX5's finding of 4 December, measured the same day: Google takes
// a GET for the method its override names.
describe("a call that has Google take another method", () => {
	const project = `${CRM}/v3/projects/acme-prod`;

	it.each([
		["the header", `curl -H "X-HTTP-Method-Override: DELETE" ${project}`],
		[
			"the header in small letters, run on",
			`curl -Hx-http-method-override:delete ${project}`,
		],
		[
			"the header an option holds",
			`curl --header=X-HTTP-Method-Override:DELETE ${project}`,
		],
		["the address", `curl '${project}?$httpMethod=DELETE'`],
		["the address, escaped", `curl '${project}?%24httpMethod=DELETE'`],
		[
			"the address, past another name",
			`curl '${project}?alt=json&$httpMethod=DELETE'`,
		],
		[
			"what -G puts in the address",
			`curl -G -d '$httpMethod=DELETE' ${project}`,
		],
		[
			"wget's header",
			`wget --header="X-HTTP-Method-Override: DELETE" ${project}`,
		],
		["httpie's header", `http GET ${project} X-HTTP-Method-Override:DELETE`],
		["httpie's address", `http GET ${project} '$httpMethod==DELETE'`],
		["xh's header", `xh GET ${project} X-HTTP-Method-Override:DELETE`],
	])("is a delete by %s", (_, command) => {
		expect(judge(command)?.grave).toEqual([said(command)]);
	});

	it.each([
		["a PATCH", `curl -H "X-HTTP-Method-Override: PATCH" ${project}`],
		["a POST", `curl '${project}?$httpMethod=POST'`],
		["wget's PUT", `wget --header="X-HTTP-Method-Override: PUT" ${project}`],
		["httpie's PATCH", `http GET ${project} X-HTTP-Method-Override:PATCH`],
	])("is a change, and no grave one, by %s", (_, command) => {
		const found = judge(command);
		expect(found?.writes).toEqual([said(command)]);
		expect(found?.grave).toEqual([]);
	});

	it("is a delete where one of two overrides names it", () => {
		const command = `curl -H "X-HTTP-Method-Override: PATCH" '${project}?$httpMethod=DELETE'`;
		expect(judge(command)?.grave).toEqual([said(command)]);
	});

	it("is a change where the first of two overrides names a read", () => {
		const command = `curl -H "X-HTTP-Method-Override: GET" '${project}?$httpMethod=PATCH'`;
		const found = judge(command);
		expect(found?.writes).toEqual([said(command)]);
		expect(found?.grave).toEqual([]);
	});

	it.each([
		[
			"an override that names a read",
			`curl -H "X-HTTP-Method-Override: GET" ${project}`,
		],
		[
			"a header Google does not take",
			`curl -H "X-HTTP-Method: DELETE" ${project}`,
		],
		["a name Google does not take", `curl '${project}?_method=DELETE'`],
		["the same name with no $", `curl '${project}?httpMethod=DELETE'`],
		[
			"a POST that reads, overridden to itself",
			`curl -H "X-HTTP-Method-Override: POST" ${project}:getIamPolicy`,
		],
	])("is a read still with %s", (_, command) => {
		expect(judge(command)).toBeNull();
	});

	it("is a change over every project where its address stands there", () => {
		const command = `curl -H "X-HTTP-Method-Override: DELETE" ${CRM}/v3/folders/5`;
		const found = judge(command);
		expect(found?.projects).toEqual(EVERY);
		expect(found?.grave).toEqual([said(command)]);
	});
});

// Found probing ACZWX5's #2808 on 4 December and measured against a
// local listener with curl 8.23: curl makes an address of each item
// of a list or range in it, and -G leaves a form or a file a body.
describe("an address curl makes of a list or a range", () => {
	const projects = `${CRM}/v3/projects`;

	it.each([
		["a list of one", `curl -X DELETE '${projects}/acme-{prod}'`],
		[
			"a list of one inside the name",
			`curl -X DELETE '${projects}/ac{m}e-prod'`,
		],
		["a list of two", `curl -X DELETE '${projects}/{acme-dev,acme-prod}'`],
		["two lists", `curl -X DELETE '${projects}/{acme}-{prod}'`],
		["a range of one letter", `curl -X DELETE '${projects}/acme-pro[d-d]'`],
		["a range of letters", `curl -X DELETE '${projects}/acme-pro[a-z]'`],
		[
			"a range that ends a number",
			`curl -X DELETE '${projects}/11112222333[0-9]'`,
		],
		["a range kept two wide", `curl -X DELETE '${projects}/1111222233[01-99]'`],
		[
			"an option that holds the address",
			`curl -X DELETE --url='${projects}/acme-{prod}'`,
		],
		[
			"an address with no scheme",
			`curl -X DELETE 'cloudresourcemanager.googleapis.com/v3/projects/acme-{prod}'`,
		],
	])("names the production project in %s", (_, command) => {
		const found = judge(command);
		expect(found?.projects).toEqual(["acme-prod"]);
		expect(found?.grave).toEqual([said(command)]);
	});

	it.each([
		[
			"a list that holds no production project",
			`curl -X DELETE '${projects}/acme-{dev,staging}'`,
		],
		["a read of a list that holds one", `curl '${projects}/acme-{prod}'`],
		[
			"braces in a body",
			`curl -X POST -d '{"a":["acme"]}' https://example.com/x`,
		],
		[
			"a range of a thousand elsewhere",
			`curl -X POST 'https://example.com/[1-1000]'`,
		],
	])("asks nothing of %s", (_, command) => {
		expect(judge(command)).toBeNull();
	});

	// Stated in the README: the reading is bounded, and what is past
	// the bound is read as written.
	it.each([
		[
			"a range of more steps than are read",
			`curl -X DELETE '${projects}/11112222[0000-9999]'`,
		],
		[
			"ranges that multiply past what is read",
			`curl -X DELETE '${projects}/111122223[0-9][0-9][0-9]'`,
		],
	])("misses the production project in %s", (_, command) => {
		expect(judge(command)).toBeNull();
	});

	it("reads the last step of a range of more steps than are read", () => {
		const command = `curl -X DELETE '${projects}/11112222[0000-3333]'`;
		expect(judge(command)?.projects).toEqual(["acme-prod"]);
	});

	it("keeps a range's noughts as wide as its first number", () => {
		const command = `curl -X DELETE '${projects}/1111222233[01-09]'`;
		const found = judgeProductionCloud(command, {
			projects: [{ id: "acme-old", number: "111122223305" }],
		});
		expect(found?.projects).toEqual(["acme-old"]);
	});

	it("leaves a list in a word that is no address as written", () => {
		const read = `curl -X POST -d '{"a":1,"b":2}' ${projects}/acme-prod:getIamPolicy`;
		expect(judge(read)).toBeNull();
	});

	it("reads a list in what stands over every project", () => {
		const command = `curl -X DELETE '${CRM}/v3/{folders}/5'`;
		expect(judge(command)?.projects).toEqual(EVERY);
	});

	it("reads a list in the name an override goes by", () => {
		const command = `curl '${projects}/acme-prod?%24http{Method}=DELETE'`;
		expect(judge(command)?.grave).toEqual([said(command)]);
	});
});

describe("a curl call told to send a GET", () => {
	const project = `${CRM}/v3/projects/acme-prod`;

	it.each([
		["a form", `curl -G -F a=b ${project}`],
		["a form's string", `curl --get --form-string a=b ${project}`],
		["a form, its letters run together", `curl -GF a=b ${project}`],
		["a file to send", `curl -G -T notes.txt ${project}`],
		[
			"a file to send, the option in full",
			`curl -G --upload-file notes.txt ${project}`,
		],
		["data, where the GET is taken back", `curl -G -d a=b --no-get ${project}`],
	])("is a change still with %s", (_, command) => {
		expect(judge(command)?.writes).toEqual([said(command)]);
	});

	it.each([
		["data", `curl -G -d a=b ${project}`],
		["JSON", `curl -G --json a ${project}`],
		["data, where the GET is said last", `curl -d a=b --no-get -G ${project}`],
	])("is a read with %s", (_, command) => {
		expect(judge(command)).toBeNull();
	});

	// Stated in the README: an override is looked for in each word alone.
	it("misses an override whose name is split over two words it joins", () => {
		const command = `curl -G --json '%24httpMe' --json 'thod=DELETE' ${project}`;
		expect(judge(command)).toBeNull();
	});

	it("is no read of a read RPC where it sends a file", () => {
		expect(judge(`curl -T notes.txt ${project}:getIamPolicy`)).not.toBeNull();
	});
});
