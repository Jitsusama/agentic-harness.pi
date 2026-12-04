/**
 * A session on another machine writes a fetching program's address
 * so that its names are the ones read: no letter, digit or `-._~` by
 * its number, which a server reads as the letter (and httpie and
 * wget send as it), and no call of Google's by its RPC name, which
 * names all it changes in a body. A production project is found
 * past an escape, since the production check reads the command as
 * a server does as well. And what httpie or xh puts beside
 * its address is read as the address is: a word for a method asked
 * for, a sign-in name for a line's end. Measured on curl 8.23, wget
 * 1.25.0, httpie 3.2.4 and xh 0.26.3: `projects/prod%2Dproject`
 * reached a local listener as written from curl and xh and as
 * `projects/prod-project` from the other two.
 */

import { describe, expect, it } from "vitest";
import { refusedUnseen } from "../../../../lib/internal/secrets/room-ask-command.ts";
import { reachesProduction } from "../../../../lib/internal/secrets/room-ask-production.ts";
import { notAsked } from "../../../../lib/internal/secrets/room-ask-programs.ts";

const JUDGED = { projects: [{ id: "prod-project", number: "123456789012" }] };
const CHANGES =
	"its command would change a production project, and nothing that may reach production is asked for from another machine";
const IAM = "https://iam.googleapis.com/v1/projects/-/serviceAccounts";
const COMPUTE = "https://compute.googleapis.com/compute/v1";
const RESOURCES = "https://cloudresourcemanager.googleapis.com";
const AS_THEY_ARE =
	"which a server reads as the letter, so a name there is not the one the command shows; a room's ask writes the letters and digits of an address as they are, and its - . _ and ~";

/** What a refusal says of `piece`, a letter by its number, in `held`. */
function numbered(program: string, piece: string, held: string): string {
	return `its command gives ${program} a letter written by its number (${piece}) in ${held}, ${AS_THEY_ARE}`;
}

