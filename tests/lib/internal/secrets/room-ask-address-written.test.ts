/**
 * A session on another machine writes a fetching program's address
 * so that its names are the ones read: no letter, digit or `-._~` by
 * its number, which a server reads as the letter (and httpie and
 * wget send as it), and no call of Google's by its RPC name, which
 * names all it changes in a body. Measured on curl 8.23, wget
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
});
