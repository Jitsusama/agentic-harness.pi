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
const project = `${CRM}/v3/projects/acme-prod`;

// The round on the fourth mend, each measured on curl 8.23.0. A word
// after a long option unknown here was read as an option of its own,
// where curl took it for that option's value and sent the change.
describe("a curl call with a word that may be an option's value", () => {
	it.each([
		["a GET", `curl --output-dir -G -d a=b ${project}`],
		["a GET past a digit", `curl --output-dir -4G -d a=b ${project}`],
		["a GET in full", `curl --output-dir --get -d a=b ${project}`],
		["a GET to expand", `curl -d a=b --stderr --expand-get ${project}`],
		["a HEAD", `curl --stderr -I -d a=b ${project}`],
		[
			"a letter that would hold the method",
			`curl --stderr -4o -X PATCH ${project}`,
		],
		[
			"an option that would hold the method",
			`curl --stderr --output -X PATCH ${project}`,
		],
		["a letter that would hold a GET", `curl --stderr -o -G -d a=b ${project}`],
		[
			"an option that would hold a GET",
			`curl --stderr --output -G -d a=b ${project}`,
		],
		["the end of options", `curl --stderr -- -X PATCH ${project}`],
		[
			"a method after an option that holds its value by `=`",
			`curl --output=out -X PATCH ${project}`,
		],
		[
			"a GET, the option before it written with a dot",
			`curl --proxy1.0 -G -d a=b ${project}`,
		],
	])("is a change still with %s", (_, command) => {
		expect(judge(command)?.writes).toEqual([said(command)]);
	});

	it.each([
		[
			"a GET after an option known to stand alone",
			`curl --silent -G -d a=b ${project}`,
		],
		[
			"a GET past the value of an option unknown here",
			`curl --stderr err -G -d a=b ${project}`,
		],
		[
			"a letter that holds the word after it",
			`curl -4o out -X POST ${project}:getIamPolicy`,
		],
		[
			"an option that holds the word after it",
			`curl --output out -X POST ${project}:getIamPolicy`,
		],
	])("is a read still with %s", (_, command) => {
		expect(judge(command)).toBeNull();
	});
});

// Measured as well: curl ends its options at `--`, and drops what a
// run of letters holds past a `:`, the next call's mark.
describe("a curl call whose options end before its words do", () => {
	it.each([
		["a GET past the end of options", `curl -d a=b ${project} -- -G`],
		[
			"an address past the end of options",
			`curl -X POST ${project}:getIamPolicy -- ${project}`,
		],
		[
			"a letter past a colon that would hold the method",
			`curl https://example.com/ -s:o -X PATCH ${project}`,
		],
	])("is a change still with %s", (_, command) => {
		expect(judge(command)?.writes).toEqual([said(command)]);
	});

	// Unread on main as well: `.` took no line's end, so the word was no option.
	it("is a change with data its option holds past a line's end", () => {
		const command = `curl '--data=a\nb' ${project}`;
		expect(judge(command)?.writes).toEqual([said(command)]);
	});

	it("is a read with a method past a colon, which curl drops", () => {
		expect(judge(`curl https://example.com/ -s:X PATCH ${project}`)).toBeNull();
	});

	it.each(["-4XDELETE", "-#XDELETE", "-s4XDELETE"])(
		"is a grave change with a DELETE run on as %s",
		(run) => {
			const command = `curl ${run} ${project}`;
			expect(judge(command)?.grave).toEqual([said(command)]);
		},
	);
});

// Measured as well: a `{{x}}` no variable fills is sent as nothing,
// so `/fol{{x}}ders/5` asks for `/folders/5`.
describe("a curl call told to fill a word in", () => {
	it.each([
		["an address", `curl -X DELETE --expand-url '${CRM}/v3/fol{{x}}ders/5'`],
		[
			"an address its option holds",
			`curl -X DELETE '--expand-url=${CRM}/v3/fol{{x}}ders/5'`,
		],
		[
			"a method",
			`curl --variable m=DELETE --expand-request '{{m}}' ${project}`,
		],
		[
			"a header, which may name a host",
			`curl --expand-header '{{h}}' https://example.com/`,
		],
	])("is held to change every production project with %s", (_, command) => {
		expect(judge(command)).toMatchObject({
			projects: EVERY,
			grave: [said(command)],
		});
	});

	it.each([
		["a word with nothing to fill in", `curl --expand-url ${project}`],
		[
			"an address filled in past a host that is none of Google's",
			"curl --expand-url 'https://example.com/{{p}}'",
		],
		[
			"a `{{` in a word it isn't told to",
			`curl -G --data 'q={{x}}' ${project}`,
		],
		[
			"a header to expand, at a read RPC",
			`curl -X POST --expand-header 'A: b' ${project}:getIamPolicy`,
		],
	])("is a read with %s", (_, command) => {
		expect(judge(command)).toBeNull();
	});

	it("is a change with a file to send, the option to expand", () => {
		const command = `curl --expand-upload-file f ${project}:getIamPolicy`;
		expect(judge(command)?.writes).toEqual([said(command)]);
	});
});

// wget sends the last method said (measured on 1.25.0, the round on
// #2820), and the first alone was read.
describe("a wget call that says its method more than once", () => {
	it.each([
		["after a read", `wget --method=GET --method=DELETE ${project}`],
		["before a read", `wget --method DELETE --method=GET ${project}`],
	])("is a grave change with a DELETE %s", (_, command) => {
		expect(judge(command)?.grave).toEqual([said(command)]);
	});

	it("is a read where each is one", () => {
		expect(judge(`wget --method=GET --method HEAD ${project}`)).toBeNull();
	});
});
