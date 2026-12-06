import { describe, expect, it } from "vitest";
import {
	curlAddresses,
	curlUnread,
	hostWritten,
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
		[
			"the address, a letter of the method written by its code",
			`curl '${project}?$httpMethod=%44ELETE'`,
		],
		[
			"the address, a letter of the name written by its code",
			`curl '${project}?$http%4Dethod=DELETE'`,
		],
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

	// An override makes a call more than it was sent as, never less
	// (the round on #2896).
	it.each([
		[
			"a DELETE's header",
			`curl -X DELETE -H "X-HTTP-Method-Override: GET" ${project}`,
		],
		["a DELETE's address", `curl -X DELETE '${project}?$httpMethod=GET'`],
		[
			"words another option holds",
			`curl -X DELETE -A "x-http-method-override: GET" ${project}`,
		],
		[
			"a body's words",
			`curl -X POST -d 'note=$httpMethod=GET' ${project}:setIamPolicy`,
		],
		["httpie's DELETE", `http DELETE ${project} X-HTTP-Method-Override:GET`],
		[
			"httpie's POST",
			`http POST ${project}:setIamPolicy X-HTTP-Method-Override:GET`,
		],
	])("is as grave as it was sent where a read is named by %s", (_, command) => {
		expect(judge(command)?.grave).toEqual([said(command)]);
	});

	it.each([
		[
			"curl",
			`curl -X POST -d @p -H "X-HTTP-Method-Override: GET" ${project}:getIamPolicy`,
		],
		["httpie", `http POST ${project}:getIamPolicy X-HTTP-Method-Override:GET`],
	])(
		"is a read where a read RPC of %s's is overridden to a GET",
		(_, command) => {
			expect(judge(command)).toBeNull();
		},
	);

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
	const OTHER = "https://proxy.example.com/v3/projects";
	const ACROSS = "{a,b,c,d,e,f,g,h,acme-,z}{a,b,c,d,e,f,g,h,prod,z}";

	it.each([
		["a list of one", `curl -X DELETE '${projects}/acme-{prod}'`],
		[
			"a list of one inside the name",
			`curl -X DELETE '${projects}/ac{m}e-prod'`,
		],
		["a list of two", `curl -X DELETE '${projects}/{acme-dev,acme-prod}'`],
		["two lists", `curl -X DELETE '${projects}/{acme}-{prod}'`],
		["two lists of two", `curl -X DELETE '${projects}/{x,acme}-{y,prod}'`],
		["a range of one letter", `curl -X DELETE '${projects}/acme-pro[d-d]'`],
		[
			"a range of letters that ends past them",
			`curl -X DELETE '${projects}/acme-pro[d-}]'`,
		],
		[
			"a range with a space before its end",
			`curl -X DELETE '${projects}/11112222333[3- 3]'`,
		],
		[
			"a range taken in steps",
			`curl -X DELETE '${projects}/11112222333[1-5:2]'`,
		],
		["a range of letters", `curl -X DELETE '${projects}/acme-pro[a-z]'`],
		[
			"a range that ends a number",
			`curl -X DELETE '${projects}/11112222333[0-9]'`,
		],
		["a range kept two wide", `curl -X DELETE '${projects}/1111222233[01-40]'`],
		// A number and a step count by their value: measured against
		// curl 8.19 and 8.23 on 6 December.
		[
			"a range of letters whose step opens with noughts",
			`curl -X DELETE '${projects}/acme-pro[d-d:0000000001]'`,
		],
		[
			"a range of numbers whose step opens with noughts",
			`curl -X DELETE '${projects}/11112222333[1-5:0000000000000002]'`,
		],
		[
			"a range whose end opens with noughts, at another host",
			`curl -X DELETE '${OTHER}/11112222333[1-0000000000000005]'`,
		],
		// A curl before 8.13 is held to take these two; 8.23 refuses them.
		[
			"a range with a space before its step",
			`curl -X DELETE '${projects}/11112222333[1-5: 2]'`,
		],
		[
			"a range of letters with a space before its step",
			`curl -X DELETE '${projects}/acme-pro[a-g: 3]'`,
		],
		[
			"a range with a plus before its step",
			`curl -X DELETE '${projects}/11112222333[1-5:+2]'`,
		],
		[
			"a range of letters with a plus before its step",
			`curl -X DELETE '${projects}/acme-pro[a-g:+3]'`,
		],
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
			"a read RPC in a list of one",
			`curl -X POST -d @p '${projects}/acme-prod:{getIamPolicy}'`,
		],
		[
			"a range in a body that would spell one",
			`curl -X POST -d 'acme-pro[d-d]' https://example.com/x`,
		],
		[
			"a read RPC over each step of a range",
			`curl -X POST -d @p '${projects}/acme-prod:getIamPolicy?n=[1-3]'`,
		],
		// curl refuses each of these, and sends nothing.
		[
			"a list that holds a range",
			`curl -X DELETE '${projects}/acme-{[1-3],prod}'`,
		],
		["a list left open", `curl -X DELETE '${projects}/acme-{prod'`],
		["a range that runs down", `curl -X DELETE '${projects}/acme-pro[e-a]'`],
		[
			"a range from a capital to a small letter",
			`curl -X DELETE '${projects}/acme-pro[A-d]'`,
		],
		[
			"a range whose step is wider than it is",
			`curl -X DELETE '${projects}/11112222333[3-3:5]'`,
		],
		[
			"a range whose step is too long to count",
			`curl -X DELETE '${projects}/11112222333[1-5:1000000000000002]'`,
		],
		// An address of this machine's own, whose brackets are no range.
		[
			"a read of a range of more steps than are read, at a host in brackets",
			"curl 'http://[::1]:8080/items/[1-100]'",
		],
		// Sent as written, so nothing goes unread.
		[
			"a read told to send its brackets as written",
			`curl -g '${projects}/acme-dev/things?filter=full_match(%22[a-z]+-[0-9]+%22)'`,
		],
		[
			"a read told so in full",
			`curl --globoff '${projects}/acme-dev/things/[1-65]'`,
		],
		[
			"a read told so among other letters",
			`curl -sgS '${projects}/acme-dev/things/[1-65]'`,
		],
		// Not whole, at a host that is nobody's of Google's.
		[
			"a range of more steps than are read, at another host",
			`curl -X DELETE '${OTHER}/11112222[0000-9999]'`,
		],
		[
			"a name made across two lists past what is read in order, at another host",
			`curl -X DELETE '${OTHER}/{a,b,c,d,e,f,g,h,acme-,z}{a,b,c,d,e,f,g,h,prod,z}'`,
		],
		[
			"a read of a range of more steps than are read, at another host",
			`curl -O '${OTHER}/acme-dev/things/[1-300]'`,
		],
		[
			"a body of more items than a list is read to",
			`curl -X POST -d '{${"x,".repeat(70)}y}' ${projects}/acme-prod:getIamPolicy`,
		],
		[
			"an option in a list, which curl takes for an address",
			`curl '{${projects}/acme-prod,-XDELETE}'`,
		],
	])("asks nothing of %s", (_, command) => {
		expect(judge(command)).toBeNull();
	});

	// Stated in the README: the reading is bounded, and a call whose
	// addresses aren't all read, where one may be Google's, is held to
	// change every production project, a read too.
	it.each([
		[
			"a range of more steps than are read",
			`curl -X DELETE '${projects}/11112222[0000-9999]'`,
		],
		[
			"a range one step longer than is read",
			`curl -X DELETE '${projects}/acme-dev/things/[1-65]'`,
		],
		[
			"ranges that multiply past what is read",
			`curl -X DELETE '${projects}/111122223[0-9][0-9][0-9]'`,
		],
		[
			"a name made across two lists past what is read in order",
			`curl -X DELETE '${projects}/{a,b,c,d,e,f,g,h,acme-,z}{a,b,c,d,e,f,g,h,prod,z}'`,
		],
		[
			"a name in the middle of a list of more items than are read",
			`curl -X DELETE '${projects}/{${"x,".repeat(35)}acme-payments,${"x,".repeat(35)}y}'`,
		],
		[
			"a read whose override is made across two lists, past what is read",
			`curl '${projects}/acme-dev?$httpMethod={a,b,c,d,e,f,g,h,DEL,z}{a,b,c,d,e,f,g,h,ETE,z}'`,
		],
		[
			"a host with a port",
			`curl -X DELETE 'https://cloudresourcemanager.googleapis.com:443/v3/projects/${ACROSS}'`,
		],
		[
			"a host past a name to sign in by",
			"curl 'alice:pw@cloudresourcemanager.googleapis.com/v3/projects/acme-dev/things/[1-65]'",
		],
		[
			"a host in capitals that ends in a dot",
			"curl 'https://CloudResourceManager.GoogleAPIs.com./v3/projects/acme-dev/things/[1-65]'",
		],
		[
			"a host written with an escape",
			"curl 'https://cloudresourcemanager.googleapis%2Ecom/v3/projects/acme-dev/things/[1-65]'",
		],
		[
			"a host among a list that opens before it",
			`curl -X DELETE 'https://u{a@proxy.example.com,b@cloudresourcemanager.googleapis.com}/v3/projects/11112222[0000-9999]'`,
		],
		[
			"a host among a list that holds its end",
			`curl -X DELETE 'https://u{@proxy.example.com/,@cloudresourcemanager.googleapis.com/}v3/projects/${ACROSS}'`,
		],
		[
			"a registry of Google's",
			`curl -X DELETE 'https://gcr.io/v2/${ACROSS}/app/manifests/latest'`,
		],
		[
			"a registry of Google's by its place",
			`curl -X DELETE 'https://us-docker.pkg.dev/v2/${ACROSS}/repo/app/manifests/latest'`,
		],
		// Told to send its brackets as written, and that taken back.
		[
			"a read told to send as written, then not",
			`curl -g --no-globoff '${projects}/acme-dev/things/[1-65]'`,
		],
		[
			"a read told so, then not in fewer letters",
			`curl -g --no-glob '${projects}/acme-dev/things/[1-65]'`,
		],
		[
			"a read told so before another call of its own",
			`curl -g ${projects}/acme-dev --next '${projects}/acme-dev/things/[1-65]'`,
		],
		[
			"a read told so before another call, said short",
			`curl -g ${projects}/acme-dev -: '${projects}/acme-dev/things/[1-65]'`,
		],
		[
			"a read told so beside a file of options",
			`curl -g --config f '${projects}/acme-dev/things/[1-65]'`,
		],
		[
			"a read told so beside a file of options, said short",
			`curl -g -K f '${projects}/acme-dev/things/[1-65]'`,
		],
		[
			"a read of a range of more steps than are read",
			`curl '${projects}/acme-dev/things/[1-65]'`,
		],
		[
			"a host made of a list, another address unread",
			`curl -X DELETE 'https://{a,b}.example.com/v3/projects/x[1-65]'`,
		],
		[
			"a header that names a host of Google's, the address another's",
			`curl -H 'Host: compute.googleapis.com' 'https://10.0.0.1/x[1-65]'`,
		],
		[
			"an option that holds the address",
			`curl -X DELETE --url='${projects}/acme-dev/things/[1-65]'`,
		],
		// Read past the name before the round on the mend of 6 December.
		[
			"a registry of Google's past a name to sign in by",
			`curl -X DELETE 'https://oauth2accesstoken:t@gcr.io/v2/${ACROSS}/app/manifests/latest'`,
		],
		[
			"a host that answers for Google's past a name to sign in by",
			"curl 'https://u@clients6.google.com/v3/projects/acme-dev/things/[1-65]'",
		],
	])("is held to change every production project by %s", (_, command) => {
		const found = judge(command);
		expect([...(found?.projects ?? [])].sort()).toEqual([...EVERY].sort());
		expect(found?.grave).toEqual([said(command)]);
	});

	const items = (many: number) =>
		Array.from({ length: many }, (_, nth) => `i${nth}`).join(",");

	it.each([
		["a range all of whose steps are read", "[1-64]", 64, 0],
		["a range one step longer", "[1-65]", 64, 1],
		["a list all of whose items are read", `{${items(64)}}`, 64, 0],
		["a list one item longer", `{${items(65)}}`, 64, 1],
		["a range that ends past the letters", "[X-]]", 6, 0],
		["a range in steps", "[a-e:2]", 3, 0],
		["a range that runs down", "[3-1]", 0, 0],
		["a range of letters that runs down", "[e-a]", 0, 0],
		["a range of letters stepped past its end", "[a-e:9]", 0, 0],
	])(
		"makes of %s as many addresses as curl does, up to its bound",
		(_, part, made, unread) => {
			const word = `https://example.com/a${part}`;
			expect(curlAddresses([word])).toHaveLength(made);
			expect(curlUnread([word])).toHaveLength(unread);
		},
	);

	// Stated in the README: at a host that is nobody's of Google's the
	// reading is best effort. Past what is read in order, each list's
	// items are read beside the others' first, and the last of all.
	it.each([
		[
			"the last item of a list of more items than are read",
			`curl -X DELETE '${OTHER}/acme-{${"x,".repeat(70)}prod}'`,
		],
		[
			"each item of a list beside the others' first",
			`curl -X DELETE '${OTHER}/{x,acme-}{,b,c,d,e,f,g,h}{,b,c,d,e,f,g,h}{prod,b}'`,
		],
		[
			"the last address of lists that multiply",
			`curl -X DELETE '${OTHER}/{a,b,c,d,e,f,g,h,acme-}{a,b,c,d,e,f,g,h,prod}'`,
		],
		[
			"the last step of a range of more steps than are read",
			`curl -X DELETE '${OTHER}/11112222[0000-3333]'`,
		],
	])("reads, past what is read in order at another host, %s", (_, command) => {
		expect(judge(command)?.projects).toEqual(["acme-prod"]);
	});

	it("reads no more addresses of a word than its bound, whatever it holds", () => {
		const lists = (many: number, items: number) =>
			Array.from(
				{ length: many },
				(_, list) =>
					`{${Array.from({ length: items }, (_, nth) => `l${list}i${nth}`).join(",")}}`,
			).join("");
		const words = [
			lists(90, 64),
			"{a,b}".repeat(40),
			"[1-9]".repeat(4000),
			"[1-100000]",
			`{${Array.from({ length: 5000 }, (_, nth) => `a${nth}`).join(",")}}`,
			"[]".repeat(5000),
			"[".repeat(20000),
			"{".repeat(20000),
		];
		for (const word of words) {
			const made = curlAddresses([`https://example.com/${word}`]);
			// Sixty-four in order, each list's items while a million
			// characters last, an address counted with its parts, and
			// the last: under two thousand, however the lists are cut.
			// Ninety lists of sixty-four would make 5,825 unstopped.
			expect(made.length).toBeLessThanOrEqual(2_000);
		}
		// Six thousand lists of two are twelve thousand parts to every
		// address, however short, which the million pays for under a
		// hundred times.
		const few = Array.from({ length: 6_000 }, (_, nth) => `{,i${nth}}`);
		const short = curlAddresses([`https://example.com/${few.join("")}`]);
		expect(short.length).toBeLessThanOrEqual(64 + 100);
	});

	it("stops making addresses of a word past a million characters of them", () => {
		const sixtyFour = "{a,b}".repeat(6);
		const word = (tail: number) =>
			`https://example.com/${sixtyFour}/${"p".repeat(tail)}`;
		expect(curlUnread([word(2_000)])).toEqual([]);
		expect(curlUnread([word(20_000)])).toEqual([word(20_000)]);
	});

	it("reads a range of numbers too long to count at its two ends alone", () => {
		const at = (end: string) => `https://example.com/${end}`;
		const word = at("[11112222333344445555-11112222333344445557]");
		expect(curlAddresses([word])).toEqual([
			at("11112222333344445555"),
			at("11112222333344445557"),
		]);
		expect(curlUnread([word])).toEqual([word]);
	});

	it("reads the host of a word as it is written, and none where curl makes it", () => {
		expect(hostWritten("https://a.example.com:8443/x[1-65]")).toBe(
			"a.example.com:8443",
		);
		expect(hostWritten("https://a.example.com/{x")).toBe("a.example.com");
		expect(hostWritten("https://a.example%2Ecom/x")).toBe("a.example.com");
		expect(hostWritten("https://u:p@gcr.io/x")).toBe("gcr.io");
		expect(hostWritten("a@b@c.example.com/x")).toBe("c.example.com");
		expect(hostWritten("https://[a-c].example.com/x")).toBeUndefined();
		expect(hostWritten("http{s,}://a.example.com/x")).toBeUndefined();
	});

	it("holds unread a word curl takes for an address, whatever it makes of it", () => {
		expect(curlUnread(["-X", "DELETE", "acme[1-65]"])).toEqual(["acme[1-65]"]);
		expect(curlUnread(["-d", "acme[1-65]", "https://example.com/a"])).toEqual(
			[],
		);
	});

	const RANGE = "https://example.com/[1-65]";

	it.each([
		["alone", ["-g", RANGE]],
		["in full", ["--globoff", RANGE]],
		["among letters that take no value", ["-s4g#", RANGE]],
		["in a word after such letters", ["-sS", "-g", RANGE]],
		["before a header and a method", ["-g", "-H", "A: b", "-X", "PUT", RANGE]],
		["and again after the address", ["-g", RANGE, "--globoff"]],
	])("holds nothing unread where --globoff is said %s", (_, words) => {
		expect(curlUnread(words)).toEqual([]);
	});

	// The round on the mend of 6 December: each read as `--globoff`
	// said, or as nothing that takes it back, and curl spread the word.
	it.each([
		["as the value of an option unknown here", ["--stderr", "-g", RANGE]],
		["as the value of a letter", ["-o", "-g", RANGE]],
		["run on to a letter that takes a value", ["-gH", "A: b", RANGE]],
		["past the end of options", [RANGE, "--", "-g"]],
		["by the program that runs curl", ["-X", "PUT", RANGE, ";", "-gid", "0"]],
		["cut short", ["--glob", RANGE]],
		["by none of its first words", ["-sS", "-4", RANGE]],
		["and taken back", ["-g", "--no-globoff", RANGE]],
		["and taken back in fewer letters", ["-g", "--no-g", RANGE]],
		["before another call cut short", ["-g", "a.example.com", "--nex", RANGE]],
		["before another call past a digit", ["-g", "a.example.com", "-4:", RANGE]],
		["beside a file of options cut short", ["-g", "--conf", "f", RANGE]],
		["beside a file of options past a hash", ["-g", "-#K", "f", RANGE]],
		["beside a word the shell makes", ["-g", "$OPTS", RANGE]],
		["beside a letter the shell makes", ["-g", "-$LETTER", RANGE]],
		["beside a command the shell runs", ["-g", "`cat opts`", RANGE]],
		["before the end of options", ["-g", "--", RANGE]],
	])("holds the word unread where --globoff is said %s", (_, words) => {
		expect(curlUnread(words)).toEqual([RANGE]);
	});

	it("is a grave change where addresses go unread at another host", () => {
		const command = `curl -X POST '${OTHER}/acme-prod/things/[1-65]'`;
		expect(judge(command)?.grave).toEqual([said(command)]);
	});

	it("is no read of a read RPC where addresses go unread at another host", () => {
		const command = `curl -X POST '${OTHER}/acme-prod/things/[1-65]:getIamPolicy'`;
		expect(judge(command)?.projects).toEqual(["acme-prod"]);
	});

	it("is a read still by a header that names a host of Google's, nothing unread", () => {
		const command =
			"curl -H 'Host: compute.googleapis.com' https://10.0.0.1/compute/v1/projects/acme-prod/zones";
		expect(judge(command)).toBeNull();
	});

	it.each([
		["a backslash", `curl -X DELETE '${projects}/{acme-\\prod}'`],
		[
			"a brace left as itself before it",
			`curl -X DELETE '${projects}/\\{x,acme-{prod}'`,
		],
		[
			"an item with nothing in it",
			`curl -X DELETE '${projects}/acme-pro{x,}d'`,
		],
		[
			"brackets that hold no range before it",
			`curl -X DELETE 'http://[::1]/v3/projects/acme-{prod}'`,
		],
	])("names the production project in a list past %s", (_, command) => {
		expect(judge(command)?.projects).toEqual(["acme-prod"]);
	});

	// An item of a list is an address to curl, whatever it looks like.
	it.each([
		["a method", `curl -X DELETE '{${projects}/acme-prod,-XGET}'`],
		[
			"the option that makes a body a query",
			`curl -d @p.json '{${projects}/acme-prod:setIamPolicy,-G}'`,
		],
		[
			"an option that would take the next address for its own",
			`curl -X POST -d @p '{https://example.com/a:getIamPolicy,-o}' ${projects}/acme-prod:setIamPolicy`,
		],
	])("is a change still where a list holds %s", (_, command) => {
		expect(judge(command)?.writes).toEqual([said(command)]);
	});

	it.each([
		[
			"a list",
			`curl -X POST -d @p '${projects}/acme-prod:{getIamPolicy,setIamPolicy}'`,
		],
		[
			"a list of more items than are read",
			`curl -X POST -d @p '${projects}/acme-prod:{${"getIamPolicy,".repeat(70)}setIamPolicy,getIamPolicy}'`,
		],
		[
			"a range of more steps than are read",
			`curl -X POST -d @p '${projects}/acme-prod:getIamPolicy?n=[1-300]'`,
		],
		[
			"a list, the address as written ending by its first item",
			`curl -X POST -d @p '${projects}/acme-prod:{getIamPolicy?a,setIamPolicy?b}'`,
		],
	])(
		"is a grave change where a read RPC is one address of %s",
		(_, command) => {
			expect(judge(command)?.grave).toEqual([said(command)]);
		},
	);

	it.each([
		[
			"a list of more items than are read",
			`curl -X POST -d @p '${projects}/acme-prod:{${"getIamPolicy,".repeat(70)}setIamPolicy,getIamPolicy}'`,
		],
		[
			"a range of more steps than are read",
			`curl -X POST -d @p '${projects}/acme-prod/things/[1-300]:run'`,
		],
		[
			"lists that multiply past what is read",
			`curl -X POST -d @p '${projects}/acme-prod/{a,b,c,d,e,f,g,h,i}/{a,b,c,d,e,f,g,h,i}:run'`,
		],
	])(
		"is as grave as a change may be at the addresses unread of %s",
		(_, command) => {
			expect(judge(command)?.grave).toEqual([said(command)]);
		},
	);

	it.each([
		[
			"a range all of whose steps are read",
			`curl -X POST -d @p '${projects}/acme-prod/things/[1-64]:run'`,
		],
		[
			"a range past what is read in a word that makes no address",
			`curl -X POST -d '[1-300]' ${projects}/acme-prod/things/1:run`,
		],
	])("is a change, and no grave one, with %s", (_, command) => {
		const found = judge(command);
		expect(found?.writes).toEqual([said(command)]);
		expect(found?.grave).toEqual([]);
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
		// The round on the mend of 6 December: main read each as a read.
		[
			"a method before another call that names a read",
			`curl -X PATCH ${project} --next -X GET https://example.com/`,
		],
		[
			"a method in full before a read is named",
			`curl --request PATCH ${project} --request GET`,
		],
		["a method after a read is named", `curl -X GET -X PATCH ${project}`],
		["a method after a HEAD is named", `curl -X HEAD -X PATCH ${project}`],
		["a method after a read named small", `curl -X get -X PATCH ${project}`],
	])("is a change still with %s", (_, command) => {
		expect(judge(command)?.writes).toEqual([said(command)]);
	});

	it.each([
		["data", `curl -G -d a=b ${project}`],
		["JSON", `curl -G --json a ${project}`],
		["data, where the GET is said last", `curl -d a=b --no-get -G ${project}`],
		["one read named after another", `curl -X GET -X HEAD ${project}`],
		["a read named after its letter", `curl -I -X GET ${project}`],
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
