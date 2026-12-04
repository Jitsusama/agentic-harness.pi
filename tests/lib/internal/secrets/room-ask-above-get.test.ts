/**
 * A session on another machine has no fetching program write to a
 * call of Google's for what stands over every project by what the
 * program puts in its address: curl's `--get` data, and a
 * `name==value` word of httpie's or xh's. The address sent is the
 * one read, and the same call with it written after the `?` is
 * refused (room-ask-above-fetch.test.ts). Measured on curl 8.23,
 * httpie 3.2.4 and xh 0.26.3, which each send
 * `POST /v3/things?parent=organizations…` for their first row here.
 */

import { describe, expect, it } from "vitest";
import { notAsked } from "../../../../lib/internal/secrets/room-ask-programs.ts";

const ABOVE =
	"would change what stands over every project, production among them";
// Under --get the data is no body, so the words ask a room to drop
// none of it: the method, a form or an upload is what writes.
const READ = "it is read with no method but GET or HEAD, and no form or upload";

const RESOURCES = "https://cloudresourcemanager.googleapis.com/v3";
const THINGS = `${RESOURCES}/things`;
const FOLDER = `${RESOURCES}/folders/9`;

/** What a refusal says of a write whose data in `address` names above by `piece`. */
function put(address: string, piece: string): string {
	return `its command has curl send more than a read to ${address} with data put in its address (${piece}) that names what stands over every project, and a write there ${ABOVE}; ${READ}`;
}

/** What a refusal says of a write whose data for `address` is read from `file`. */
function unread(file: string, address = THINGS, program = "curl"): string {
	return `its command has ${program} send more than a read to ${address} with ${program === "curl" ? "data" : "a word"} for its address read from a file (${file}), which may name what stands over every project, where a write ${ABOVE}; a room's ask writes what it puts in such an address in the command`;
}

