/**
 * A session on another machine writes a fetching program's address
 * so that its names are the ones read: no letter, digit or `-._~` by
 * its number, which a server reads as the letter (and httpie and
 * wget send as it), and no call of Google's by its RPC name, which
 * names all it changes in a body. And what httpie or xh puts beside
 * its address is read as the address is: a word for a method asked
 * for, a sign-in name for a line's end. Measured on curl 8.23, wget
 * 1.25.0, httpie 3.2.4 and xh 0.26.3: `projects/prod%2Dproject`
 * reached a local listener as written from curl and xh and as
 * `projects/prod-project` from the other two.
 */

import { describe, expect, it } from "vitest";
import { refusedUnseen } from "../../../../lib/internal/secrets/room-ask-command.ts";
import { notAsked } from "../../../../lib/internal/secrets/room-ask-programs.ts";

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

	it("is refused at the door before a production project is sought", () => {
		const address = `${COMPUTE}/projects/prod%2Dproject/zones/z/instances/i`;
		const judged = {
			projects: [{ id: "prod-project", number: "123456789012" }],
		};
		const unseen = refusedUnseen(
			["curl", "-X", "DELETE", address],
			judged,
			"SECRET",
		);
		expect(unseen?.why).toContain("a letter written by its number (%2D)");
	});

	// curl's --get puts its data in the address as written, but what
	// --data-urlencode takes after its `=`, which it escapes again.
	it.each([
		[["-d", "project=prod%2Dproject"], "project=prod%2Dproject", "%2D"],
		[["--json", "p=%41"], "p=%41", "%41"],
		[["--data-urlencode", "pro%6Aect=x"], "pro%6Aect=x", "%6A"],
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
	])("refuses a write to %s, a call by its RPC name", (address) => {
		const why = notAsked(["curl", "-X", "POST", "-d", "x", address])?.why;
		expect(why).toContain(
			"its command has curl send more than a read to one of Google's calls by its RPC name (",
		);
		expect(why).toContain(
			"which names what it changes only in a body nothing here reads, what stands over every project perhaps; a room's ask writes to Google's calls by their REST paths",
		);
	});

	it.each([["http"], ["xh"]])(
		"refuses %s's write by an RPC name",
		(program) => {
			const address = `${RESOURCES}/google.iam.v1.IAMPolicy/SetIamPolicy`;
			const call = [program, "POST", address, "--ignore-netrc"];
			expect(notAsked(call)?.why).toContain("by its RPC name (");
		},
	);

	// A read sends no body to name anything; another host's path is
	// its own; a REST path is read as it was; and a host that keeps
	// objects names them by any path.
	it.each([
		[["curl", `${RESOURCES}/%24rpc/a.B/Get`]],
		[["curl", "-X", "POST", "https://example.com/$rpc/a.B/C"]],
		[["curl", "-X", "POST", "https://example.com/a.B/C"]],
		[["curl", "-X", "POST", "https://storage.googleapis.com/a.b/C"]],
		[
			[
				"curl",
				"-X",
				"POST",
				"https://pubsub.googleapis.com/v1/projects/p/topics/t:publish",
			],
		],
		[["curl", "-X", "POST", `${RESOURCES}/v3/projects`]],
		[["curl", "-X", "POST", `${RESOURCES}/v1.1/things/Other`]],
	])("lets %j by", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	// A lone dot after `projects/` names no project, in the path
	// that is a project's own under `admin/` too: each program sends
	// `admin/v2/projects/`, every project's (the third round on
	// #2817). A dot before a project's name is taken out and the
	// path is that project's; where what follows the path is read,
	// such a path is read whole and refused, which is the safe side
	// of a spelling nobody needs.
	const SIGN_IN = "https://identitytoolkit.googleapis.com/admin/v2/projects";
	it.each([
		[`${SIGN_IN}/.`],
		[`${SIGN_IN}/%2e`],
		[`${SIGN_IN}/./`],
		[`${RESOURCES}/v3/projects/./dev-x?parent=folders/1`],
	])("refuses a write to %s, which names no project", (address) => {
		expect(notAsked(["curl", "-X", "PATCH", address])?.why).toContain(
			"and a write there would change what stands over every project",
		);
	});

	it.each([[`${SIGN_IN}/dev-x/config`], [`${SIGN_IN}/./dev-x/config`]])(
		"lets a write to %s by, a project's own",
		(address) => {
			expect(notAsked(["curl", "-X", "PATCH", address])).toBeUndefined();
		},
	);

	// A word httpie or xh puts in the address is read for a method
	// asked for as the address is, past a `;` or an `&` in it: xh
	// sends `a;_method==delete` as `?a%3B_method=delete`, and a
	// server that reads the letter first would split there.
	it.each([
		[["xh", "get"], "a;_method==delete"],
		[["http", "GET"], "a==1&_method=delete"],
		[["https", "GET"], "a==1;$httpMethod=DELETE"],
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

	it("lets httpie sign in with a name on one line", () => {
		const call = ["http", "-a", "a:pw", "https://example.com/x"];
		expect(notAsked([...call, "--ignore-netrc"])).toBeUndefined();
	});
});
