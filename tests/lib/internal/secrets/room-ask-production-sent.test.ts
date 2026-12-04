/**
 * A fetching program's call that names a production project is
 * judged by the method the room's own list reads from its options,
 * which is the program's. The production guard reads a method from
 * the words by rules of its own, and most calls here that write are
 * ones it reads as a read: a cluster that opens with a digit, the
 * first of two methods, a value after an option it doesn't know, a
 * form beside `--get`, and a word of httpie's whose name it takes
 * for no field (the second to fourth rounds on #2820; curl 8.23 and
 * wget 1.25.0 sent the DELETE of `--output-dir -XGET -X DELETE`, of
 * `-4XDELETE` and of `--user-agent --method=GET --method=DELETE`
 * when measured). The rest it refuses itself, and they stand beside
 * to hold both orders of a pair.
 */

import { describe, expect, it } from "vitest";
import { refusedUnseen } from "../../../../lib/internal/secrets/room-ask-command.ts";

const JUDGED = { projects: [{ id: "prod-project", number: "123456789012" }] };
const NOTHING =
	"and nothing that may reach production is asked for from another machine";
const CHANGES = `its command would change a production project, ${NOTHING}`;
const COMPUTE = "https://compute.googleapis.com/compute/v1";
const PROD = `${COMPUTE}/projects/prod-project/zones/z/instances/i`;
const ESCAPED = `${COMPUTE}/projects%2Fprod-project/zones/z/instances/i`;
const WGET = ["wget", "--no-netrc", "--max-redirect=0"];
/** One of Google's reads by a POST, which the guard lets a POST by to. */
const READ = `${PROD}:getIamPolicy`;
const OBJECT = "https://storage.googleapis.com/prod-project/x:getIamPolicy";
const TRANSFER = "https://storagetransfer.googleapis.com/v1/transferJobs/1";
const LOGS = "https://logging.googleapis.com/v2/entries:write";

/** What a refusal says of httpie or xh written no method. */
function unsaid(program: string): string {
	return `its command has ${program} name a production project and writes no method before its address, where ${program} sends a POST if anything is sent, ${NOTHING}`;
}

