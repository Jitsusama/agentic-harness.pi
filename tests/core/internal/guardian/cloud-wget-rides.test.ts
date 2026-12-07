/**
 * How the production cloud gate holds a wget call a second request
 * may ride behind: a line's end in a word wget puts in a request's
 * head, a blank in a method, and a body's length or coding that
 * isn't wget's own count, with a body or with none. Each was read on loopback with wget
 * 1.25.0, by a listener that keeps what came. The options' own
 * lists are read in cloud-wget.test.ts.
 */

import { describe, expect, it } from "vitest";
import { wgetUnread } from "../../../../lib/core/internal/guardian/cloud-wget.ts";
import { judgeProductionCloud } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// Made-up projects: which projects are production is the person's to
// say, in their own settings, never in this package.
const PROJECTS = [
	{ id: "acme-prod", number: "111122223333" },
	{ id: "acme-payments", number: "444455556666" },
];
const EVERY = ["acme-prod", "acme-payments"];

const judge = (command: string) =>
	judgeProductionCloud(command, { projects: PROJECTS });

const CRM = "https://cloudresourcemanager.googleapis.com";
const project = `${CRM}/v3/projects/acme-prod`;

// wget 1.25 sent each of these as written: a referrer's second line
// as a header of its own, a method's as the next request's first
// line, and a bare carriage return in a header or an agent. A
// header's or an agent's line feed it refuses, and such a call is
// held all the same.
describe("a line's end in a word wget puts in a request's head", () => {
	it.each([
		`wget --referer=$'a\\r\\nX: y' ${project}`,
		`wget --referer $'a\\nX: y' ${project}`,
		`wget --ref=$'a\\rb' ${project}`,
		`wget --method=$'GET /x HTTP/1.1\\r\\nX:' ${project}`,
		`wget --header=$'X: a\\rb' ${project}`,
		`wget --header $'X: a\\nb' ${project}`,
		`wget --user-agent=$'a\\rb' ${project}`,
		`wget -U $'a\\rb' ${project}`,
		`wget -qU$'a\\rb' ${project}`,
		`wget -e $'referer=a\\nb' ${project}`,
		`wget -e $'method=GET\\nX' ${project}`,
		`wget -e $'header=X: a\\rb' ${project}`,
		`wget -e $'useragent=a\\rb' ${project}`,
		// Past the `=` of an option wget 1.25 doesn't have, which
		// another wget may take for one that goes in the head.
		`wget --bogus=$'a\\rb' ${project}`,
	])("is held to every project at a host of Google's: %s", (command) => {
		const judged = judge(command);
		expect(judged?.projects).toEqual(EVERY);
		// One reading or two: a shell that isn't bash reads `$'` its own way.
		expect(judged?.grave).not.toHaveLength(0);
	});

	it("is held to the project the command names at another host", () => {
		expect(
			judge("wget --referer=$'a\\r\\nX: y' https://example.com/acme-prod")
				?.projects,
		).toEqual(["acme-prod"]);
		expect(
			judge("wget --referer=$'a\\r\\nX: y' https://example.com/list"),
		).toBeNull();
	});

	// The second request says its own host, so one of Google's past
	// the line's end is held as an address of Google's is.
	it("is held to every project where Google's host is said past the line's end", () => {
		expect(
			judge(
				"wget --referer=$'a\\r\\nHost: compute.googleapis.com' https://10.0.0.1/acme-prod",
			)?.projects,
		).toEqual(EVERY);
		expect(
			judge(
				"wget --referer=$'a\\r\\nHost:\\tcompute.googleapis.com\\r\\nY: b' https://10.0.0.1/acme-prod",
			)?.projects,
		).toEqual(EVERY);
		expect(
			judge(
				"wget -e $'referer=a\\nHost:\\tcompute.googleapis.com\\nY: b' https://10.0.0.1/acme-prod",
			)?.projects,
		).toEqual(EVERY);
	});

	it("is held so where no blank stands past `Host:`", () => {
		expect(
			judge(
				"wget --referer=$'a\\r\\nHost:gcr.io\\r\\nY: b' https://10.0.0.1/acme-prod",
			)?.projects,
		).toEqual(EVERY);
		expect(
			judge(
				"wget --referer=$'a\\r\\nhOST:compute.googleapis.com' https://10.0.0.1/acme-prod",
			)?.projects,
		).toEqual(EVERY);
		// A name that only ends so is no `Host`: the project the
		// address names is all it is held to.
		expect(
			judge("wget --referer=$'a\\r\\nGhost:gcr.io' https://10.0.0.1/acme-prod")
				?.projects,
		).toEqual(["acme-prod"]);
	});

	// The first request's own `Host`, and an address an option
	// wget 1.25 doesn't have may hold past its `=`, say where the
	// second goes as a word past the line's end does.
	it.each([
		"wget --header=Host:gcr.io --referer=$'a\\rb' https://10.0.0.1/acme-prod",
		"wget --hea=host:compute.googleapis.com -U $'a\\rb' https://10.0.0.1/acme-prod",
		"wget --bogus=https://compute.googleapis.com/x --referer=$'a\\rb' https://10.0.0.1/acme-prod",
		"wget --bogus=gcr.io --referer=$'a\\rb' https://10.0.0.1/acme-prod",
	])(
		"is held to every project where the call names Google's host: %s",
		(command) => {
			expect(judge(command)?.projects).toEqual(EVERY);
		},
	);

	it("reads no piece of a word where none may ride", () => {
		expect(
			judge(
				"wget --post-data=x --header 'X-Note: storage.googleapis.com is down' https://example.com/acme-prod",
			)?.projects,
		).toEqual(["acme-prod"]);
	});

	// wget 1.25 sent an address's as `%0A` and `%0D`, and the rest
	// go in no request's head.
	it.each([
		`wget $'${project}\\nx'`,
		`wget $'${project}?a=1\\r\\nHost: h'`,
		`wget -O $'a\\nb' ${project}`,
		`wget --output-document=$'a\\nb' ${project}`,
		`wget --http-user=$'a\\nb' ${project}`,
	])("is none in a word wget keeps from the head: %s", (command) => {
		expect(judge(command)).toBeNull();
	});

	// One word is one setting, however many lines it holds: wget
	// 1.25 refused this one, and ran no method of it.
	it("is none in what a setting that is no word of the head is set to", () => {
		expect(
			wgetUnread(["-e", "quiet=on\nmethod=DELETE", project]),
		).toBeUndefined();
	});
});

