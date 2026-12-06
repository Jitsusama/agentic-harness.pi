/**
 * A fetching program's call that names a production project is
 * judged by the method the room's own list reads from its options,
 * which is the program's. The production guard reads a method from
 * the words by rules of its own, and most calls here that write are
 * ones it read as a read until 6 December, and the last still: a
 * cluster that opens with a digit, the first of two methods, a
 * value after an option it doesn't know, a form beside `--get`,
 * and a word of httpie's whose name it takes for no field (the
 * second to fourth rounds on #2820; curl 8.23 and
 * wget 1.25.0 sent the DELETE of `--output-dir -XGET -X DELETE`, of
 * `-4XDELETE` and of `--user-agent --method=GET --method=DELETE`
 * when measured). The rest it refuses itself, and they stand beside
 * to hold both orders of a pair; `-X DELETE -X GET` alone is a read
 * that is refused, since the list judges any method that is no read
 * wherever it stands.
 */

import { describe, expect, it } from "vitest";
import { refusedUnseen } from "../../../../lib/internal/secrets/room-ask-command.ts";
import { fetched } from "../../../../lib/internal/secrets/room-ask-programs.ts";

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
const BUCKETS = "https://storage.googleapis.com/storage/v1/b";
/** Projects whose names open as JSON's escapes do. */
const OPENS_AS_AN_ESCAPE = {
	projects: [{ id: "test-prod" }, { id: "note-prod" }, { id: "ua11ce-prod" }],
};
const HALVES = ["--json", "prod-", "--json", "project"];
const SPLIT = ["-d", "projectId=prod-", "--json", "project"];
const SPLIT_NUMBER = ["-d", "projectId=123456", "--json", "789012"];
const SPLIT_PAST = ["-d", "parent=projects%2Fprod-", "--json", "project"];
const SPLIT_BODY = [
	"--json",
	'{"logName":"projects/prod-',
	"--json",
	'project"}',
];