describe("what a fetching program sends to a production project", () => {
	it.each([
		[["curl", "-4XDELETE", PROD]],
		[["curl", "-#XPATCH", PROD]],
		[["curl", "-4d", "{}", PROD]],
		[["curl", "-X", "DELETE", "-4d", "-XGET", PROD]],
		[["curl", "-X", "DELETE", "--output-dir", "-XGET", PROD]],
		[["curl", "-X", "DELETE", "--output-dir", "%2DXGET", ESCAPED]],
		[["curl", "-d", "{}", "--output-dir", "-G", PROD]],
		[["curl", "-X", "GET", "-X", "DELETE", PROD]],
		[["curl", "-X", "DELETE", "-X", "GET", PROD]],
		[["curl", "-G", "-F", "a=b", `${PROD}/stop`]],
		[["curl", "-G", "-T", "./f.json", PROD]],
		[[...WGET, "--method=GET", "--method=DELETE", PROD]],
		[[...WGET, "--method=DELETE", "--method=GET", PROD]],
		[[...WGET, "--user-agent", "--method=GET", "--method=DELETE", PROD]],
		[[...WGET, "--post-data", "x", PROD]],
		[["http", "POST", `${ESCAPED}/stop`, "x=%3D1", "--ignore-netrc"]],
		[["xh", "delete", PROD, "--ignore-netrc"]],
		[["sh", "-c", `curl -4XDELETE ${PROD} -H "Authorization: Bearer $SECRET"`]],
	])("says %j would change production", (call) => {
		expect(refusedUnseen(call, JUDGED, "SECRET")?.why).toBe(CHANGES);
	});

	// A POST is the one write the guard may call a read, so it is the
	// method judged only where no other is written and nothing is
	// uploaded: a program goes by its last method, and a body under
	// a written GET is more than a read to the list.
	it.each([
		[["curl", "-X", "POST", "-4XDELETE", READ]],
		[["curl", "-X", "DELETE", "-X", "POST", READ]],
		[["curl", "-X", "POST", "-X", "DELETE", "--output-dir", "-XGET", READ]],
		[["curl", "-X", "PUT", "-d", "{}", READ]],
		[["curl", "-T", "./f.json", OBJECT]],
		[["curl", "-X", "POST", "-4XPUT", "-T", "./f.json", OBJECT]],
		[["curl", "-X", "POST", "-T", "./f.json", OBJECT]],
		[
			[
				...WGET,
				"--user-agent",
				"--method=GET",
				"--method=POST",
				"--method=DELETE",
				READ,
			],
		],
		[["curl", "-X", "GET", "-d", "{}", PROD]],
		[["curl", "-I", "-d", "{}", PROD]],
	])("says %j would change production, a read by a POST or not", (call) => {
		expect(refusedUnseen(call, JUDGED, "SECRET")?.why).toBe(CHANGES);
	});

	// A project named in no word of the command: over two pieces curl
	// joins in the address, and by a JSON escape in a body.
	it.each([
		[
			[
				"curl",
				"-G",
				"-X",
				"DELETE",
				"-d",
				"projectId=prod-",
				"--json",
				"project",
				TRANSFER,
			],
		],
		[
			[
				"curl",
				"-G",
				"-X",
				"DELETE",
				"-d",
				"projectId=123456",
				"--json",
				"789012",
				TRANSFER,
			],
		],
		[
			[
				"curl",
				"-X",
				"POST",
				"-d",
				'{"logName":"projects/prod\\u002dproject/logs/x"}',
				LOGS,
			],
		],
		[
			[
				"http",
				"POST",
				LOGS,
				"logName=projects/prod\\u002Dproject/logs/x",
				"--ignore-netrc",
			],
		],
	])("says %j would change production, which names it in no word", (call) => {
		expect(refusedUnseen(call, JUDGED, "SECRET")?.why).toBe(CHANGES);
	});

	// httpie and xh choose POST where anything is sent, a piped input
	// among it, and the guard sees no field in a word whose name
	// holds a space, a colon kept by a backslash, or an escape.
	it.each([
		[["http", `${PROD}/stop`, "a b=c", "--ignore-netrc"]],
		[["http", `${PROD}/stop`, "a\\:b=c", "--ignore-netrc"]],
		[["xh", `${ESCAPED}/stop`, "x%3D=1", "--ignore-netrc"]],
		[["http", `${PROD}/stop`, "--ignore-netrc"]],
		[["https", PROD.replace("https://", ""), "--ignore-netrc"]],
	])("refuses %j, which writes no method", (call) => {
		expect(refusedUnseen(call, JUDGED, "SECRET")?.why).toBe(
			unsaid(call[0] ?? ""),
		);
	});

	// A read is a read however it is written, a read by a POST among
	// them, which the guard's own list tells, and httpie's OPTIONS,
	// which its reading of httpie tells; and a write that names no
	// production project is not this rule's.
	it.each([
		[["curl", PROD]],
		[["curl", "-I", PROD]],
		[["curl", "-G", "-d", "filter=x", PROD]],
		[["curl", "-G", "-d", "filter=prod-", "--json", "project", PROD]],
		[["curl", "-d", "{}", READ]],
		[["curl", "-X", "POST", "-d", "{}", READ]],
		[["curl", "-X", "GET", "-d", "{}", READ]],
		[["http", "POST", READ, "--ignore-netrc"]],
		[["http", "OPTIONS", PROD, "--ignore-netrc"]],
		[[...WGET, PROD]],
		[[...WGET, "--method=GET", "--method=HEAD", PROD]],
		[["http", "GET", PROD, "--ignore-netrc"]],
		[["xh", "get", ESCAPED, "--ignore-netrc"]],
		[["curl", "-4XDELETE", `${COMPUTE}/projects/dev-x/zones/z/instances/i`]],
		[["http", `${COMPUTE}/projects/dev-x/zones`, "a b=c", "--ignore-netrc"]],
	])("lets %j by", (call) => {
		expect(refusedUnseen(call, JUDGED, "SECRET")).toBeUndefined();
	});
});
