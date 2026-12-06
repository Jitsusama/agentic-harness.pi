import { describe, expect, it } from "vitest";
import {
	curlFilled,
	isCurlUnread,
} from "../../../../lib/core/internal/guardian/cloud-http.ts";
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

/**
 * The limit of a case whose only clock is its limit, in milliseconds:
 * the runner's own, said here so that changing the runner's can't
 * loosen it.
 */
const COST_LIMIT_MS = 5_000;

// The round on the fourth mend, each measured on curl 8.23.0. A word
// after a long option that holds one was read as an option of its
// own, where curl took it for that option's value and sent the change.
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
			"a GET past the value an option holds",
			`curl --stderr err -G -d a=b ${project}`,
		],
	])("is a read still with %s", (_, command) => {
		expect(judge(command)).toBeNull();
	});

	// Asked about before curl's own list was read, and a read by it:
	// each holds a word curl takes for the value of the option before
	// it, or an option the list has standing alone.
	it.each([
		[
			"a GET past a letter an option holds",
			`curl --stderr -o -G -d a=b ${project}`,
		],
		[
			"a GET past an option an option holds",
			`curl --stderr --output -G -d a=b ${project}`,
		],
		[
			"a GET past an option curl's list has standing alone",
			`curl --tcp-nodelay -G -d q=1 ${project}`,
		],
		[
			"a read RPC past a number an option holds",
			`curl --max-filesize 100 -X POST -d '{}' ${project}:getIamPolicy`,
		],
		[
			"an option curl's help leaves out and curl takes",
			`curl --include ${project}`,
		],
		["a GET said in full", `curl --get -d q=1 ${project}`],
		// Written `%0A` in the address; `--data` so is no read
		// (cloud-curl.test.ts).
		[
			"a GET of data its option holds past a line's end",
			`curl -G '--data-urlencode=a\nb' ${project}`,
		],
		["a GET past a `#`", `curl -# -G -d q=1 ${project}`],
		[
			"a letter that holds the word after it",
			`curl -4o out -X POST ${project}:getIamPolicy`,
		],
		[
			"an option that holds the word after it",
			`curl --output out -X POST ${project}:getIamPolicy`,
		],
	])("is a read by curl's own list with %s", (_, command) => {
		expect(judge(command)).toBeNull();
	});
});

// Each transfer of a call is read by itself, as curl 8.23.0 sent
// them to a listener: what one says of its method, its body or `-G`
// is that one's alone, and `--next`, a `--next=` with anything
// after it and `-:` each part one from the next.
describe("a curl call that makes several transfers", () => {
	it.each([
		[
			"a body past a transfer `-G` makes a query of",
			`curl -G -d q=1 ${project} --next -d '{}' ${project}`,
		],
		[
			"a body before a transfer `-G` makes a query of",
			`curl -d '{}' ${project} --next -G -d q=1 ${project}`,
		],
		["a body past a HEAD", `curl -I ${project} --next -d '{}' ${project}`],
		[
			"a body past a query's transfer, parted by a colon",
			`curl -G -d q=1 ${project} -: -d '{}' ${project}`,
		],
		[
			"a body past a query's transfer, parted by a `--next=`",
			`curl -G -d q=1 ${project} --next=x -d '{}' ${project}`,
		],
		[
			"a POST of a read RPC and a body sent elsewhere",
			`curl -d '{}' ${project}:getIamPolicy --next -d '{}' ${project}`,
		],
	])("is a change with %s", (_, command) => {
		expect(judge(command)?.writes).toEqual([said(command)]);
	});

	it.each([
		[
			"a POST of a read RPC and a GET of another address",
			`curl -d '{}' ${project}:getIamPolicy --next ${project}`,
		],
		[
			"a query made in each",
			`curl -G -d a=1 ${project} --next -G -d b=2 ${project}`,
		],
	])("is a read with %s", (_, command) => {
		expect(judge(command)).toBeNull();
	});

	it.each([
		["the first", `curl '[1-100][1-100]' --next -d '{}' ${project}`],
		["the last", `curl -d '{}' ${project} --next '[1-100][1-100]'`],
	])(
		"is held to every project with ranges past what is read in %s",
		(_, command) => {
			expect(judge(command)).toMatchObject({
				projects: EVERY,
				grave: [said(command)],
			});
		},
	);
});