describe("what a fetching program puts in an address above the project", () => {
	it.each([
		[["-d", "parent=organizations/1", "-X", "POST"], "parent=organizations/1"],
		[["--data", "parent=folders/2", "-X", "PATCH"], "parent=folders/2"],
		[["--data-raw", "parent=folders/2", "-X", "PUT"], "parent=folders/2"],
		[
			["--data-binary", "p=billingAccounts/0X", "-X", "DELETE"],
			"p=billingAccounts/0X",
		],
		// curl encodes what follows the =, and Google's call reads
		// each %XX as its letter.
		[
			["--data-urlencode", "parent=organizations/1", "-X", "DELETE"],
			"parent=organizations/1",
		],
		// The name stands in the piece that ends it: curl joins
		// --json's to the piece before with nothing between.
		[
			["-d", "parent=", "--json", "organizations/1", "-X", "POST"],
			"organizations/1",
		],
		[
			["-d", "a=1", "-d", "parent=folders/2", "-d", "b=2", "-X", "POST"],
			"parent=folders/2",
		],
		// curl runs no call that has a form beside data for --get: it
		// ends before it sends (measured). It is refused as the write
		// it asks for, which is the safe side of a call nobody reads.
		[["-d", "parent=organizations/1", "-F", "a=b"], "parent=organizations/1"],
	])("refuses a write with %j put in the address", (data, piece) => {
		const call = ["curl", "-G", ...data, THINGS];
		expect(notAsked(call)?.why).toBe(put(THINGS, piece));
	});

	it("reads the data after an address that has a ? already", () => {
		const address = `${THINGS}?a=b`;
		const call = [
			"curl",
			"-G",
			"-d",
			"parent=folders/2",
			"-X",
			"POST",
			address,
		];
		expect(notAsked(call)?.why).toBe(put(address, "parent=folders/2"));
	});

	// curl sends `?parent=&organizations/1`: the `&` it joins by
	// keeps the data from ending a name the address began.
	it("makes no name of an address's end and the data's start", () => {
		const call = ["curl", "-G", "-d", "organizations/1", "-X", "POST"];
		expect(notAsked([...call, `${THINGS}?parent=`])).toBeUndefined();
	});

	// A lone dot after `projects/` names no project: curl takes it
	// out and sends `projects/?parent=organizations/1` (measured).
	it.each([[`${RESOURCES}/projects/.`], [`${RESOURCES}/projects/%2e`]])(
		"reads the data put after %s, which names no project",
		(address) => {
			const call = ["curl", "-G", "-d", "parent=organizations/1"];
			expect(notAsked([...call, "-X", "POST", address])?.why).toBe(
				put(address, "parent=organizations/1"),
			);
		},
	);

	it("says the address itself where it names above without the data", () => {
		const call = ["curl", "-G", "-d", "parent=folders/2", "-X", "POST"];
		expect(notAsked([...call, FOLDER])?.why).toBe(
			`its command has curl send more than a read to ${FOLDER}, and a write there ${ABOVE}; ${READ}`,
		);
	});

	it("reads the data into each address, one given by --url among them", () => {
		const call = ["curl", "-G", "-d", "parent=folders/2", "-X", "POST"];
		const other = "https://api.example.com/v1/things";
		expect(notAsked([...call, other, THINGS])?.why).toBe(
			put(THINGS, "parent=folders/2"),
		);
		expect(notAsked([...call, "--url", THINGS])?.why).toBe(
			put(THINGS, "parent=folders/2"),
		);
	});

	// What a file holds is not in the command, and curl sends it in
	// the address of a write: `parent@f.txt` sent
	// `?parent=organizations%2F1` for a file that held the name.
	it.each([
		[["--data-urlencode", "parent@f.txt", "-X", "POST"], "parent@f.txt"],
		[["--data-urlencode", "@f.txt", "-X", "DELETE"], "@f.txt"],
	])(
		"refuses a write with %j read from a file for the address",
		(data, file) => {
			const call = ["curl", "-G", ...data, THINGS];
			expect(notAsked(call)?.why).toBe(unread(file));
		},
	);

	it("refuses a file's data for one of Google's fronts, and for a second address", () => {
		const call = ["curl", "-G", "--data-urlencode", "p@f.txt", "-X", "POST"];
		const front = "https://cloudresourcemanager.clients6.google.com/v3/x";
		expect(notAsked([...call, front])?.why).toBe(unread("p@f.txt", front));
		expect(
			notAsked([...call, "https://api.example.com/v1/things", THINGS])?.why,
		).toBe(unread("p@f.txt"));
	});

	// httpie and xh put a word `name==value` in the address, and read
	// the value from a file where it starts with `@` (measured on
	// both: `parent==@f.txt` sent `?parent=organizations%2F1`). A
	// backslash keeps a mark in the name and the word a query still.
	it.each([
		[["http", "POST", THINGS, "parent==organizations/1"], 3],
		[["xh", "post", THINGS, "parent==organizations/1"], 3],
		[["http", THINGS, "a=b", "parent==folders/2"], 3],
		[["http", "POST", THINGS, "q==1", "parent==folders/2"], 4],
		[["http", "POST", THINGS, "par\\ent==organizations/1"], 3],
		[["xh", "delete", THINGS, "a\\:b==billingAccounts/0X"], 3],
		// No name at all, which both send as `?=organizations%2F1`, and
		// a `;` in one, which xh keeps (`?a%3Bb=…`; httpie sends nothing).
		[["http", "POST", THINGS, "==organizations/1"], 3],
		[["xh", "post", THINGS, "==folders/2"], 3],
		[["xh", "post", THINGS, "a;b==organizations/1"], 3],
	])("refuses %j, whose word puts a name above in the address", (call, at) => {
		expect(notAsked([...call, "--ignore-netrc"])?.why).toBe(
			`its command has ${call[0]} send more than a read to ${THINGS} with a word put in its address (${call[at]}) that names what stands over every project, and a write there ${ABOVE}; it is read with GET or HEAD written before its address`,
		);
	});

	it("refuses httpie's word for the address that has no scheme", () => {
		const address = "cloudresourcemanager.googleapis.com/v3/things";
		const call = ["https", "PUT", address, "parent==folders/2"];
		expect(notAsked([...call, "--ignore-netrc"])?.why).toBe(
			`its command has https send more than a read to ${address} with a word put in its address (parent==folders/2) that names what stands over every project, and a write there ${ABOVE}; it is read with GET or HEAD written before its address`,
		);
	});

	it.each([
		["http", "POST"],
		["xh", "post"],
	])(
		"refuses %s's word read from a file for the address",
		(program, method) => {
			const call = [
				program,
				method,
				THINGS,
				"parent==@f.txt",
				"--ignore-netrc",
			];
			expect(notAsked(call)?.why).toBe(
				unread("parent==@f.txt", THINGS, program),
			);
		},
	);

	it.each([
		// A read, whatever its words name.
		[["http", "GET", THINGS, "parent==organizations/1", "--ignore-netrc"]],
		[["http", "GET", THINGS, "parent==@f.txt", "--ignore-netrc"]],
		// A write that names a project, or nothing above.
		[["http", "POST", THINGS, "parent==projects/dev-x", "--ignore-netrc"]],
		[["xh", "post", THINGS, "q==1", "--ignore-netrc"]],
		// A field of the body, which is not read: an = before the ==,
		// and a backslash before it, each make the word one.
		[["http", "POST", THINGS, "note=a==organizations/1", "--ignore-netrc"]],
		[["http", "POST", THINGS, "parent\\==folders/2", "--ignore-netrc"]],
		// Another host's, and a file for it.
		[
			[
				"http",
				"POST",
				"https://api.example.com/v1/things",
				"parent==organizations/1",
				"--ignore-netrc",
			],
		],
		[
			[
				"http",
				"POST",
				"https://api.example.com/v1/things",
				"parent==@f.txt",
				"--ignore-netrc",
			],
		],
	])("lets %j by, whose words put nothing above in the address", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	it.each([
		// A read, whatever its data names.
		[["curl", "-G", "-d", "parent=organizations/1", THINGS]],
		[["curl", "-G", "--data-urlencode", "parent@f.txt", THINGS]],
		[["curl", "-G", "-d", "parent=organizations/1", "-X", "GET", THINGS]],
		// A write that names a project, or nothing.
		[["curl", "-G", "-d", "parent=projects/dev-x", "-X", "POST", THINGS]],
		[["curl", "-G", "-d", "q=1", "-X", "POST", `${RESOURCES}/projects/dev-x`]],
		// A word that holds the name is not the name.
		[["curl", "-G", "-d", "parent=myfolders/2", "-X", "POST", THINGS]],
		// After an =, curl reads no file: the @ is sent as written.
		[["curl", "-G", "--data-urlencode", "a=@f.txt", "-X", "POST", THINGS]],
		// What follows a project's path is the project's, and a POST
		// that reads is a read: no data there names above, a file's
		// either, as the same written out names none. A host that
		// keeps objects names its own by such words.
		[
			[
				"curl",
				"-G",
				"--data-urlencode",
				"q@f.txt",
				"-X",
				"POST",
				`${RESOURCES}/projects/dev-x`,
			],
		],
		[
			[
				"curl",
				"-G",
				"--data-urlencode",
				"q@f.txt",
				"-X",
				"POST",
				`${FOLDER}:getIamPolicy`,
			],
		],
		[
			[
				"curl",
				"-G",
				"--data-urlencode",
				"q@f.txt",
				"-X",
				"POST",
				"https://storage.googleapis.com/storage/v1/b/x/o",
			],
		],
		// Another host's organizations are no part of Google's cloud,
		// and what it is sent from a file is the file's to say.
		[
			[
				"curl",
				"-G",
				"-d",
				"parent=organizations/1",
				"-X",
				"POST",
				"https://api.example.com/v1/things",
			],
		],
		[
			[
				"curl",
				"-G",
				"--data-urlencode",
				"parent@f.txt",
				"-X",
				"POST",
				"https://api.example.com/v1/things",
			],
		],
		// A host that keeps objects names its own by such words.
		[
			[
				"curl",
				"-G",
				"-d",
				"prefix=folders/2",
				"-X",
				"POST",
				"https://storage.googleapis.com/storage/v1/b/x/o",
			],
		],
	])("lets %j by, which writes nothing above every project", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	// Under --get curl puts --json's value in the address and sends a
	// GET with no body (measured in either order), so it is the read
	// it looks like. Until 5 December it was counted a write.
	it.each([
		[["curl", "-G", "--json", "x", FOLDER]],
		[["curl", "--json", "x", "--get", FOLDER]],
		[["curl", "-G", "--json", "a=1", "-d", "b=2", FOLDER]],
	])("lets %j by, which --get makes a read", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	// An upload beside data for --get is a call curl ends before it
	// sends (measured); it is refused as the write it asks for. And
	// an address that names above is said by itself, a file or not.
	it.each([
		[["curl", "-G", "--json", "x", "-X", "POST", FOLDER]],
		[["curl", "-G", "--json", "x", "-T", "p.json", FOLDER]],
		[["curl", "-G", "--data-urlencode", "q@f.txt", "-X", "POST", FOLDER]],
	])("refuses %j, a write to an address that names above", (call) => {
		expect(notAsked(call)?.why).toBe(
			`its command has curl send more than a read to ${FOLDER}, and a write there ${ABOVE}; ${READ}`,
		);
	});

	it("tells a write with no --get to send nothing", () => {
		expect(notAsked(["curl", "--json", "x", FOLDER])?.why).toBe(
			`its command has curl send more than a read to ${FOLDER}, and a write there ${ABOVE}; it is read with no method but GET or HEAD and nothing sent`,
		);
	});

	// Each word that would make `-G --json` a write again, or send
	// it somewhere the command doesn't show, is refused beside it,
	// so a later edit can't let one by unseen (HBZALA's ask on
	// #2817): an option that takes --get back, starts a second call
	// or reads options from a file, one that keeps a POST over a
	// redirect, a name cut short, --json's value from a file, a
	// method, and a header or a name that asks for another.
	it.each([
		[["-G", "--json", "x", "--no-get"], "its command gives curl --no-get,"],
		[["-G", "--json", "x", "--next"], "its command gives curl --next,"],
		[["-G", "--json", "x", "-:"], "its command gives curl -:,"],
		[["-G", "--json", "x", "-K", "c.txt"], "its command gives curl -K,"],
		[
			["-G", "--json", "x", "--config", "c"],
			"its command gives curl --config,",
		],
		[["-G", "--json", "x", "--post301"], "its command gives curl --post301,"],
		[
			["-G", "--json", "x", "--variable", "a=b"],
			"its command gives curl --variable,",
		],
		[
			["-G", "--json", "x", "--url-query", "a=b"],
			"its command gives curl --url-query,",
		],
		[["-G", "--jso", "x"], "its command gives curl --jso,"],
		[["--ge", "--json", "x"], "its command gives curl --ge,"],
	])("refuses curl %j for an option a room may not write", (words, why) => {
		expect(notAsked(["curl", ...words, FOLDER])?.why).toContain(
			`${why} which isn't among the options a room may write for curl`,
		);
	});

	it.each([
		[
			["-G", "--json", "@q.json"],
			"its command gives curl data for its address read from a file (@q.json), which may ask for another method than the one sent",
		],
		[
			["-G", "--json", "_method=DELETE"],
			"its command gives curl data for its address that asks for another method (_method=DELETE)",
		],
		[
			["-G", "--json", "x", "-H", "X-HTTP-Method-Override: DELETE"],
			"its command gives curl a header that asks for another method (X-HTTP-Method-Override: DELETE)",
		],
		[
			["-G", "--json", "x", "--request", "DELETE"],
			`its command has curl send more than a read to ${FOLDER}, and a write there ${ABOVE}`,
		],
		[
			["-G", "--json", "x", "-F", "a=b"],
			`its command has curl send more than a read to ${FOLDER}, and a write there ${ABOVE}`,
		],
	])("refuses curl %j, which asks for more than the read", (words, why) => {
		expect(notAsked(["curl", ...words, FOLDER])?.why).toContain(why);
	});

	// And what leaves it a read: GET written out, a HEAD, more data.
	it.each([
		[["-G", "--json", "x", "-X", "get"]],
		[["-G", "--json", "x", "-I"]],
		[["-G", "--json", "x", "--head"]],
	])("lets curl %j by, a read still", (words) => {
		expect(notAsked(["curl", ...words, FOLDER])).toBeUndefined();
	});
});
