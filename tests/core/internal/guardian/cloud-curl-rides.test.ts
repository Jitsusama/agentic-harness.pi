/**
 * How the production cloud gate holds a curl call a second request
 * may ride behind: a line's end in a word curl puts in the request's
 * head, a blank in a method, and a body's length or coding that
 * isn't curl's own count. Each was measured with curl 8.23.0 against
 * a listener that kept what came. The options' own lists are read in
 * cloud-curl.test.ts.
 */

import { describe, expect, it } from "vitest";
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

// The same round, F5 and F6: curl 8.23 puts a line's end on the wire
// as written from each of these (measured against a listener that
// kept what came), so a second request may ride behind the first, to
// the host the first goes to. No honest call has one, so it is held
// to every production project wherever that host may be Google's.
// What rides here names no project, so each comes of that alone.
describe("a curl call a second request may ride behind", () => {
	const END = "$'a\\nDELETE /v3/projects/other HTTP/1.1'";

	it.each([
		"-H",
		"-A",
		"-e",
		"-b",
		"-r",
		"-X",
		"--header",
		"--user-agent",
		"--referer",
		"--cookie",
		"--range",
		"--request",
		"--oauth2-bearer",
		"--request-target",
		"--proxy-header",
		"--aws-sigv4",
		"--haproxy-clientip",
		"--url",
	])("is a grave change to every production project, in %s", (option) => {
		const command = `curl ${option} ${END} ${project}`;
		// A method's blank is held in the word's other reading too.
		const readings = /^(-X|--request)$/.test(option) ? 2 : 1;
		expect(judge(command)?.grave).toHaveLength(readings);
		expect(judge(command)?.projects).toEqual(EVERY);
	});

	// curl 8.23 sent a line's end in what `--url-query` holds as
	// `%0A`, and refused one in its name or past a `+`, which it
	// leaves as written.
	it.each(["$'a\\nb=c'", "$'a\\nb@f'", "$'+a\\nb'"])(
		"is one in what `--url-query` leaves as written: %s",
		(query) => {
			const command = `curl --url-query ${query} ${project}`;
			expect(judge(command)?.grave).toHaveLength(1);
			expect(judge(command)?.projects).toEqual(EVERY);
		},
	);

	it.each(["$'a=b\\nc'", "$'=a\\nb'", "$'a\\nb'"])(
		"is none in what `--url-query` writes by its number: %s",
		(query) => {
			expect(judge(`curl --url-query ${query} ${project}`)).toBeNull();
		},
	);

	it.each([
		["a return", `curl -H $'X: a\\rb' ${project}`],
		["one past an `=`", `curl --header=$'X: a\\nb' ${project}`],
		["one past the letter", `curl -H$'X: a\\nb' ${project}`],
		["one in double quotes", `curl -H "X: a\nb" ${project}`],
	])("is one with %s", (_, command) => {
		expect(judge(command)?.projects).toEqual(EVERY);
	});

	it("is held to every project where Google's host names none", () => {
		expect(judge(`curl -H $'X: a\\nb' ${CRM}/v3/projects`)?.projects).toEqual(
			EVERY,
		);
		expect(
			judge("curl -A $'a\\nb' https://storage.googleapis.com/b")?.projects,
		).toEqual(EVERY);
	});

	it("is held to the project named alone at another's host, and to none where none is", () => {
		expect(
			judge("curl -H $'X: a\\nb' https://example.com/acme-prod")?.projects,
		).toEqual(["acme-prod"]);
		expect(judge("curl -H $'X: a\\nb' https://example.com/list")).toBeNull();
	});

	it("is none without the line's end", () => {
		expect(judge(`curl -H 'X: a' ${CRM}/v3/projects`)).toBeNull();
	});

	// The second request says its own host, so one of Google's past
	// the line's end is held as an address of Google's is.
	it("is held to every project where Google's host is said past the line's end", () => {
		expect(
			judge(
				"curl -H $'X: a\\r\\nHost: compute.googleapis.com' https://10.0.0.1/acme-prod",
			)?.projects,
		).toEqual(EVERY);
		expect(
			judge(
				"curl -X $'GET https://compute.googleapis.com/x HTTP/1.1\\r\\nA:' https://10.0.0.1/acme-prod",
			)?.projects,
		).toEqual(EVERY);
		// Between two lines' ends, with a tab after it.
		expect(
			judge(
				"curl -H $'X: a\\r\\nHost:\\tcompute.googleapis.com\\r\\nY: b' https://10.0.0.1/acme-prod",
			)?.projects,
		).toEqual(EVERY);
	});

	// With no blank after `Host:` the piece opens with it, and a
	// registry's bare name has no `.` before it to be found by.
	it("is held to every project where the `Host` line has no blank in it", () => {
		expect(
			judge("curl -H $'X: a\\r\\nHost:gcr.io' https://10.0.0.1/v2/")?.projects,
		).toEqual(EVERY);
		expect(
			judge("curl -H $'X: a\\r\\nHOST:gcr.io\\r\\nY: b' https://10.0.0.1/v2/")
				?.projects,
		).toEqual(EVERY);
		expect(
			judge("curl -H $'X: a\\r\\nHost:example.com' https://10.0.0.1/v2/"),
		).toBeNull();
	});

	// An option not known is read no further, but a line's end past
	// its `=` is one in the word after it, which is read as an address.
	it("is one past the `=` of an option curl 8.23 doesn't have", () => {
		expect(
			judge(
				"curl --heade=$'X: a\\r\\nHost: compute.googleapis.com' https://10.0.0.1/list",
			)?.projects,
		).toEqual(EVERY);
		expect(
			judge(
				"curl --heade $'X: a\\r\\nHost: compute.googleapis.com' https://10.0.0.1/list",
			)?.projects,
		).toEqual(EVERY);
		expect(
			judge(
				"curl --heade='Host: compute.googleapis.com' https://10.0.0.1/list",
			),
		).toBeNull();
	});

	// A body curl fills in is held where a word is a host of Google's,
	// and a piece of one is read only where a second request may ride.
	it("reads no piece of a word where none may ride", () => {
		expect(
			judge(
				"curl --variable b=x --expand-data '{{b}}' -H 'X-Note: storage.googleapis.com is down' https://example.com/acme-prod",
			)?.projects,
		).toEqual(["acme-prod"]);
	});

	// curl 8.23 sent none of these to the head, so an everyday `-w`
	// with its line's end stays a read. What `-u` names it wrote
	// `%0D%0A` beside `--aws-sigv4` and `--digest` too.
	it.each([
		`curl --aws-sigv4 aws:amz -u $'k\\r\\nX: y:s' ${project}`,
		`curl --digest --user $'k\\r\\nX: y:s' ${project}`,
		`curl -G --output $'a\\nb=c' ${project}`,
		`curl -w $'%{http_code}\\n' ${project}`,
		`curl -o $'a\\nb' ${project}`,
		`curl -u $'a\\nb' ${project}`,
		`curl --variable $'a=b\\nc' ${project}`,
		`curl --write-out $'%{http_code}\\n' ${project}`,
		`curl --output $'a\\nb' ${project}`,
		`curl --user $'a\\nb' ${project}`,
	])("is none in a word curl keeps from the head: %s", (command) => {
		expect(judge(command)).toBeNull();
	});

	// `-G` puts a body in the address as written, wherever it stands.
	it.each([
		`curl -G -d ${END} ${project}`,
		`curl -d ${END} -G ${project}`,
		`curl --get --data-raw ${END} ${project}`,
		`curl -G --json ${END} ${project}`,
		`curl -G --data ${END} ${project}`,
		`curl -G --data-ascii ${END} ${project}`,
		`curl -G --data-binary ${END} ${project}`,
	])("is one in a body `-G` moves to the address: %s", (command) => {
		expect(judge(command)?.grave).toHaveLength(1);
		expect(judge(command)?.projects).toEqual(EVERY);
	});

	// curl 8.23 leaves a `--data-urlencode` body's name as written:
	// what stands before its first `=`, or with none before its `@`.
	it.each([
		`curl -G --data-urlencode $'a\\nb=c' ${project}`,
		`curl --data-urlencode $'a\\nb=c' --get ${project}`,
		`curl -G --data-urlencode $'a\\nb@f' ${project}`,
		`curl -G --data-urlencode=$'a\\nb=c' ${project}`,
		`curl -G --data-urlencode $'a\\nb@f=c' ${project}`,
		`curl -G --data-urlencode $'n@a\\nb=c' ${project}`,
	])(
		"is one in the name of a body `-G` moves to the address: %s",
		(command) => {
			expect(judge(command)?.grave).toHaveLength(1);
			expect(judge(command)?.projects).toEqual(EVERY);
		},
	);

	it.each([
		`curl -G --data-urlencode $'=a\\nb' ${project}`,
		`curl -G --data-urlencode $'n=a\\nb' ${project}`,
		`curl -G --data-urlencode $'n@a\\nb' ${project}`,
		`curl -G --data-urlencode $'n=a@\\nb' ${project}`,
		`curl -G --no-get -d $'a\\nb' ${project}:getIamPolicy`,
		`curl --data-urlencode $'a\\nb=c' ${project}:getIamPolicy`,
	])(
		"is none in what curl writes by its number, or sends as a body: %s",
		(command) => {
			expect(judge(command)).toBeNull();
		},
	);

	it("is none in a body `-G` writes by its number, or moves in another transfer", () => {
		expect(judge(`curl -G --data-urlencode ${END} ${project}`)).toBeNull();
		expect(
			judge(`curl -d $'{\\n}' ${project}:getIamPolicy --next -G ${project}`),
		).toBeNull();
	});

	// curl 8.23 sent `Content-Length: 0` and the whole body after it,
	// which a server reads as the next request.
	it.each([
		`curl -H 'Content-Length: 0' -d 'DELETE /v3/projects/other HTTP/1.1' ${project}:getIamPolicy`,
		`curl -X GET -H 'content-length:0' -d x ${project}`,
		`curl --header 'Content-Length: 5' --data-binary @f ${project}`,
		`curl --proxy-header 'Content-Length: 0' -F a=b ${project}`,
		`curl -T f -H 'Content-Length: 0' ${project}`,
		`curl -H 'Content-Length : 0' -d x ${project}`,
		`curl -H ' Content-Length: 0' -d x ${project}`,
		// An empty one, and none: the body goes with no count before it.
		`curl -H 'Content-Length;' -d x ${project}`,
		`curl -H 'Content-Length:' -d x ${project}`,
		// curl sends these beside its own count, the body as it is.
		`curl -H 'Transfer-Encoding: identity' -d x ${project}`,
		`curl -H 'Transfer-Encoding: xchunked' -d x ${project}`,
		`curl -H 'Transfer-Encoding: chunkedx' -d x ${project}`,
		`curl -H 'Transfer-Encoding : chunked' -d x ${project}`,
		`curl -H 'Transfer-Encoding;' -d x ${project}`,
		// A `chunked` curl 8.23 didn't chunk the body for: a blank before
		// the name, a blank that is no space or tab, or said to a proxy.
		`curl -H ' Transfer-Encoding: chunked' -d x ${project}`,
		`curl -H 'Transfer-Encoding:\u00a0chunked' -d x ${project}`,
		`curl -H 'Transfer-Encoding:\vchunked' -d x ${project}`,
		`curl -H 'Transfer-Encoding: chunked\f' -d x ${project}`,
		`curl --proxy-header 'Transfer-Encoding: chunked' -d x ${project}`,
		`curl --expand-header 'Content-Length: 0' -d x ${project}`,
		// The shell fills the opening with nothing, and curl gets the rest.
		`curl -H "\${e}Content-Length: 0" -d x ${project}`,
		`curl -H "$e""Content-Length: 0" -d x ${project}`,
		`curl -H " \${a}$b Transfer-Encoding: gzip" -d x ${project}`,
		// Or any other part of the name, by whatever it fills with.
		`curl -H "Content-\${e}Length: 0" -d x ${project}`,
		`curl -H "Con"$e"tent-Length: 0" -d x ${project}`,
		`curl -H "$(:)Content-Length: 0" -d x ${project}`,
		`curl -H "\`:\`Content-Length: 0" -d x ${project}`,
		`curl -H "$*Content-Length: 0" -d x ${project}`,
		`curl -H "$1Content-Length: 0" -d x ${project}`,
		`curl -H "\${a:-\${b}}Content-Length: 0" -d x ${project}`,
		`curl -H "$((0))Transfer-\${e}Encoding$e: gzip" -d x ${project}`,
		// A fill may hold a brace, and no backslash is left to say which
		// `}` ends it; a brace spreads to any letters.
		`curl -H "\${e%\\}}Content-Length: 0" -d x ${project}`,
		`curl -H "\${a+{}Content-Length: 0" -d x ${project}`,
		`curl -H "Content-\${x-Length}: 0" -d x ${project}`,
		`curl -H C{o..o}'ntent-Length: 0' -d x ${project}`,
		`curl -H Conten{t..t}-Length:0 -d x ${project}`,
		// A variable's name may be the header's letters, or hold them,
		// or what ends the name.
		`curl -H "$Content-Length: 0" -d x ${project}`,
		`curl -H "Content-$Length: 0" -d x ${project}`,
		`curl -H "Content-Length $e: 0" -d x ${project}`,
		`curl -H "Content-Length$rest" -d x ${project}`,
		`curl -H "Content-Length$colon 0" -d x ${project}`,
		// A fill may hold what ends the name, whatever is written past it.
		`curl -H "Content-Length$c 0;" -d x ${project}`,
		`curl -H "Transfer-Encoding\${c:-:} gzip;q=1" -d x ${project}`,
		`curl -H "Content-\${KIND}Type: $TYPE" -d x ${project}`,
		// A fill is read as far as it may reach: past each fill inside
		// it, and to the word's last `}` where a quote or a backslash
		// may have kept one.
		`curl -H "\${e:+\${e}x}Content-Length: 0" -d x ${project}`,
		`curl -H "\${a:+\${b}:}Content-Length: 0" -d x ${project}`,
		`curl -H "\${x:+"}"x}Content-Length: 0" -d x ${project}`,
		// The header's letters written in a default or a list are
		// written, however whole the fill is.
		`curl -H "\${x:-Content-Length: 0}" -d x ${project}`,
		`curl -H "\${x:-CONTENT-LENGTH: 0}" -d x ${project}`,
		`curl -H "\${x:-Content-}Length: 5" -d x ${project}`,
		`curl -H "\${x/*/Content-Length}: 5" -d x ${project}`,
		`curl -H "\${x:-Content-L$'\\x65'ngth: 0}" -d x ${project}`,
		`curl -H {Content-,}{Length,}:5 -d x ${project}`,
		`curl -H{Content,}-{Length,}:0 -d x ${project}`,
		`curl -H Content-Length:{1..3} -d x ${project}`,
		// A `${` nothing closes: bash reads on past the word's end for
		// its `}`, so the word isn't the one bash makes.
		`curl -H '\${x:-xContent-Length: 0' -d x ${project}`,
		`curl -H "\${x:+"a b"}Content-Length: 0" -d x ${project}`,
		`curl -H "\${x:+" "}Content-Length: 0" -d x ${project}`,
		`curl -H "\${x%"a b"}Content-Length: 0" -d x ${project}`,
		// A `}` a backslash kept, an index in an index, a `]` that is
		// a `[…]`'s first member.
		`curl -H "\${x:+\\}X{}Content-Length: 5" -d x ${project}`,
		`curl -H "\${a[\${b[1]}]}Content-Length: 0" -d x ${project}`,
		`curl -H '[]C]ontent-Length:5' -d x ${project}`,
		// As bash takes a `$'…'`, each letter by its number too.
		`curl -H $'Content-L\\x65ngth: 0' -d x ${project}`,
		`curl -H $'Content-Length\\x3a 0' -d x ${project}`,
		`curl -H Content-$'L'ength:0 -d x ${project}`,
		`curl -H {Content-Length,x}:0 -d x ${project}`,
		`curl -H "\${a:-Content}-\${b:-Length}: 0" -d x ${project}`,
		`curl -H [C]ontent-Length:0 -d x ${project}`,
		// An index, a `]` a class opens with, a `}` a quote kept.
		`curl -H "\${a[1]:-Content-Length: 0}" -d x ${project}`,
		`curl -H '[!]C]ontent-Length:5' -d x ${project}`,
		`curl -H Content-{'}',}Length:0 -d x ${project}`,
		// A default or a list that is one part of the name, or one item.
		`curl -H "\${x:-y}-Length: 0" -d x ${project}`,
		`curl -H {x,Content-Length}:0 -d x ${project}`,
		`curl -H {Content,x}-{Length,y}:0 -d x ${project}`,
		`curl -H "\${x:-\${y:-Content-Length}}: 0" -d x ${project}`,
		// A list with a run in it, one with a brace in a later item, and a
		// class or a fill with no letter in it as the name's own letter.
		`curl -H {Content-Length,a..b}:0 -d x ${project}`,
		`curl -H {Content-Length,{y}x}:0 -d x ${project}`,
		`curl -H Content-Lengt[h]:0 -d x ${project}`,
		`curl -H "Content-L\${x%y}: 0" -d x ${project}`,
		`curl -H "Content-L\${x:-y}: 0" -d x ${project}`,
		// A list is the shell's, so its nought is no plain nought.
		`curl -H {Content-Length,x}:0 ${project}`,
		// A brace in a list's item, and a `${` nothing closes.
		`curl -H {x,{y}Content-Length}:0 -d x ${project}`,
		`curl -H "\${x Content-Length: 0" -d x ${project}`,
		// What `/` puts, and a run.
		`curl -H "\${x/a/Content-Length}: 0" -d x ${project}`,
		`curl -H "Content-\${x/a/b}Length: 0" -d x ${project}`,
		`curl -H Content-{a..c}Length:0 -d x ${project}`,
		// A positional is one digit, and the letters after it are the header's.
		`curl -H "$1Content-$2Length: 0" -d x ${project}`,
		`curl -H "$e"h:0 -d x ${project}`,
		`curl -H "$e"\\\nContent-"$e"\\\nLength:0 -d x ${project}`,
		// As bash takes a `$'…'`.
		`curl -H $'Content-Length: 0' -d x ${project}`,
		`curl -H "$eContent-Length: 0" -d x ${project}`,
		`curl -H "$@Content-Length: 0" -d x ${project}`,
		`curl -H "$#Content-Length: 0" -d x ${project}`,
		`curl -H "$!Content-Length: 0" -d x ${project}`,
		`curl -H "$-Content-Length: 0" -d x ${project}`,
		`curl -H 'CONTENT-LENGTH: 5' -d x ${project}`,
		// What may name a file, or a brace nothing closes.
		`curl -H Content-Len[xg]th:0 -d x ${project}`,
		`curl -H Content-Len[\\]g]th:0 -d x ${project}`,
		`curl -H Content-Len?th:0 -d x ${project}`,
		`curl -H Content-L*:0 -d x ${project}`,
		// A quote or a backslash ends a variable's name, so each letter
		// after it is the header's.
		`curl -H "$e""Content""$e""-""$e""Length: 0" -d x ${project}`,
		`curl -H $e"Content"$e'-'$e\\Length:\\ 0 -d x ${project}`,
		`curl -H "$e"Content-Length:0 -d x ${project}`,
		`curl -H "Transfer-$rest" -d x ${project}`,
		// With no body, a length that isn't nought: a server counts the
		// next request's head as that body (measured: curl 8.23 sent the
		// next on the same connection).
		`curl -H 'Content-Length: 31' ${project} --next -d x ${project}`,
		`curl -H 'Content-Length: 00' ${project}`,
		`curl -H 'Content-Length;' ${project}`,
		`curl -H ' Transfer-Encoding: chunked' ${project}`,
		// What a command fills in past the nought is no plain nought.
		`curl -H "Content-Length: 0$(echo 9)" ${project}`,
		`curl -H "Content-Length: 0\`echo 9\`" ${project}`,
		// In the transfer that sends the body.
		`curl ${project} --next -H 'Content-Length: 0' -d x ${project}`,
	])(
		"is one where a header says a body's length that isn't curl's own: %s",
		(command) => {
			// Said once for each reading that finds it: one call.
			expect(new Set(judge(command)?.grave).size).toBe(1);
			expect(judge(command)?.projects).toEqual(EVERY);
		},
	);

	// Each is read more ways than one, and is one in each.
	it.each([
		`curl -H \${x:+'}'x'{'}Content-Length:0 -d x ${project}`,
		`curl -H \${x:+"}"x"{"}Content-Length:0 -d x ${project}`,
		`curl -H \${x:+\\}x\\{}Content-Length:0 -d x ${project}`,
		// Past a default, a list or what takes no letter, with no `{` between.
		`curl -H \${x:+'}'x}Content-Length:0 -d x ${project}`,
		`curl -H {a,'}'x}Content-Length:0 -d x ${project}`,
		`curl -H \${x%'}'abc}Content-Length:0 -d x ${project}`,
		`curl -X $'DELETE\\n/v3/folders/5?' ${project}`,
		`curl -X $'GET\\x20/v3/folders/5?' ${CRM}/v3/projects/acme-dev`,
	])(
		"is one where a quote or a backslash keeps a `}` or a line's end: %s",
		(command) => {
			expect(judge(command)?.projects).toEqual(EVERY);
		},
	);

	// A shell that isn't bash takes a `$'…'` as a `$` written before a
	// quoted word, which fills nothing in and spells neither name.
	it.each([
		`$'Accept-Encoding: gzip'`,
		`$'Content-Encoding: gzip'`,
		`$'X-Upload-Content-Length: 5'`,
		`$'Transfer-Encoding:\\tchunked'`,
		`$'Content-Length: 0'`,
	])("is none for an everyday `$'…'` header: %s", (header) => {
		expect(judge(`curl -H ${header} ${project}`)).toBeNull();
	});

	it("reads a `[` no farther than its `]`, and a `{` than its `}`", () => {
		expect(judge(`curl -H '[a]ccept: {x}' ${project}`)).toBeNull();
		expect(judge(`curl -H '{a}ccept: [x]' ${project}`)).toBeNull();
	});

	// Bash spreads neither, so each is a letter of another name.
	it.each([
		"'[xContent-Length: 0'",
		"'{xContent-Length: 0'",
		"'{Content-Length: 0'",
	])("is none for a `[` or a `{` nothing closes: %s", (header) => {
		expect(
			judge(`curl -H ${header} -d '{}' ${project}:getIamPolicy`),
		).toBeNull();
	});

	it.each([
		`"$e@headers.txt"`,
		`"\${x:-@h}"`,
		"{@h,x}",
		`"\${x:+"@h" }"`,
		// A quote bash reads inside a `${`, which opens what it holds.
		`"\${x:-$'@h'}"`,
		`"\${x:-$"@h"}"`,
	])("is one for a file of headers the shell may name: %s", (header) => {
		const found = judge(`curl -H ${header} ${project}`)?.grave;
		// Said once for each reading that finds it: one call.
		expect(new Set(found).size).toBe(1);
	});

	// A name a quote ends is handed on in braces, which curl spreads.
	it("is a grave change where a variable may spell the override's name", () => {
		expect(
			judge(`curl -X POST "${project}?$httpMethod"'=DELETE'`)?.grave,
		).toHaveLength(1);
	});

	it("is one for a file of headers, which may hold any", () => {
		expect(judge(`curl -H @headers.txt ${project}`)?.grave).toHaveLength(1);
		expect(judge(`curl --proxy-header=@h ${project}`)?.grave).toHaveLength(1);
		expect(judge(`curl -H 'X: @h' ${project}`)).toBeNull();
	});

	it("reads a header of `[` alone once, each no class", {
		timeout: 5_000,
	}, () => {
		const open = "[".repeat(300_000);
		expect(
			judge(`curl -H '${open}' -d '{}' ${project}:getIamPolicy`),
		).toBeNull();
	});

	it("is one however deep a fill is nested, read once", () => {
		const deep = `${"${".repeat(20000)}${"}".repeat(20000)}`;
		expect(
			judge(`curl -H "${deep}Content-Length: 0" -d x ${project}`)?.projects,
		).toEqual(EVERY);
	});

	it("is none with a plain `chunked`, which curl chunks the body for", () => {
		// With no body curl 8.23 sent an empty chunked one (`0`, then an
		// empty line), which ends where the request does.
		expect(judge(`curl -H 'Transfer-Encoding: chunked' ${project}`)).toBeNull();
		expect(
			judge(
				`curl -H 'Transfer-Encoding: chunked' -d '{}' ${project}:getIamPolicy`,
			),
		).toBeNull();
		expect(
			judge(
				`curl -H 'transfer-encoding:CHUNKED ' -d '{}' ${project}:getIamPolicy`,
			),
		).toBeNull();
		expect(
			judge(
				`curl --header 'Transfer-Encoding:\tchunked\t' -d '{}' ${project}:getIamPolicy`,
			),
		).toBeNull();
		expect(
			judge(
				`curl -H 'Transfer-Encoding-Hint: gzip' -d '{}' ${project}:getIamPolicy`,
			),
		).toBeNull();
	});

	it("is held where the call goes, as a line's end is", () => {
		const length = "curl -H 'Content-Length: 0' -d";
		expect(
			judge(`${length} x https://example.com/acme-prod`)?.projects,
		).toEqual(["acme-prod"]);
		expect(judge(`${length} x https://example.com/list`)).toBeNull();
		expect(
			judge(
				`${length} $'DELETE /x HTTP/1.1\\r\\nHost: compute.googleapis.com\\r\\n\\r\\n' https://10.0.0.1/list`,
			)?.projects,
		).toEqual(EVERY);
	});

	// What a variable holds no word shows: a header it holds whole is
	// anyone's, and one whose written letters can't lie in either name
	// is no length whatever is filled in.
	it.each([
		`"$AUTH"`,
		`"$NAME: 0"`,
		`"\${PREFIX}-Id: $ID"`,
		`"$FIRST-$SECOND: 0"`,
		`"X-\${KIND}Type: $TYPE"`,
		`"X-Trace-$REST"`,
		// A fill with no letter written in it past its name is as plain.
		`"\${AUTH:?}"`,
		`"\${!NAME}"`,
		`"\${#NAME}"`,
		`"\${NAME}: \${VALUE}"`,
		`"\${AUTH:-}"`,
		`"\${AUTH:0:64}"`,
		`"\${HEADERS[0]}"`,
		`"$10"`,
		`"$NAME: \\"\${VALUE}\\""`,
		`"Authorization: Bearer \${TOKEN:-none}"`,
		`'X-Json: {"Content-Length": 0}'`,
		`'Content-Len: 0'`,
		`"X-$eContent-Length: 0"`,
		`"Content-Type: $TYPE"`,
		`"Authorization: Bearer $(gcloud auth print-access-token)"`,
		// A default is letters written: only a name's own are held.
		`"\${AUTH:-$FALLBACK}"`,
		`"\${HEADERS[$i]}"`,
		`"\${AUTH:?set AUTH}"`,
		`"\${ACCEPT:-Accept: application/json}"`,
		`"\${CT:-Content-Type: application/json}"`,
		`"X-Filter: {\\"a\\":1}"`,
		`"X: \\$y"`,
		"a@h",
		// A name ends at its first `:`, whatever stands past it.
		`'Content-: Length: 0'`,
		`"X-\${x:-y}: Content-Length: 0"`,
		`"\${x:-Accept}: {Content-Length,0}"`,
		// A fill past a mark written spells no letter before the mark.
		`"$A-\${B}Content-Length: 0"`,
		// A variable's name runs to its last letter, and a run to its `}`.
		`"$Length: 0"`,
		`'{1..3}: Content-Length: 0'`,
		// A `[` nothing closes is no letter of the name's.
		`'[ontent-Length: 0'`,
		// An `@` a blank or a class stands before names no file.
		`' @h'`,
		`'[@]h'`,
		// An `@` past a letter written opens no word.
		`"x\${y:-@h}"`,
		"{x@h,y}",
	])(
		"is none where the shell fills in no part of such a name: %s",
		(header) => {
			expect(
				judge(`curl -H ${header} -d '{}' ${project}:getIamPolicy`),
			).toBeNull();
		},
	);

	// curl 8.23 sent the method as written, so what follows a blank in
	// one is the path: `-X 'GET /other?'` sent `GET /other? /p`.
	it.each([
		`curl -X 'DELETE /v3/folders/5?' ${CRM}/v3/projects/acme-dev`,
		`curl -X 'GET /v3/folders/5?' ${CRM}/v3/projects/acme-dev`,
		`curl -X 'DELETE ' ${CRM}/v3/projects/acme-dev`,
		`curl --request=' GET' ${CRM}/v3/projects/acme-dev`,
		`curl --request 'GET\t' ${CRM}/v3/projects/acme-dev`,
		// A blank the shell may fill in beside the letters written.
		`curl -X "DELETE\${IFS:0:1}/v3/folders/5?" ${CRM}/v3/projects/acme-dev`,
		`curl -X "GET$rest" ${CRM}/v3/projects/acme-dev`,
		// One written in what the shell fills in or spreads.
		`curl -X "\${x:-DELETE /v3/folders/5?}" ${CRM}/v3/projects/acme-dev`,
		`curl -X {'DELETE /v3/folders/5?',GET} ${CRM}/v3/projects/acme-dev`,
		`curl -X "\${METHOD:-GET }" ${CRM}/v3/projects/acme-dev`,
		// One the shell fills in inside a default, or between two.
		`curl -X "\${x:-DELETE\${IFS:0:1}/v3/folders/5?}" ${CRM}/v3/projects/acme-dev`,
		`curl -X "\${x:-DELETE$'\\x20'/v3/folders/5?}" ${CRM}/v3/projects/acme-dev`,
		`curl -X "\${m:-DELETE}\${IFS:0:1}\${p:-/other?}" ${CRM}/v3/projects/acme-dev`,
		`curl -X "\${m/a/DELETE}" ${CRM}/v3/projects/acme-dev`,
		`curl -X "GET\${x" ${CRM}/v3/projects/acme-dev`,
		`curl -X GET{1..2} ${CRM}/v3/projects/acme-dev`,
		// A `${` nothing closes, which bash reads on past the blank.
		`curl -X "\${x:+"DELETE /v3/folders/5?"}" ${CRM}/v3/projects/acme-dev`,
		// A line's end is one.
		`curl -X 'GET\n' ${CRM}/v3/projects/acme-dev`,
		`curl -sX 'GET x' ${CRM}/v3/projects/acme-dev`,
		`curl ${CRM}/v3/projects/acme-dev --next --expand-request 'GET x' ${CRM}/v3/projects/acme-dev`,
	])(
		"is a grave change to every production project with a blank in a method: %s",
		(command) => {
			// Said once for each reading that finds it: one call.
			expect(new Set(judge(command)?.grave).size).toBe(1);
			expect(judge(command)?.projects).toEqual(EVERY);
		},
	);

	// A method the shell fills in whole is anyone's, as a header is.
	it.each([
		`"$METHOD"`,
		`"\${METHOD:-PATCH}"`,
		`"$A$B"`,
		"{PUT,PATCH}",
		`"\${METHOD}"`,
		`"\${METHOD:?}"`,
		`"$(echo PATCH)"`,
		"{1..2}",
	])(
		"is a plain change with a method the shell fills in whole: %s",
		(method) => {
			expect(judge(`curl -X ${method} ${project}`)?.grave).toEqual([]);
		},
	);

	// Bash sends `GET`, and a shell that isn't bash `$GET`, which the
	// reading it had takes for a variable's: asked about as a method
	// the shell fills in whole is, and as no more.
	it("is a plain change for a method written as a `$'…'` with no blank in it", () => {
		expect(judge(`curl -X $'GET' ${project}`)?.grave).toEqual([]);
		expect(judge(`curl -X 'GET{a.b}' ${project}`)?.grave).toEqual([]);
	});

	it("is none where a header says there is no body and none is sent", () => {
		expect(
			judge(`curl -X POST -H 'Content-Length: 0' ${project}`)?.grave,
		).toEqual([]);
		expect(judge(`curl -H 'Content-Length: 0' ${project}`)).toBeNull();
		// The body is another transfer's.
		expect(
			judge(
				`curl -H 'Content-Length: 0' ${project} --next -d '{}' ${project}:getIamPolicy`,
			),
		).toBeNull();
		expect(
			judge(`curl -H 'X-Content-Length: 0' -d '{}' ${project}:getIamPolicy`),
		).toBeNull();
	});

	// A body goes past the head, where a line's end is its own.
	it.each([
		`curl -d $'{\\n}' ${project}:getIamPolicy`,
		`curl --compressed -d$'{\\n}' ${project}:getIamPolicy`,
		`curl --json $'{\\n}' ${project}:getIamPolicy`,
		`curl --data-raw $'{\\n}' ${project}:getIamPolicy`,
	])("is none in a body, so a read RPC still reads: %s", (command) => {
		expect(judge(command)).toBeNull();
	});

	it.each([
		`curl -F $'a=b\\nc' ${project}`,
		`curl --form $'a=b\\nc' ${project}`,
		`curl -d $'a\\nb' ${project}`,
	])("is none in a body, so a write stays a plain one: %s", (command) => {
		expect(judge(command)?.grave).toEqual([]);
		expect(judge(command)?.projects).toEqual(["acme-prod"]);
	});
});