// A curl other than 8.23 may take such a name for an option cut
// short, or for one that holds the word after it; a file of options
// is read by curl alone.
describe("a curl call with an option curl 8.23 doesn't have", () => {
	it.each([
		["a GET", `curl --no-such-option ${project}`],
		["a name cut short", `curl --sile ${project}`],
		["a body's name cut short", `curl --js '{}' ${project}`],
		["a file's name cut short", `curl --upload-fil f ${project}`],
		["a letter", `curl -W ${project}`],
		["a letter in a run", `curl -sW ${project}`],
		["a file of options", `curl -K options ${project}`],
		["a file of options, said in full", `curl --config=options ${project}`],
		[
			"an option that stands alone told to expand",
			`curl --expand-silent ${project}`,
		],
	])("is a change with %s", (_, command) => {
		expect(judge(command)?.writes).toEqual([said(command)]);
	});

	// The word after such an option is read as a word of its own, and
	// so is the one after an option that then holds none for sure: a
	// word curl would spread past what is read stays an address.
	it.each([
		["a letter", "--no-such-option -o"],
		["an option", "--no-such-option --output"],
		["an option past an option", "--no-such-option --output --stderr"],
		["an option past a letter", "--no-such-option -o --stderr"],
	])("is held to every project with ranges that %s may hold", (_, options) => {
		const command = `curl ${options} '[1-100][1-100]' ${project}`;
		expect(judge(command)).toMatchObject({
			projects: EVERY,
			grave: [said(command)],
		});
	});

	it("is a read with ranges an option curl has holds", () => {
		expect(judge(`curl --silent -o '[1-100][1-100]' ${project}`)).toBeNull();
	});
});

