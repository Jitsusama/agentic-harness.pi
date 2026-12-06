/**
 * How the production cloud gate reads a curl call's words, held to
 * curl's own word on each option, and the mends of the round on #2917.
 *
 * The lists here are curl 8.23.0's answers and not the guard's lists
 * read back. Each name was asked alone with no address, so nothing was
 * sent: `curl -q --NAME` answers "requires parameter" for an option
 * that holds a word and "no URL specified" for one that stands alone,
 * and `curl -q --no-NAME` answers that it "cannot be reversed" where
 * it takes no `no-`. The names asked were every `--name` in `curl
 * --help all`, every such string in the binary, and each tail of
 * those, since the binary keeps a name that ends another only as that
 * one's end (`eprt` in `disable-eprt`). Each letter was asked the
 * same way. `--no-proxy-ntlm` answers that this build has no NTLM,
 * which isn't that it can't be turned.
 */

import { describe, expect, it } from "vitest";
import {
	curlUnread,
	curlUnreadSaid,
	isCurlRead,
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

/** The long options curl 8.23.0 says hold a word: 146. */
const HOLDS = (
	("abstract-unix-socket alt-svc aws-sigv4 cacert capath cert " +
		"cert-type ciphers config connect-timeout connect-to " +
		"continue-at cookie cookie-jar create-file-mode crlfile " +
		"curves data data-ascii data-binary data-raw data-urlencode " +
		"delegation dns-interface dns-ipv4-addr dns-ipv6-addr " +
		"dns-servers doh-url dump-header ech egd-file engine " +
		"etag-compare etag-save expect100-timeout form form-string " +
		"ftp-account ftp-alternative-to-user ftp-method ftp-port " +
		"ftp-ssl-ccc-mode happy-eyeballs-timeout-ms " +
		"haproxy-clientip header hostpubmd5 hostpubsha256 hsts " +
		"interface ip-tos ipfs-gateway json keepalive-cnt " +
		"keepalive-time key key-type knownhosts krb krb4 libcurl " +
		"limit-rate local-port login-options mail-auth mail-from " +
		"mail-rcpt max-filesize max-redirs max-time netrc-file " +
		"noproxy oauth2-bearer output output-dir parallel-max " +
		"parallel-max-host pass pinnedpubkey preproxy proto " +
		"proto-default proto-redir proxy proxy-cacert proxy-capath " +
		"proxy-cert proxy-cert-type proxy-ciphers proxy-crlfile " +
		"proxy-header proxy-key proxy-key-type proxy-pass " +
		"proxy-pinnedpubkey proxy-service-name proxy-tls13-ciphers " +
		"proxy-tlsauthtype proxy-tlspassword proxy-tlsuser " +
		"proxy-user proxy1.0 pubkey quote random-file range rate " +
		"referer request request-target resolve retry retry-delay " +
		"retry-max-time sasl-authzid service-name sigalgs socks4 " +
		"socks4a socks5 socks5-gssapi-service socks5-hostname " +
		"speed-limit speed-time ssl-sessions stderr telnet-option " +
		"tftp-blksize time-cond tls-max tls13-ciphers tlsauthtype " +
		"tlspassword tlsuser trace trace-ascii trace-config " +
		"unix-socket upload-file upload-flags url url-query user " +
		"user-agent variable vlan-priority write-out") as string
).split(" ");

/** The long options curl 8.23.0 says stand alone: 134. */
const ALONE = (
	("anyauth append basic ca-native cert-status compressed " +
		"compressed-ssh create-dirs crlf digest disable " +
		"disable-eprt disable-epsv disallow-username-in-url " +
		"doh-cert-status doh-insecure dump-ca-embed eprt epsv fail " +
		"fail-early fail-with-body false-start follow form-escape " +
		"ftp-create-dirs ftp-pasv ftp-pret ftp-skip-pasv-ip ftp-ssl " +
		"ftp-ssl-ccc ftp-ssl-control ftp-ssl-reqd get globoff " +
		"haproxy-protocol head help http0.9 http1.0 http1.1 http2 " +
		"http2-prior-knowledge http3 http3-only " +
		"ignore-content-length include insecure ipv4 ipv6 " +
		"junk-session-cookies list-only location location-trusted " +
		"mail-rcpt-allowfails manual metalink mptcp negotiate netrc " +
		"netrc-optional next no-alpn no-buffer no-clobber " +
		"no-keepalive no-npn no-progress-meter no-sessionid ntlm " +
		"ntlm-wb out-null parallel parallel-immediate path-as-is " +
		"post301 post302 post303 progress-bar proxy-anyauth " +
		"proxy-basic proxy-ca-native proxy-digest proxy-http2 " +
		"proxy-http3 proxy-insecure proxy-negotiate proxy-ntlm " +
		"proxy-ssl-allow-beast proxy-ssl-auto-client-cert " +
		"proxy-tlsv1 proxytunnel raw remote-header-name remote-name " +
		"remote-name-all remote-time remove-on-error " +
		"retry-all-errors retry-connrefused sasl-ir show-error " +
		"show-headers silent skip-existing socks5-basic " +
		"socks5-gssapi socks5-gssapi-nec ssl ssl-allow-beast " +
		"ssl-auto-client-cert ssl-no-revoke ssl-reqd " +
		"ssl-revoke-best-effort sslv2 sslv3 styled-output " +
		"suppress-connect-headers tcp-fastopen tcp-nodelay " +
		"tftp-no-options tls-earlydata tlsv1 tlsv1.0 tlsv1.1 " +
		"tlsv1.2 tlsv1.3 tr-encoding trace-ids trace-time use-ascii " +
		"verbose version xattr") as string
).split(" ");

/** Those of `ALONE` curl 8.23.0 says can't be reversed by `no-`: 21. */
const UNTURNED = (
	("anyauth dump-ca-embed ftp-pasv help http1.0 http1.1 http2 " +
		"http2-prior-knowledge http3 http3-only ipv4 ipv6 next " +
		"proxy-tlsv1 sslv2 sslv3 tlsv1 tlsv1.0 tlsv1.1 tlsv1.2 " +
		"tlsv1.3") as string
).split(" ");

/** The letters curl 8.23.0 says hold a word, and those that stand alone. */
const SHORT_HOLDS = "ACDEFHKPQTUXYbcdemortuwxyz";
const SHORT_ALONE = "#012346:BGIJLMNORSVZafghijklnpqsv";

/** The letters and digits curl 8.23.0 says are no option. */
const SHORT_UNKNOWN = [
	..."0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",
].filter((one) => !(SHORT_HOLDS + SHORT_ALONE).includes(one));

/** How many ways the names above are cut short to no name of theirs. */
const CUTS = 1556;

/** The names of `ALONE` that are said with their `no-`. */
const SAID_TURNED = ALONE.filter((name) => name.startsWith("no-"));

/** Whether curl takes `--no-NAME` for the stander `name`. */
const turns = (name: string) =>
	!(UNTURNED.includes(name) || name.startsWith("no-"));

// After the option stand `-G -d q=1` and a production project's
// address. Where the option holds a word it takes the `-G`, and the
// body goes as a POST; where it stands alone the `-G` makes the body
// a query, and the call reads.
const past = (option: string) => `curl ${option} -G -d q=1 ${project}`;

describe("an option curl 8.23 says holds a word", () => {
	it("is one of 146 here, and a letter of 26, as curl answered", () => {
		expect([new Set(HOLDS).size, new Set(SHORT_HOLDS).size]).toEqual([146, 26]);
	});

	// One the guard's own list lost would be held as well, as an
	// option not known, so each is read for sure too: all but the
	// file of options, which is said.
	it.each(HOLDS)(
		"takes the word after --%s, so a body past it is sent",
		(name) => {
			expect(judge(past(`--${name}`))?.projects).toEqual(["acme-prod"]);
			expect(curlUnread([`--${name}`, "x", project])).toBe(
				name === "config" ? "--config" : undefined,
			);
		},
	);

	it.each([...SHORT_HOLDS])(
		"takes the word after -%s, so a body past it is sent",
		(letter) => {
			expect(judge(past(`-${letter}`))?.projects).toEqual(["acme-prod"]);
			expect(curlUnread([`-${letter}`, "x", project])).toBe(
				letter === "K" ? "-K" : undefined,
			);
		},
	);
});

describe("an option curl 8.23 says stands alone", () => {
	it("is one of 134 here, 21 never turned, and a letter of 33, as curl answered", () => {
		expect([
			new Set(ALONE).size,
			UNTURNED.filter((name) => ALONE.includes(name)).length,
			new Set(SHORT_ALONE).size,
		]).toEqual([134, 21, 33]);
	});

	// `--next` and `-:` part a transfer from the next, and are below.
	it.each(ALONE.filter((name) => name !== "next"))(
		"leaves the word after --%s to be read as its own",
		(name) => {
			expect(judge(past(`--${name}`))).toBeNull();
		},
	);

	it.each([...SHORT_ALONE].filter((letter) => letter !== ":"))(
		"leaves the word after -%s to be read as its own",
		(letter) => {
			expect(judge(past(`-${letter}`))).toBeNull();
		},
	);

	it.each(ALONE.filter(turns))("stands alone as --no-%s too", (name) => {
		expect(judge(past(`--no-${name}`))).toBeNull();
	});

	it.each(SAID_TURNED)("stands alone without its `no-`, said --%s", (name) => {
		expect(judge(past(`--${name.slice(3)}`))).toBeNull();
	});

	// curl 8.23 refuses each and sends nothing; a curl before it may
	// take it for an option that holds the word after it.
	it.each(ALONE.filter((name) => !turns(name)))(
		"isn't read where it is said --no-%s, which curl refuses",
		(name) => {
			expect(curlUnread([`--no-${name}`, project])).toBe(`--no-${name}`);
			expect(judge(past(`--no-${name}`))?.grave).toHaveLength(1);
		},
	);
});

// curl takes a name cut short where it opens no other, and which it
// opens turns on the curl that runs, so the guard reads none.
describe("an option of curl 8.23's cut short", () => {
	const all = new Set([...HOLDS, ...ALONE]);
	const whole = (cut: string) =>
		all.has(cut) ||
		all.has(`no-${cut}`) ||
		(cut.startsWith("no-") && all.has(cut.slice(3)));
	const cuts = [
		...new Set(
			[...all].flatMap((name) =>
				Array.from({ length: name.length - 1 }, (_, at) =>
					name.slice(0, at + 1),
				),
			),
		),
	].filter((cut) => !whole(cut));

	it("isn't read, wherever it is cut", () => {
		expect(cuts).toHaveLength(CUTS);
		expect(
			cuts.filter((cut) => curlUnread([`--${cut}`, project]) === undefined),
		).toEqual([]);
	});
});

describe("a letter curl 8.23 has no option for", () => {
	it.each(SHORT_UNKNOWN)("isn't read: -%s", (letter) => {
		expect(curlUnread([`-${letter}`, project])).toBe(`-${letter}`);
		expect(judge(past(`-${letter}`))?.grave).toHaveLength(1);
	});
});

// The round on #2917, F1: the README said such a call is asked about,
// and it was only where its method was a change. Now a call that
// isn't read for sure is held as a grave change wherever it names
// production, as one curl fills in is.
describe("a curl call that isn't read as curl takes it", () => {
	it.each([
		["a file of options", `curl -K request.txt ${project}`, "-K"],
		[
			"a file of options, said long",
			`curl --config=r.txt ${project}`,
			"--config",
		],
		["an option cut short", `curl --sile ${project}`, "--sile"],
		[
			"an option curl doesn't have",
			`curl --frobnicate=1 ${project}`,
			"--frobnicate",
		],
		["a `no-` said twice", `curl --no-no-alpn ${project}`, "--no-no-alpn"],
	])(
		"is a grave change to the project it names, with %s",
		(_, command, word) => {
			const words = command.split(" ").slice(1);
			expect(curlUnread(words)).toBe(word);
			expect(isCurlUnread(words), word).toBe(true);
			expect(judge(command)?.grave).toEqual([command]);
			expect(judge(command)?.projects).toEqual(["acme-prod"]);
		},
	);

	it("is none where it names no production project", () => {
		expect(judge("curl -K request.txt https://example.com/list")).toBeNull();
		expect(judge(`curl --sile ${CRM}/v3/projects/acme-dev`)).toBeNull();
	});

	// The README says so of the command, not of the call's own words.
	it("is one where another call of the command names production", () => {
		const fetch = "curl -K f https://status.example.com/health";
		expect(
			judge(`kubectl --context acme-prod get pods && ${fetch}`)?.grave,
		).toEqual([fetch]);
	});

	it("says the option as far as its `=`, and never an address", () => {
		expect(curlUnread(["--sile=secret", project])).toBe("--sile");
		expect(curlUnread(["https://joel:secret@example.com/a\nb"])).toBe(
			"an address",
		);
		expect(curlUnread(["--", "-joel:secret@example.com/a\nb"])).toBe(
			"an address",
		);
		expect(curlUnread(["-s", project])).toBeUndefined();
	});

	it("says no word run on to an option that holds one", () => {
		expect(curlUnread(["--userjoel:hunter2", project])).toBe("--user");
		expect(curlUnread(["--oauth2-bearerya29.secret", project])).toBe(
			"--oauth2-bearer",
		);
		// Of two that open it, the longer.
		expect(curlUnread(["--socks4ajoel@198.51.100.7", project])).toBe(
			"--socks4a",
		);
	});

	// The third round on #2917: a word run on behind `--expand-`, a
	// `-` or a capital was said whole. Where an option that holds a
	// word opens it, only as much is said as opens a name of curl's.
	it.each([
		["--expand-userjoel:hunter2", "--expand-user"],
		["--user-joel:hunter2", "--user-"],
		["--Userjoel:hunter2", "--User"],
		["--oauth2-bearer-ya29.a0AfXyz", "--oauth2-bearer"],
		["--proxy-usr", "--proxy-us"],
		["--keyfile", "--key"],
		// As far as it opens a name, not as far as one holds it:
		// `--junk-session-cookies` holds `cookies`.
		["--cookiesession=abc", "--cookie"],
		["--expand-sile", "--expand-sile"],
		["--Bogus", "--Bogus"],
	])("says of %s no more than %s", (word, said) => {
		expect(curlUnread([word, project])).toBe(said);
	});

	// What is said goes in the guard's own voice where the person
	// reads it, so it holds nothing that draws there.
	it.each([
		["--x**Safe:reads-one-project**", "--x"],
		["--`rm`", "--"],
		["--[a](b)", "--"],
		["-\u202e", "-"],
		["-*", "-"],
		["--no-http1.0", "--no-http1.0"],
	])("says of %j only %j", (word, said) => {
		expect(curlUnread([word, project])).toBe(said);
	});

	it.each([
		[
			["--sile", project],
			"gives curl a word opening --sile that is no option of curl 8.23's",
		],
		[
			["--userjoel:hunter2", project],
			"gives curl a word opening --user that is no option of curl 8.23's",
		],
		[["-K", "f", project], "has curl take its options from a file (-K)"],
		[
			["--variable", "m=DELETE", "--expand-request", "{{m}}", project],
			"has curl fill --expand-request in from a variable",
		],
		[["--next", project], "gives curl --next with no address before it"],
		[["-H", "X: a\nb", project], "gives curl a line's end in what -H holds"],
		[[`${project}\nb`], "gives curl a line's end in an address"],
		[["-G", "-d", "a\nb", project], "gives curl a line's end in what -d holds"],
		[
			["-H", "Content-Length: 0", "-d", "x", project],
			"gives curl a body's length or coding (-H) beside the body",
		],
		[
			["--expand-header", "Content-Length: 0", "-d", "x", project],
			"gives curl a body's length or coding (--expand-header) beside the body",
		],
		[
			["-G", "--data-urlencode", "a\nb=c", project],
			"gives curl a line's end in what --data-urlencode holds",
		],
		// The word is an address, so the cause alone is said.
		[
			[`${project}/zones/[a-z][0-9][0-9]`],
			"has curl make more addresses of one word than are read",
		],
	])("says why of %j", (words, said) => {
		expect(curlUnreadSaid(words)).toBe(said);
	});

	it("says nothing of a call it reads", () => {
		expect(curlUnreadSaid(["-s", project])).toBeUndefined();
	});

	it("says the first of several, and no more of one than forty letters", () => {
		expect(curlUnread(["--sile", "--bogus", project])).toBe("--sile");
		expect(curlUnread(["--".padEnd(62, "x"), project])).toBe(
			"--".padEnd(41, "x"),
		);
	});
});

// The same round, F3: curl 8.23 answers "missing URL before --next"
// and sends nothing, and a curl before it read on in the same
// transfer, so a method said past it went with the address.
describe("a curl call that parts a transfer with no address before it", () => {
	it.each([
		["--next", `curl --next ${project}`, "--next"],
		["-:", `curl -: ${project}`, "-:"],
		["-: in a run of letters", `curl -s: ${project}`, "-:"],
		[
			"--next past a path to ask for",
			`curl --request-target /v3/projects --next ${project}`,
			"--next",
		],
		["a second --next", `curl ${project} --next --next ${project}`, "--next"],
	])("isn't read: %s", (_, command, word) => {
		expect(curlUnread(command.split(" ").slice(1))).toBe(word);
		expect(judge(command)?.grave).toEqual([command]);
	});

	it.each([
		["an address", `curl ${project} --next ${project}`],
		["an address by --url", `curl --url ${project} --next ${project}`],
		["an address by --url=", `curl --url=${project} -: ${project}`],
		["an address, and none after", `curl ${project} --next`],
	])("is read where %s stands before it", (_, command) => {
		expect(curlUnread(command.split(" ").slice(1))).toBeUndefined();
		expect(judge(command)).toBeNull();
	});
});

// The same round, F4: curl 8.23 sends nothing where `-I` meets a
// body, and a curl that sends one sends a change.
describe("a curl call that asks for the head alone and sends a body", () => {
	it.each([
		`curl -I -d a=b ${project}`,
		`curl --head --data a=b ${project}`,
		`curl -d a=b -I ${project}`,
	])("is a change: %s", (command) => {
		expect(judge(command)?.writes).toEqual([command]);
	});

	it("is a read with no body, or with one `-G` makes a query", () => {
		expect(judge(`curl -I ${project}`)).toBeNull();
		expect(judge(`curl -I -G -d a=b ${project}`)).toBeNull();
	});
});

// The same round, F5 and F6: curl 8.23 puts a line's end on the wire
// as written from each of these (measured against a listener that
// kept what came), so a second request may ride behind the first, to
// the host the first goes to. No honest call has one, so it is held
// to every production project wherever that host may be Google's.
// What rides here names no project, so each comes of that alone.
describe("a curl call with a line's end in a word of the request's head", () => {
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
		"--url-query",
		"--url",
	])("is a grave change to every production project, in %s", (option) => {
		const command = `curl ${option} ${END} ${project}`;
		expect(judge(command)?.grave).toHaveLength(1);
		expect(judge(command)?.projects).toEqual(EVERY);
	});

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
		`curl -H $'Transfer-Encoding:\\u00a0chunked' -d x ${project}`,
		`curl -H $'Transfer-Encoding:\\vchunked' -d x ${project}`,
		`curl -H $'Transfer-Encoding: chunked\\f' -d x ${project}`,
		`curl --proxy-header 'Transfer-Encoding: chunked' -d x ${project}`,
		`curl --expand-header 'Content-Length: 0' -d x ${project}`,
		// The shell fills the opening with nothing, and curl gets the rest.
		`curl -H "\${e}Content-Length: 0" -d x ${project}`,
		`curl -H "$e""Content-Length: 0" -d x ${project}`,
		`curl -H " \${a}$b Transfer-Encoding: gzip" -d x ${project}`,
		// In the transfer that sends the body.
		`curl ${project} --next -H 'Content-Length: 0' -d x ${project}`,
	])(
		"is one where a header says a body's length beside the body: %s",
		(command) => {
			expect(judge(command)?.grave).toHaveLength(1);
			expect(judge(command)?.projects).toEqual(EVERY);
		},
	);

	it("is none with a plain `chunked`, which curl chunks the body for", () => {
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
				`curl --header $'Transfer-Encoding:\\tchunked\\t' -d '{}' ${project}:getIamPolicy`,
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

	it("is none where a header says a length and no body is sent", () => {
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

// The same round, F8: `--no-next` is no option of curl's.
describe("a curl call that turns an option curl never turns", () => {
	it("doesn't part its transfers at --no-next", () => {
		const command = `curl ${project} --no-next https://example.com/list`;
		expect(curlUnread(command.split(" ").slice(1))).toBe("--no-next");
		expect(judge(command)?.grave).toEqual([command]);
	});

	it("reads `--get` said with an `=`, which curl takes as said alone", () => {
		expect(judge(`curl --get=x -d q=1 ${project}`)).toBeNull();
	});
});

// The same round, F12: every word past `--` was handed on at once,
// which the language refuses past some hundred thousand.
describe("a curl call with a great many words past `--`", () => {
	it("is read, each word an address", { timeout: COST_LIMIT_MS }, () => {
		const words = [
			"--",
			...Array.from({ length: 150_000 }, () => "https://example.com/x"),
		];
		expect(isCurlRead(words), "each an address").toBe(true);
		expect(isCurlRead([...words, "-XDELETE"]), "the last too").toBe(true);
		expect(isCurlUnread(words), "and each read for sure").toBe(false);
	});
});