/** What a refusal says of httpie or xh written no method. */
function unsaid(program: string): string {
	return `its command has ${program} name a production project and writes no method before its address, where ${program} sends a POST if anything is sent; a read is written with GET or HEAD before its address, ${NOTHING}`;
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
	// joins, in the address or in a body, an empty file's piece or an
	// escape cut in two between them; by a JSON escape in a body,
	// which httpie and xh send as written in a `:=` word and by
	// `--raw`; and glued to curl's short option.
	it.each([
		[["curl", "-G", "-X", "DELETE", ...SPLIT, TRANSFER]],
		[["curl", "-G", "-X", "DELETE", ...SPLIT_NUMBER, TRANSFER]],
		[["curl", "-G", "-X", "DELETE", ...SPLIT_PAST, TRANSFER]],
		[["curl", ...SPLIT_BODY, LOGS]],
		[["curl", "-d", '{"p":"prod-', "--json", 'project"}', LOGS]],
		[
			[
				"curl",
				"--json",
				'{"p":"prod-',
				"--json",
				"@/dev/null",
				"--json",
				'project"}',
				LOGS,
			],
		],
		[
			[
				"curl",
				"-d",
				"p=prod-",
				"--json",
				"@./empty",
				"--json",
				"project",
				LOGS,
			],
		],
		[["curl", "-d", "p=prod%2", "--json", "Dproject", LOGS]],
		[["curl", "--json", '{"p":"prod\\u00', "--json", '2dproject"}', LOGS]],
		[["sh", "-c", `curl --json '{"p":"prod-' --json 'project"}' ${LOGS}`]],
		[["curl", "-X", "POST", "-d", '{"p":"projects/prod\\u002dproject"}', LOGS]],
		[["curl", "--json", '{"query":"DROP TABLE\\nprod-project.ds.t"}', LOGS]],
		[["curl", "--json", '{"query":"DROP TABLE\\tprod-project.ds.t"}', LOGS]],
		[
			[
				"http",
				"POST",
				LOGS,
				'p:="projects/prod\\u002Dproject"',
				"--ignore-netrc",
			],
		],
		[
			[
				"http",
				"POST",
				LOGS,
				'q:="DROP TABLE\\rprod-project.ds.t"',
				"--ignore-netrc",
			],
		],
		[
			[
				"xh",
				"POST",
				LOGS,
				"--raw",
				'{"p":"prod\\u002dproject"}',
				"--ignore-netrc",
			],
		],
		[["curl", "--data-urlencode", "@/dev/null", ...HALVES, LOGS]],
		[["curl", "--data-urlencode", "p@/dev/null", ...HALVES, LOGS]],
		[["curl", "--json", "x", "--data-urlencode", "@./empty", ...HALVES, LOGS]],
		[["curl", "-d", "", ...HALVES, LOGS]],
		[["curl", "--json", '{"n":"%12345678901\\u0032"}', LOGS]],
		[
			[
				"xh",
				"POST",
				LOGS,
				"--raw",
				'{"n":"%12345678901\\u0032"}',
				"--ignore-netrc",
			],
		],
		[["curl", "-dprod-project", LOGS]],
		[["curl", "-sdprod-project", LOGS]],
		[["curl", "-X", "PUT", "-dprod-project", LOGS]],
	])("says %j would change production, which names it in no word", (call) => {
		expect(refusedUnseen(call, JUDGED, "SECRET")?.why).toBe(CHANGES);
	});

	it.each([
		[["curl", "-G", "-d", "p=Prod-", "--json", "project", TRANSFER]],
		[["curl", "-d", "p=Prod-", "--json", "project", TRANSFER]],
		[["curl", "-d", "p=PROD%2", "--json", "Dproject", TRANSFER]],
	])("holds a capital over two pieces of %j as one in a word", (call) => {
		expect(refusedUnseen(call, JUDGED, "SECRET")?.why).toBe(
			`its command names a production project past quotes or capitals, ${NOTHING}`,
		);
	});

	// A read whose only naming is the joined one, and pieces curl
	// joins with an `&` between, which name nothing.
	it.each([
		[["curl", "-G", ...SPLIT, TRANSFER]],
		[["curl", "--json", '{"p":"prod-', "-d", 'project"}', LOGS]],
		[["curl", "-d", "p=prod-", "-d", "project", LOGS]],
	])("lets %j by", (call) => {
		expect(refusedUnseen(call, JUDGED, "SECRET")).toBeUndefined();
	});

	// The README's one stated limit of these readings: `\u0025` is a
	// percent sign to a server that reads the body as JSON, and only
	// one that read the value by percent after that would see a name.
	it("lets by a body whose JSON escapes spell a name by percent", () => {
		const call = ["curl", "--json", '{"p":"prod\\u00252Dproject"}', LOGS];
		expect(refusedUnseen(call, JUDGED, "SECRET")).toBeUndefined();
	});

	// Each reading stands beside the one before it: a backslash a
	// server keeps before a name that opens as an escape does (`\\t`,
	// `\\n`, `\\uXXXX`) is no escape, and read as one alone the name
	// loses its head (HBZALA's probe of cf4ae3cd).
	// A JSON reader takes a pair of
	// backslashes as one, which opens no escape with the letter after
	// it (the eighth round on #2820).
	it.each([
		[["curl", "-d", "q=a%5Ctest-prod", LOGS]],
		[["curl", "-d", "path=C%3A%5Cnote-prod%5Cx", LOGS]],
		[["curl", "-d", "q=a%5Cua11ce-prod", LOGS]],
		[["curl", "-X", "DELETE", `${LOGS}?q=a%5Ctest-prod`]],
		[["curl", "-X", "DELETE", `${BUCKETS}/x%5Ctest-prod/o/y`]],
		[["curl", "--json", '{"q":"a\\u005ctest-prod"}', LOGS]],
		[["curl", "--json", '{"q":"a\\\\t\\u0065st-prod"}', LOGS]],
		[["curl", "--json", '{"q":"DROP TABLE\\ntest-prod.ds.t"}', LOGS]],
		[["curl", "--json", '{"q":"DROP TABLE\\tnote-prod.ds.t"}', LOGS]],
		[["curl", "--json", '{"q":"a\\\\ua11ce\\u002dprod"}', LOGS]],
		[["http", "POST", LOGS, 'q:="a\\\\ua11ce\\u002dprod"', "--ignore-netrc"]],
		[["curl", "-d", "q=a%5C%5Cua11ce%5Cu002dprod", LOGS]],
		[["curl", "--json", '{"q":"DROP TABLE\\ntest-prod%41"}', LOGS]],
		[["curl", "-4XDELETE", `${BUCKETS}/x%5Ctest-prod/o/y`]],
		[["sh", "-c", `curl -d q=a%5Ctest-prod ${LOGS}`]],
	])("says %j would change a project named as an escape opens", (call) => {
		expect(refusedUnseen(call, OPENS_AS_AN_ESCAPE, "SECRET")?.why).toBe(
			CHANGES,
		);
	});

	it("holds xh to a written method where one reading alone names the project", () => {
		const call = ["xh", LOGS, 'a b:="x\\u005ctest-prod"', "--ignore-netrc"];
		expect(refusedUnseen(call, OPENS_AS_AN_ESCAPE, "SECRET")?.why).toBe(
			unsaid("xh"),
		);
	});

	// The guard says each of these first now, so the list's own
	// reading of it is asked here.
	it.each([
		[["curl", "-d", "{}", "--output-dir", "-G", PROD], "POST"],
		[["curl", "-4XDELETE", PROD], "DELETE"],
		[[...WGET, "--method=GET", "--method=DELETE", PROD], "DELETE"],
		[
			[...WGET, "--user-agent", "--method=GET", "--method=DELETE", PROD],
			"DELETE",
		],
	])("reads the method of %j by the list's own options", (call, method) => {
		expect(fetched(call)?.method).toBe(method);
	});

	// The guard refuses a body of wget's wherever it is sent, so the
	// method is read from the list's own answer.
	it("takes wget's -T for how long it waits, and no upload", () => {
		const call = [...WGET, "-T", "5", "--post-data", "{}", READ];
		expect(fetched(call)?.method).toBe("POST");
		expect(fetched(["curl", "-T", "./f.json", READ])?.method).toBe("PUT");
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