describe("how a room writes a fetching program's address", () => {
	// The production check reads the command's words, so a project
	// written `prod%2Dproject` was read by nothing and put to Joel.
	it.each([
		[["curl", "-X", "DELETE"], "prod%2Dproject", "%2D"],
		[["curl", "-X", "DELETE"], "pro%64-project", "%64"],
		[["curl", "-X", "DELETE"], "%31%32%33456789012", "%31"],
		[["curl"], "prod%2dproject", "%2d"],
		[["wget", "--no-netrc", "--max-redirect=0"], "prod%5Fproject", "%5F"],
		[["wget", "--no-netrc", "--max-redirect=0"], "%7Euser", "%7E"],
	])("refuses %j to a project written %s", (call, project, piece) => {
		const program = call[0] ?? "";
		const address = "https://example.com/v1/projects";
		expect(notAsked([...call, `${address}/${project}`])?.why).toBe(
			numbered(program, piece, `an address (${address}/${project})`),
		);
	});

	it("refuses a letter by its number in an address --url gives", () => {
		const address = "https://example.com/pro%6A";
		expect(notAsked(["curl", "--url", address])?.why).toBe(
			numbered("curl", "%6A", `an address (${address})`),
		);
	});

	it.each([["http"], ["xh"]])(
		"refuses %s's one address with a letter by its number",
		(program) => {
			const address = "https://example.com/pro%6A";
			const call = [program, "GET", address, "--ignore-netrc"];
			expect(notAsked(call)?.why).toBe(
				numbered(program, "%6A", `an address (${address})`),
			);
		},
	);

	// The rule is a set of 66 numbers: every letter, digit and one
	// of `-._~`, in either case of the number, and no other.
	it("refuses just the numbers of a letter, a digit and - . _ ~", () => {
		for (let code = 0; code < 256; code++) {
			const hex = code.toString(16).padStart(2, "0");
			const letter = /[A-Za-z0-9._~-]/.test(String.fromCharCode(code));
			for (const number of [`%${hex}`, `%${hex.toUpperCase()}`]) {
				const address = `https://example.com/a${number}b`;
				expect(notAsked(["curl", "--globoff", address])?.why).toBe(
					letter
						? numbered("curl", number, `an address (${address})`)
						: undefined,
				);
			}
		}
	});

	it("refuses at the door a project's name with a letter by its number", () => {
		const address = `${COMPUTE}/projects/dev%2Dx/zones/z/instances/i`;
		const call = ["curl", "-X", "DELETE", address];
		expect(reachesProduction(call, JUDGED)).toBeUndefined();
		expect(refusedUnseen(call, JUDGED, "SECRET")?.why).toContain(
			"a letter written by its number (%2D)",
		);
	});

	// The production check reads the command as a server does as
	// well, so a production project is found past an escape: one in
	// its name, which the door refuses too, and one an address needs
	// right before it, whose last digit joined the name to a longer
	// word (the first round on #2820).
	it.each([
		[`${COMPUTE}/projects/prod%2Dproject/zones/z/instances/i`],
		[`${COMPUTE}/projects%2Fprod-project/zones/z/instances/i`],
		[`${COMPUTE}/projects%2F123456789012/zones/z/instances/i`],
		[`${IAM}/deploy%40prod-project.iam.gserviceaccount.com`],
		[`${RESOURCES}/v3/things?parent=projects%2Fprod-project`],
	])("says a write to %s would change production", (address) => {
		const call = ["curl", "-X", "DELETE", address];
		expect(refusedUnseen(call, JUDGED, "SECRET")?.why).toBe(CHANGES);
	});

	// A shell's line is read word by word: a letter read from its
	// number is the server's and never the shell's, so a `#` or a
	// quote made of one hides nothing (the second round on #2820).
	it.each([
		["-H X-A:%20%23 -X DELETE"],
		["-H X-A:%27 -X DELETE"],
		['-A x%20%23 -X DELETE -H "Authorization: Bearer $SECRET"'],
	])(
		"says a shell's curl %s to an escaped project would change production",
		(words) => {
			const address = `${COMPUTE}/projects%2Fprod-project/zones/z/instances/i`;
			const call = ["sh", "-c", `curl ${address} ${words}`];
			expect(refusedUnseen(call, JUDGED, "SECRET")?.why).toBe(CHANGES);
		},
	);

	// A program the guard reads no call of is held to a production
	// name past an escape as it is to one written out.
	it.each([
		["repos/acme/prod-project"],
		["repos/acme/prod%2Dproject"],
		["repos/acme%2Fprod-project"],
	])("refuses gh a production project written %s", (path) => {
		const call = ["gh", "api", "-X", "DELETE", path];
		expect(refusedUnseen(call, JUDGED, "SECRET")?.why).toContain(
			"its command names a production project outside any call that can be read",
		);
	});

	// curl and wget take the word after a valued option for its
	// value whatever it is, and each sent the DELETE (measured); the
	// guard reads the value as an option and the call as a read.
	it.each([
		[["curl", "-X", "DELETE"], "--output-dir", "-XGET"],
		[["curl", "-X", "DELETE"], "--output-dir", "%2DXGET"],
		[["curl", "-d", "{}"], "--output-dir", "-G"],
		[["curl", "-d", "{}"], "--max-redirs", "--get"],
		[
			["wget", "--no-netrc", "--max-redirect=0"],
			"--user-agent",
			"--method=GET",
		],
	])(
		"refuses %j a value of %s that reads as an option",
		(call, option, value) => {
			const program = call[0] ?? "";
			const whole = [...call, option, value, "https://example.com/x"];
			expect(notAsked(whole)?.why).toBe(
				`its command gives ${program} a value that reads as an option (${value}) for ${option}, which another reading of the command may take for one and so read a write as a read; a room's ask gives an option no value that starts with a dash and a letter`,
			);
		},
	);

	it("refuses unseen a write to production the guard reads as a read", () => {
		const address = `${COMPUTE}/projects/prod-project/zones/z/instances/i`;
		const call = ["curl", "-X", "DELETE", "--output-dir", "-XGET", address];
		expect(reachesProduction(call, JUDGED)).toBeUndefined();
		expect(refusedUnseen(call, JUDGED, "SECRET")?.why).toContain(
			"a value that reads as an option (-XGET) for --output-dir",
		);
	});

	it.each([
		[["curl", "-o", "-", "https://example.com/x"]],
		[["curl", "--range", "-500", "https://example.com/x"]],
		[["curl", "-d", "-x", "https://example.com/x"]],
		[["curl", "--json", "--x", "https://example.com/x"]],
	])("lets %j by, whose value is no option", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	// wget reads an address's escapes once before it sends where its
	// locale is no UTF-8: `a%252Db` was sent as `a%2Db` under
	// LC_ALL=C (measured on wget 1.25.0), which the server reads as
	// the letter. curl, httpie and xh send it as written.
	it("refuses wget an escape of an escape", () => {
		const address = "https://example.com/prod%252Dproject";
		const call = ["wget", "--no-netrc", "--max-redirect=0", address];
		expect(notAsked(call)?.why).toBe(
			`its command gives wget an escape written by its own numbers (%252D) in an address (${address}), which wget may read once before it sends, so the server reads a letter the command doesn't show; a room's ask has wget send no escape of an escape`,
		);
	});

	it("refuses a production project written past an escape and a capital", () => {
		const address = `${COMPUTE}/projects%2FProd-Project/zones`;
		expect(refusedUnseen(["curl", address], JUDGED, "SECRET")?.why).toContain(
			"its command names a production project past quotes or capitals",
		);
	});

	// A read of production is let by however it is written, and a
	// `%25` is a percent sign: the server reads `prod%2Dproject`,
	// which is no project of the list's.
	it.each([
		[["curl", `${COMPUTE}/projects%2Fprod-project/zones`]],
		[["curl", `${IAM}/deploy%40prod-project.iam.gserviceaccount.com`]],
		[["curl", "-X", "DELETE", `${COMPUTE}/projects/prod%252Dproject/zones/z`]],
	])("lets %j by with a production project listed", (call) => {
		expect(refusedUnseen(call, JUDGED, "SECRET")).toBeUndefined();
	});

	// curl's --get puts its data in the address as written, but what
	// --data-urlencode takes after its `=`, which it escapes again.
	it.each([
		[["-d", "project=prod%2Dproject"], "project=prod%2Dproject", "%2D"],
		[["--json", "p=%41"], "p=%41", "%41"],
		[["--data-urlencode", "pro%6Aect=x"], "pro%6Aect=x", "%6A"],
		[["--data-urlencode", "pro%6Aect@f.txt"], "pro%6Aect@f.txt", "%6A"],
		// As curl joins it: `--json` is added with nothing between,
		// so a number may be written over two pieces.
		[["-d", "p=prod%2", "--json", "Dproject"], "Dproject", "%2D"],
		[["--json", "p=prod%", "--json", "2dproject"], "2dproject", "%2d"],
	])("refuses curl --get with %j", (data, held, piece) => {
		const call = ["curl", "-G", ...data, "https://example.com/x"];
		expect(notAsked(call)?.why).toBe(
			numbered("curl", piece, `data for its address (${held})`),
		);
	});

	// What an address does need escaped, a body, and a word httpie or
	// xh escapes itself (`a==pro%64` is sent `?a=pro%2564`).
	it.each([
		[["curl", "https://example.com/a%2Fb%20c%3Ad?x=%40&y=%5B1%5D"]],
		[["curl", "https://example.com/a%252Db"]],
		[["curl", "https://example.com/100%"]],
		[["curl", "-d", "project=prod%2Dx", "https://example.com/x"]],
		[
			[
				"curl",
				"-G",
				"--data-urlencode",
				"project=a%2Db",
				"https://example.com/x",
			],
		],
		// All of it is escaped again where it holds no `=`, and a
		// file's name is never sent.
		[["curl", "-G", "--data-urlencode", "a%2Db", "https://example.com/x"]],
		[["curl", "-G", "--data-urlencode", "=a%2Db", "https://example.com/x"]],
		[["curl", "-G", "--data-urlencode", "q@a%41.txt", "https://example.com/x"]],
		// An `&` stands between two pieces of data.
		[["curl", "-G", "-d", "p=%", "-d", "2Dx", "https://example.com/x"]],
		[["xh", "GET", "https://example.com/x", "a==pro%64", "--ignore-netrc"]],
	])("lets %j by", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	// A call by its RPC name names nothing in its address: the grant
	// on an organization is `…/$rpc/…Organizations/SetIamPolicy` with
	// the organization in the body.
	it.each([
		[
			`${RESOURCES}/%24rpc/google.cloud.resourcemanager.v3.Organizations/SetIamPolicy`,
		],
		[`${RESOURCES}/$rpc/google.cloud.resourcemanager.v3.Folders/DeleteFolder`],
		[`${RESOURCES}/v3/%24RPC/a.B/C`],
		[`${RESOURCES}/google.cloud.resourcemanager.v3.Folders/DeleteFolder`],
		[
			`${RESOURCES}//google.cloud.resourcemanager.v3.Folders/./DeleteFolder?x=1`,
		],
		["https://pubsub.googleapis.com/google.pubsub.v1.Publisher/Publish"],
		// As each program sends it: a dot alone at the end is taken
		// out, and what follows a `?` is no part of the path, written
		// by its number or not.
		[`${RESOURCES}/google.cloud.resourcemanager.v3.Folders/DeleteFolder/.`],
		[`${RESOURCES}/a.B/C?x=y/z`],
		[`${RESOURCES}/v3%3F/%24rpc/a.B/C`],
		[`${RESOURCES}/a.B/C%3Fx/y`],
	])("refuses a write to %s, a call by its RPC name", (address) => {
		const why = notAsked(["curl", "-X", "POST", "-d", "x", address])?.why;
		expect(why).toContain(
			"its command has curl send more than a read to one of Google's calls by its RPC name (",
		);
		expect(why).toContain(
			"which names what it changes only in a body nothing here reads, what stands over every project perhaps; a room's ask writes to Google's calls by their REST paths",
		);
	});

	it("says all of it of a write by an RPC name", () => {
		const address = `${RESOURCES}/a.B/C`;
		expect(notAsked(["curl", "-X", "POST", address])?.why).toBe(
			`its command has curl send more than a read to one of Google's calls by its RPC name (${address}), which names what it changes only in a body nothing here reads, what stands over every project perhaps; a room's ask writes to Google's calls by their REST paths`,
		);
	});

	// xh sends a backslash as a slash, so one part as written is a
	// service and a method as sent.
	const BY_ITS_NAME = `${RESOURCES}/google.iam.v1.IAMPolicy/SetIamPolicy`;
	it.each([
		[["http", "POST", BY_ITS_NAME, "--ignore-netrc"]],
		[["xh", "POST", BY_ITS_NAME, "--ignore-netrc"]],
		[
			[
				"xh",
				"POST",
				`${RESOURCES}/google.iam.v1.IAMPolicy\\SetIamPolicy`,
				"--ignore-netrc",
			],
		],
		[["wget", "--no-netrc", "--max-redirect=0", "--method=POST", BY_ITS_NAME]],
	])("refuses %j, a write by an RPC name", (call) => {
		expect(notAsked(call)?.why).toContain(
			"send more than a read to one of Google's calls by its RPC name (",
		);
	});

	// A read sends no body to name anything; another host's path is
	// its own; a REST path is read as it was; and a host that keeps
	// objects names them by any path.
	it.each([
		[["curl", `${RESOURCES}/%24rpc/a.B/Get`]],
		[["curl", "-X", "POST", "https://example.com/$rpc/a.B/C"]],
		[["curl", "-X", "POST", "https://example.com/a.B/C"]],
		[["curl", "-X", "POST", "https://storage.googleapis.com/a.B/C"]],
		[["curl", "-X", "POST", "https://storage.googleapis.com/b/$rpc/x"]],
		[
			[
				"curl",
				"-X",
				"POST",
				"https://pubsub.googleapis.com/v1/projects/p/topics/t:publish",
			],
		],
		[["curl", "-X", "POST", `${RESOURCES}/v3/projects`]],
		// What a service and a method are, each part of it: two
		// parts and no more, a dot in the first with a capital after
		// its last, and a capital at the start of the second.
		[["curl", "-X", "POST", `${RESOURCES}/a.B/C/d`]],
		[["curl", "-X", "POST", `${RESOURCES}/v3/Projects`]],
		[["curl", "-X", "POST", `${RESOURCES}/v1.1/Things`]],
		[["curl", "-X", "POST", `${RESOURCES}/a.B/c`]],
		// A bucket named as a domain, at a name of storage's the
		// guard doesn't know for one that keeps objects.
		[
			[
				"curl",
				"-T",
				"./Report.pdf",
				"https://commondatastorage.googleapis.com/my.bucket/Report.pdf",
			],
		],
	])("lets %j by", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	// A write above is told it stands above before it is told how
	// to spell its address.
	it("says a write stands above before it says how its address is written", () => {
		const address =
			"https://identitytoolkit.googleapis.com/admin/v2/projects/%2e";
		expect(notAsked(["curl", "-X", "PATCH", address])?.why).toBe(
			`its command has curl send more than a read to ${address}, and a write there would change what stands over every project, production among them; it is read with no method but GET or HEAD and nothing sent`,
		);
	});

	// A word httpie or xh puts in the address is read for a method
	// asked for as the address is, past a `;` or an `&` in it: xh
	// sends `a;_method==delete` as `?a%3B_method=delete`, and a
	// server that reads the letter first would split there.
	it.each([
		[["xh", "get"], "a;_method==delete"],
		[["http", "GET"], "a==1&_method=delete"],
		[["https", "GET"], "a==1;$httpMethod=DELETE"],
		// Both take a backslash before `=` out, in the name and in
		// the value (measured: `?a=1%26_method%3Ddelete`).
		[["http", "GET"], "a==1&_method\\=delete"],
		[["xh", "GET"], "a&_method\\=delete&b==x"],
		[["xh", "GET"], "_method==delete"],
	])("refuses %j with %s, which asks for another method", (call, word) => {
		const program = call[0] ?? "";
		const address = `${program === "https" ? "" : "https://"}example.com/x`;
		expect(notAsked([...call, address, word, "--ignore-netrc"])?.why).toBe(
			`its command gives ${program} a word that asks for another method (${word}), which a server may go by whatever method is sent; a room's ask names its method where ${program} takes one, and asks for no other`,
		);
	});

	// What httpie writes into a header as it is given: the name it
	// signs in with under a digest, a bearer's token and a form's
	// boundary. httpie 3.2.4 sent `a\n X-Evil` as a second line of
	// the header (measured); xh 0.26.3 sent nothing.
	it.each([
		[["http", "-A", "digest"], "-a", "a\n X-Evil: 1:pw"],
		[["https"], "--auth", "a\r\nX-Evil: 1:pw"],
		[["xh"], "--bearer", "x\n X-Evil: 1"],
		[["http", "--multipart"], "--boundary", "b\n X-Evil: 1"],
	])("refuses %j a line's end in what %s takes", (call, option, value) => {
		const program = call[0] ?? "";
		const address = `${program === "https" ? "" : "https://"}example.com/x`;
		const whole = [...call, option, value, address, "--ignore-netrc"];
		expect(notAsked(whole)?.why).toBe(
			`its command gives ${program} a line's end in what ${option} takes (${value}), and what follows it may be sent as a header the command doesn't name; a room's ask names its server in the address and its headers in the command`,
		);
	});

	it("lets a word by whose backslash stands before no mark", () => {
		const word = "a==1&\\_method\\=delete";
		const call = ["http", "GET", "https://example.com/x", word];
		expect(notAsked([...call, "--ignore-netrc"])).toBeUndefined();
	});

	it("lets httpie sign in with a name on one line", () => {
		const call = ["http", "-a", "a:pw", "https://example.com/x"];
		expect(notAsked([...call, "--ignore-netrc"])).toBeUndefined();
	});
});