// wget 1.25 sent `--method 'GET /other?'` as `GET /OTHER? /p
// HTTP/1.1`: what follows the blank is the path.
describe("a blank in a wget call's method", () => {
	it.each([
		`wget --method='GET /other?' ${project}`,
		`wget --method $'GET\\t/other?' ${project}`,
		`wget -e 'method=GET /other?' ${project}`,
		// A blank the shell may fill in beside letters written.
		`wget --method="DELETE\${IFS:0:1}/other?" ${project}`,
		`wget --method=GET$s/other? ${project}`,
		`wget --method="GET$(printf ' ')/other?" ${project}`,
		// One written in what the shell fills in.
		`wget --method="\${METHOD:-GET }" ${project}`,
		`wget --method="\${x:-DELETE /other?}" ${project}`,
	])("is held to every project at a host of Google's: %s", (command) => {
		const judged = judge(command);
		expect(judged?.projects).toEqual(EVERY);
		// One reading or two: a shell that isn't bash reads `$'` its own way.
		expect(judged?.grave).not.toHaveLength(0);
	});

	it.each([`"$METHOD"`, `"\${METHOD:-GET}"`])(
		"is none in a method the shell fills in whole: %s",
		(method) => {
			expect(judge(`wget --method=${method} ${project}`)?.projects).toEqual([
				"acme-prod",
			]);
		},
	);

	it("is none in a method of letters, digits and dashes", () => {
		expect(judge(`wget --method=M-SEARCH ${project}`)?.projects).toEqual([
			"acme-prod",
		]);
	});
});

// wget 1.25 sent `Content-Length: 0`, or an empty one, in place of
// its own count with the whole body after it, which a server reads
// as the next request; and any `Transfer-Encoding` beside its own
// count with the body as it is. With no body it sent each as
// written too, where only a plain `Content-Length: 0` is so.
describe("a body's length or coding that isn't a wget call's own count", () => {
	it.each([
		`wget --header='Content-Length: 0' --post-data=x ${project}`,
		`wget --post-data=x --header 'content-length:0' ${project}`,
		`wget --header='Content-Length:' --post-file=f ${project}`,
		`wget --header=' Content-Length : 0' --post-data=x ${project}`,
		`wget --method=PUT --header='Content-Length: 0' --body-data=x ${project}`,
		`wget --method=PUT --hea='Content-Length: 0' --body-file=f ${project}`,
		`wget --header='Transfer-Encoding: chunked' --post-data=x ${project}`,
		`wget --header='transfer-encoding:gzip' --post-data=x ${project}`,
		`wget -e 'header=Content-Length: 0' --post-data=x ${project}`,
		`wget --header='Content-Length: 0' -e postdata=x ${project}`,
		// The shell fills the opening with nothing, and wget gets the rest.
		`wget --header="\${e}Content-Length: 0" --post-data=x ${project}`,
		`wget --header="$e""Content-Length: 0" --post-data=x ${project}`,
		`wget --header=" \${a}$b Transfer-Encoding: gzip" --post-data=x ${project}`,
		`wget --header="Content-$(true)Length: 0" --post-data=x ${project}`,
		`wget --header="Content-\${x:-}Length: 0" --post-data=x ${project}`,
		`wget --header="\${x:-}}Content-Length: 0" --post-data=x ${project}`,
		`wget --header=Content-{Length,Type}:0 --post-data=x ${project}`,
		`wget --header="C$a: 0" --post-data=x ${project}`,
		`wget --header="$e""Content""$e""-""$e""Length: 0" --post-data=x ${project}`,
		'wget --header="Content-`true`Length: 0" --post-data=x ' + project,
		// With no body: the next request's opening is read as this one's body.
		`wget --header='Content-Length: 5' ${project}`,
		`wget --header='Content-Length:' ${project}`,
		`wget --header='Content-Length: 00' ${project}`,
		`wget --header='Transfer-Encoding: chunked' ${project}`,
		`wget -e 'header=Content-Length: 5' ${project}`,
		`wget --method=DELETE --header='Content-Length: 5' ${project}`,
	])("is held to every project at a host of Google's: %s", (command) => {
		const judged = judge(command);
		expect(judged?.projects).toEqual(EVERY);
		// One reading or two: a shell that isn't bash reads `$'` its own way.
		expect(judged?.grave).not.toHaveLength(0);
	});

	it("is none in a plain `Content-Length: 0` with no body, or where the header only opens so", () => {
		expect(judge(`wget --header='Content-Length: 0' ${project}`)).toBeNull();
		expect(judge(`wget --header='content-length:0' ${project}`)).toBeNull();
		expect(
			judge(`wget --method=DELETE --header='Content-Length: 0' ${project}`)
				?.grave,
		).toHaveLength(1);
		expect(
			judge(`wget --header='Content-Length-Hint: 0' --post-data=x ${project}`)
				?.grave,
		).toHaveLength(0);
		expect(
			judge(`wget --header='X: Content-Length: 0' --post-data=x ${project}`)
				?.grave,
		).toHaveLength(0);
	});
});