// curl asks for the path `--request-target` gives in the address's
// place, so a POST reads only where that path is a read RPC's too.
describe("a curl call told the path to ask for", () => {
	const target = "/v3/projects/acme-prod";

	it("is a change with a POST of a path that is no read RPC's", () => {
		const command = `curl -d '{}' --request-target ${target}:undelete ${project}:getIamPolicy`;
		expect(judge(command)?.writes).toEqual([said(command)]);
	});

	it("is a read with a POST of a read RPC's path", () => {
		const command = `curl -d '{}' --request-target=${target}:getIamPolicy ${project}:getIamPolicy`;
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

	// Main asked of each; curl 8.23 sent a GET, the words read as
	// addresses or as the value of the option before them.
	it.each([
		["a method past the end of options", `curl -- -X POST ${project}`],
		["a file to send past the end of options", `curl ${project} -- -T f`],
		[
			"a body's option taken by an option to expand",
			`curl --expand-output -d a=b ${project}`,
		],
		[
			"a method's option taken by an address to expand",
			`curl --expand-url -X POST ${project}`,
		],
		[
			"a method's option taken by a header to expand",
			`curl --expand-header -X DELETE ${project}`,
		],
	])("is a read with %s", (_, command) => {
		expect(judge(command)).toBeNull();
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
		// The round on the fifth mend, each measured on curl 8.23.0: a
		// line break in what fills a header adds a header of its own.
		[
			"a token in a header",
			"curl --expand-header 'Authorization: Bearer {{T}}' https://api.github.com/user",
		],
		[
			"a name to sign in by, which may end the host",
			"curl -X DELETE --expand-url 'https://{{x}}@example.com/'",
		],
		[
			"an address past an option that stands alone",
			"curl -X DELETE --form-escape --expand-url 'https://{{h}}/v3/folders/5'",
		],
		// The round on the sixth mend, each measured on curl 8.23.0. An
		// address is one by the option that holds it, however it opens.
		[
			"an address that opens as an option holding a body does",
			"curl -X DELETE --expand-url '--expand-json{{X}}'",
		],
		[
			"an address that opens so, its host past a `=`",
			"curl -X DELETE --expand-url '--expand-data=https://{{h}}/v3/folders/5'",
		],
		// curl fills the address in, then spreads its list.
		[
			"an address filled in past a list in its host",
			"curl -X DELETE --expand-url 'https://{x,cloudresourcemanager.googleapis}.com/v3/folders/5?{{e}}'",
		],
		[
			"a header filled in past a `/`",
			"curl --expand-header 'Accept: application/json{{x}}' https://example.com/",
		],
		// A body may name any project, whichever its address names.
		[
			"a body at a host of Google's that names a project of no production",
			`curl --expand-json 'query={{sql}}' https://bigquery.googleapis.com/bigquery/v2/projects/dev-x/queries`,
		],
		[
			"a body at a host of Google's an option holds",
			"curl --expand-json '{{b}}' --url=https://logging.googleapis.com/v2/entries:write",
		],
		[
			"a body at a host of Google's a list makes",
			"curl --expand-json '{{b}}' 'https://{logging,example}.googleapis.com/v2/entries:write'",
		],
		[
			"a query under -G beside a file to send",
			"curl -G --expand-data 'project={{p}}' -T b.json https://storage.googleapis.com/storage/v1/b",
		],
		[
			"a query under -G at a production project",
			`curl -G --expand-data 'a=/&$httpMethod={{m}}' ${project}`,
		],
		[
			"a body at a read RPC",
			`curl --expand-json '{{b}}' ${project}:getIamPolicy`,
		],
		["a body its option holds", `curl '--expand-data={{b}}' ${project}`],
		// The round on the seventh mend, each measured on curl 8.23.0: a
		// fill may shut a list, so a host that opens one may be any.
		[
			"an address whose host opens a list its fill shuts",
			"curl --variable %E -X DELETE --expand-url 'https://{example.com/a,{{E}}'",
		],
		[
			"an address whose fill shuts a list past the one in its host",
			"curl -X DELETE --variable 'e=}' --expand-url 'https://{x,cloudresourcemanager.googleapis}.com/v3/folders/5?{a{{e}}'",
		],
		[
			"an address filled in past a range in its host",
			"curl -X DELETE --expand-url 'https://cloudresourcemanager.googleapis.co[m-m]/v3/folders/5?{{e}}'",
		],
		// Kept, each asked about for no cause: the text before the path
		// is looked at as written, a backslash and a host's zone unread.
		[
			"an address with a brace behind a backslash before its path",
			"curl -X DELETE --expand-url 'https://ex\\{ample.com/{{p}}'",
		],
		[
			"an address at a host by its numbers whose zone holds a dash",
			"curl -X DELETE --expand-url 'http://[fe80::1%25br-lan]:8080/items/{{x}}'",
		],
		[
			"such an address spread past what is read, nothing filled in",
			"curl -X DELETE 'http://[fe80::1%25br-lan]:8080/items/[1-65]'",
		],
		[
			"a body and a header",
			"curl --expand-json '{{b}}' --expand-header 'X-A: {{h}}' https://example.com/x",
		],
		[
			"a body, and an address before its path",
			"curl --expand-json '{{b}}' --expand-url 'https://{{h}}/v3/folders/5'",
		],
		[
			"an address at a host by its numbers, a header naming Google's",
			"curl -X DELETE --expand-url 'https://10.0.0.1/x/{{n}}' -H 'Host: compute.googleapis.com'",
		],
		[
			"such an address, the header held by its option to expand",
			"curl -X DELETE '--expand-header=Host: compute.googleapis.com' --expand-url 'https://10.0.0.1/x/{{n}}'",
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

	it.each([
		["a body", "curl --expand-data 'q={{x}}' https://example.com/"],
		["a JSON body", "curl --expand-json '{{b}}' https://example.com/x"],
		["a form", "curl --expand-form 'a={{b}}' https://example.com/x"],
		[
			"a form's text",
			"curl --expand-form-string 'a={{b}}' https://example.com/x",
		],
		[
			"an address, past its host",
			"curl --expand-url 'https://example.com/{{p}}'",
		],
		[
			"an address past a host in brackets, by its numbers",
			"curl -X DELETE --expand-url 'http://[::1]:8080/items/{{x}}'",
		],
		[
			"an address whose fill shuts a list past its host",
			"curl -X DELETE --variable 'e=b}' --expand-url 'https://example.com/{a,{{e}}'",
		],
	])(
		"is none of production's with %s filled in at a host that is none of Google's",
		(_, command) => {
			expect(judge(command)).toBeNull();
		},
	);

	it.each([
		[
			"an address filled in at a host that is none of Google's",
			"curl --expand-url 'https://example.com/{{p}}' -H 'X-Note: acme-prod'",
		],
		[
			"a body filled in at such a host",
			"curl --expand-data 'q={{x}}' https://example.com/ -H 'X-Note: acme-prod'",
		],
		[
			"an address filled in at such a host, beside one of Google's as written",
			`curl -X DELETE --expand-url 'https://example.com/{{p}}' ${project}`,
		],
	])(
		"is a grave change to the one project another word names with %s",
		(_, command) => {
			const judged = judge(command);
			expect(judged?.projects).toEqual(["acme-prod"]);
			expect(judged?.grave).toEqual([said(command)]);
		},
	);

	it("is a grave change with a DELETE its option to expand holds", () => {
		const command = `curl --expand-request=DELETE ${project}`;
		expect(judge(command)?.grave).toEqual([said(command)]);
	});

	it("is a change with a file to send, the option to expand", () => {
		const command = `curl --expand-upload-file f ${project}:getIamPolicy`;
		expect(judge(command)?.writes).toEqual([said(command)]);
	});

	// curl 8.23.0 sent `Host: h.example` so written.
	it("is a grave change above every project by a Host header its option to expand holds", () => {
		const command =
			"curl -X DELETE '--expand-header=Host: cloudresourcemanager.googleapis.com' https://10.0.0.1/v3/folders/5";
		expect(judge(command)).toMatchObject({
			projects: EVERY,
			grave: [said(command)],
		});
	});

	it("says what it fills in by the option that holds it, never its spelling", () => {
		expect(curlFilled(["--expand-url", "--expand-data={{X}}"])).toEqual({
			addresses: ["--expand-data={{X}}"],
			options: [],
		});
		expect(
			curlFilled(["--expand-json", "{{b}}", "--expand-header=A: {{h}}"]),
		).toEqual({ addresses: [], options: ["json", "header"] });
	});

	it.each<[string, string[]]>([
		["an address filled in", ["--expand-url=https://example.com/{{x}}"]],
		["an option filled in", ["--expand-header", "A: {{h}}"]],
		["a range past what is read", ["https://example.com/[1-65]"]],
	])("is unread as curl sends it with %s", (_, words) => {
		expect(isCurlUnread(words), words.join(" ")).toBe(true);
	});

	it("is read as curl sends it with nothing filled in or spread past", () => {
		const words = ["--expand-url", "https://example.com/[1-64]"];
		expect(isCurlUnread(words), words.join(" ")).toBe(false);
	});

	// Its limit is its clock: 6 ms on a room on 6 December. A search
	// that grows by the square of the word, as taking each fill out
	// did, runs past it.
	it(
		"is none of production's with a long run of fills opened and none shut",
		() => {
			const fills = "{{".repeat(400_000);
			expect(
				judge(`curl --expand-url 'https://example.com/${fills}'`),
			).toBeNull();
		},
		COST_LIMIT_MS,
	);
});

// The round on the fifth mend, each measured on curl 8.23.0.
describe("a curl call with a read's method that may be an option's value", () => {
	it.each([
		["run on a letter", `curl --output-dir -XGET -d '{}' ${project}`],
		["after a letter", `curl --stderr -X GET -d '{}' ${project}`],
		["after an option", `curl --stderr --request GET -d '{}' ${project}`],
		["a HEAD", `curl --stderr -XHEAD -d '{}' ${project}`],
	])("is a change with its body, the method %s", (_, command) => {
		expect(judge(command)?.writes).toEqual([said(command)]);
	});

	it("is a read with a GET said over a body after no such option", () => {
		expect(judge(`curl -s -XGET -d '{}' ${project}`)).toBeNull();
	});
});

describe("a curl call with an option known to stand alone", () => {
	it.each(
		`no-progress-meter progress-bar remote-name remote-name-all create-dirs
		no-buffer raw path-as-is no-clobber remove-on-error fail-early disable
		basic retry-all-errors retry-connrefused tlsv1.2 tlsv1.3 show-headers
		form-escape location-trusted http1.0 http3 no-keepalive buffer
		no-silent`.split(/\s+/),
	)("is a read past --%s, which stands alone", (name) => {
		expect(
			judge(`curl --${name} -X POST -d '{}' ${project}:getIamPolicy`),
		).toBeNull();
		expect(judge(`curl --${name} -G -d q=1 ${project}`)).toBeNull();
	});
});

// curl 8.23.0 refuses a name cut short; one before it sent the form.
describe("a curl call with a form's option cut short", () => {
	it.each(["--form-s", "--form-str", "--expand-form-s"])(
		"is a grave change with a form sent as %s",
		(option) => {
			const command = `curl ${option} a=b ${CRM}/v3/folders/5`;
			expect(judge(command)).toMatchObject({
				projects: EVERY,
				grave: [said(command)],
			});
		},
	);
});

// A curl before 8.23 took a name cut short; whether it took a value
// past `=` then went unmeasured, so the header is read as if it did.
describe("a curl call with a header's option cut short", () => {
	it.each(["--heade=", "--expand-heade=", "--h="])(
		"is a grave change above every project by a Host header %s holds",
		(option) => {
			const command = `curl -X DELETE '${option}Host: cloudresourcemanager.googleapis.com' https://10.0.0.1/v3/folders/5`;
			expect(judge(command)).toMatchObject({
				projects: EVERY,
				grave: [said(command)],
			});
		},
	);
});

describe("a curl call to a host written by its numbers", () => {
	it("is a grave change at a host of Google's with each dot written %2E", () => {
		const command =
			"curl -X POST iam%2Egoogleapis%2Ecom/v1/projects/acme-prod/serviceAccounts/a/keys";
		expect(judge(command)?.grave).toEqual([said(command)]);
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
