/**
 * A program a room asks for that fetches is asked only for an https
 * address of a host named with a dot that is none of home's, and
 * follows no redirect but to https: a name says nothing of where it
 * leads, and over https the far end has shown it is the host named
 * (room-ask-programs.ts).
 */

import { describe, expect, it } from "vitest";
import { notAsked } from "../../../../lib/internal/secrets/room-ask-programs.ts";

const HANDS_BACK = "would hand a credential of Joel's back to the room";
const GH_ONLY =
	"a room's ask has gh reach only github.com, api.github.com, uploads.github.com, gist.github.com, codeload.github.com, *.githubusercontent.com, *.ghe.com: it follows a redirect wherever it leads, which may be home, and hands back what is answered there; another host is added by a word in lib/internal/secrets/room-ask-options.ts";

describe("an address a room has a program fetch", () => {
	const reaches = (program: string, word: string, schemed = true) =>
		`its command has ${program} reach ${word}, and a room's ask reaches only an https address of a host named with a dot, none of them at home${schemed ? ", written with its https://" : ""}`;

	// HBZALA's finding on #2758: a URL is a road too.
	it.each([
		// Another way than https. A name says nothing of where it leads,
		// so one fetched in the clear may be home whatever it is.
		["http://example.com/x"],
		["http://127.0.0.1.nip.io:8080/x"],
		["https://127.0.0.1.nip.io/x"],
		["HTTP://example.com/x"],
		["sftp://x.example/y"],
		["scp://x.example/y"],
		["ftp://x.example/y"],
		["x.example/y"],
		// Home, by its names and its numbers.
		["https://localhost:8080/x"],
		["https://LOCALHOST/x"],
		["https://x.localhost/x"],
		["https://127.0.0.1/x"],
		["https://127.1/x"],
		["https://2130706433/x"],
		["https://0x7f.1/x"],
		["https://[::1]/x"],
		["https://0.0.0.0/x"],
		["https://169.254.169.254/latest/meta-data"],
		["https://metadata.google.internal/x"],
		["https://metadata.goog/x"],
		["https://optimus/x"],
		["https://optimus.local/x"],
		["https://10.0.0.5/x"],
		["https://example.com.localhost./x"],
		// A host that is not the one it starts as.
		["https://example.com@localhost/x"],
		["https://example.com\\@localhost/x"],
		["https://localhost\\@example.com/x"],
		["https://u:p@127.0.0.1/x"],
		// A host a program makes from a list or a range.
		["https://{example.com,localhost}/x"],
		["https://127.0.0.[1-2]/x"],
		["{https,http}://example.com/x"],
		["{file,x}:///etc/hostname"],
	])("is refused where curl is to reach %s", (address) => {
		expect(notAsked(["curl", "-sS", address])?.why).toBe(
			reaches("curl", address),
		);
	});

	it("is refused where it is any of several, or the one --url names", () => {
		expect(
			notAsked(["curl", "https://example.com/a", "https://localhost/b"])?.why,
		).toBe(reaches("curl", "https://localhost/b"));
		expect(
			notAsked(["curl", "--url", "http://example.com/b", "-o", "x"])?.why,
		).toBe(reaches("curl", "http://example.com/b"));
		expect(
			notAsked(["wget", "--max-redirect=0", "-q", "http://example.com/b"])?.why,
		).toBe(reaches("wget", "http://example.com/b"));
	});

	it.each([
		[["http", "--ignore-netrc", "example.com/x"], "example.com/x"],
		[
			["http", "--ignore-netrc", "http://example.com/x"],
			"http://example.com/x",
		],
		[
			["http", "--ignore-netrc", "https://localhost:8080/x"],
			"https://localhost:8080/x",
		],
		[["http", "--ignore-netrc", ":8080/x"], ":8080/x"],
		[["xh", "--ignore-netrc", "POST", ":8080", "a=b"], ":8080"],
		[["xh", "--ignore-netrc", "sftp://x.example/y"], "sftp://x.example/y"],
		// A word of letters alone is the address where it stands alone,
		// and where it is no method.
		[["http", "--ignore-netrc", "localhost"], "localhost"],
		[["http", "--ignore-netrc", "optimus", "a=b"], "optimus"],
		[["xh", "--ignore-netrc", "GET"], "GET"],
		[["http", "--ignore-netrc", "GET", "a=b", "https://example.com"], "a=b"],
	])("is refused where %j has httpie or xh reach it", (call, address) => {
		expect(notAsked(call)?.why).toBe(reaches(call[0] ?? "", address));
	});

	it.each([
		[["https", "--ignore-netrc", "GET", "127.0.0.1/x"], "127.0.0.1/x"],
		[["https", "--ignore-netrc", "localhost"], "localhost"],
		[
			["https", "--ignore-netrc", "http://example.com/x"],
			"http://example.com/x",
		],
	])("is refused where %j has https reach it", (call, address) => {
		expect(notAsked(call)?.why).toBe(reaches("https", address, false));
	});

	it.each([
		[["curl", "https://example.com/a/b?c=d#e"]],
		[["curl", "HTTPS://Example.COM:8443/x"]],
		[["curl", "https://x-access-token:$TOKEN@api.github.com/user"]],
		[["curl", "https://example.com./x"]],
		[["curl", "https://xn--bcher-kva.example/x"]],
		[["curl", "https://example.com/?next=http://localhost/"]],
		[
			[
				"wget",
				"--no-netrc",
				"--max-redirect=0",
				"https://example.com/list",
				"https://example.org/list",
			],
		],
		[["http", "--ignore-netrc", "https://example.com/list", "Accept:host"]],
		[["curl", "-H", "X-Host: example.org", "https://example.com/list"]],
		[["xh", "--ignore-netrc", "post", "https://example.com/x", "a=b"]],
		[["https", "--ignore-netrc", "PUT", "example.com/x", "path=v1/x"]],
		[["https", "--ignore-netrc", "https://example.com/x"]],
	])("is let by where %j reaches a host that is none of home's", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	// HBZALA's probe of #2808: Google's front goes by the Host header,
	// whatever host the address names.
	it.each([
		[["curl", "-H", "Host: admin.googleapis.com", "https://www.google.com/x"]],
		[["curl", "--header", "host:localhost", "https://example.com/list"]],
		[["curl", "-H", " HOST ;", "https://example.com/list"]],
		[
			[
				"wget",
				"--no-netrc",
				"--max-redirect=0",
				"--header=Host: localhost",
				"https://example.com/list",
			],
		],
		[["http", "--ignore-netrc", "https://example.com/list", "Host:localhost"]],
		[["xh", "--ignore-netrc", "get", "https://example.com/x", "host;"]],
		[["https", "--ignore-netrc", "example.com/x", "Host:example.org"]],
	])("is refused where %j names its server by a Host header", (call) => {
		expect(notAsked(call)?.why).toContain(
			"so its address doesn't say which server is asked; a room's ask names its server in the address and its headers in the command",
		);
	});

	// A word that only looks like one: a field of the body named
	// host, a field that holds such a line, and a header curl is
	// given with an = before it, which curl keeps.
	it.each([
		[["http", "--ignore-netrc", "POST", "https://example.com/x", "host:=1"]],
		[["xh", "--ignore-netrc", "post", "https://example.com/x", "host=a"]],
		[
			[
				"http",
				"--ignore-netrc",
				"POST",
				"https://example.com/x",
				"note=a\nhost: b",
			],
		],
		[["curl", "-H=Host: localhost", "https://example.com/x"]],
	])("is let by where %j gives no Host header", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	it.each([
		[["curl", "-H", "@headers.txt", "https://example.com/list"]],
		[["curl", "--header", "@headers.txt", "https://example.com/list"]],
	])("is refused where %j has curl read a header from a file", (call) => {
		expect(notAsked(call)?.why).toBe(
			"its command gives curl a header read from a file (@headers.txt), which may name another server than its address or ask for another method; a room's ask names its server in the address and its headers in the command",
		);
	});

	// An address is one line: what follows a line's end in it may be
	// sent as a line of its own (the second round on #2808).
	it.each([
		[["curl", "https://example.com/x\nHost: localhost"]],
		[
			[
				"curl",
				"-g",
				"https://example.com/x?a=b\nX-HTTP-Method-Override: DELETE",
			],
		],
		[["curl", "--url", "https://example.com/x\n"]],
		[
			[
				"wget",
				"--no-netrc",
				"--max-redirect=0",
				"https://example.com/x\nHost: localhost",
			],
		],
		[["xh", "--ignore-netrc", "get", "https://example.com/x\ny"]],
	])("is refused where %j holds a line's end in an address", (call) => {
		expect(notAsked(call)?.why).toMatch(
			new RegExp(
				`^its command gives ${call[0]} a line's end in an address \\(.*\\), and what follows it may be sent as a line of its own, a header the command doesn't name; a room's ask writes an address on one line$`,
				"s",
			),
		);
	});

	it.each([
		[
			[
				"http",
				"--ignore-netrc",
				"https://example.com/list",
				"X-A:b\nHost:localhost",
			],
		],
		[
			[
				"xh",
				"--ignore-netrc",
				"get",
				"https://example.com/x",
				"X-A:b\nX-HTTP-Method-Override:DELETE",
			],
		],
	])("is refused where %j gives a header that holds a line's end", (call) => {
		expect(notAsked(call)?.why).toMatch(
			new RegExp(
				`^its command gives ${call[0]} a line's end in a header \\(.*\\), which may be sent as a header the command doesn't name; a room's ask names its server in the address and its headers in the command$`,
				"s",
			),
		);
	});

	// curl encodes what --data-urlencode takes but for a name before
	// an = or @, so a line's end elsewhere in it is sent as no line
	// (the third round on #2808).
	it.each([
		[["curl", "-G", "--data-urlencode", "a=b\nHost: localhost"]],
		[["curl", "-G", "--data-urlencode", "b\nHost: localhost"]],
		[["curl", "-G", "--data-urlencode", "=b\nHost: localhost"]],
	])("lets %j by, whose line's end curl encodes", (call) => {
		expect(notAsked([...call, "https://example.com/x"])).toBeUndefined();
	});

	it.each([
		["-d", "a=b\nHost: localhost"],
		["--json", "a=b\nHost: localhost"],
		["--data-urlencode", "a\nHost: localhost=b"],
		["--data-urlencode", "a\nHost: localhost@b.txt"],
		// curl looks for an = first, and for an @ only without one.
		["--data-urlencode", "a@b\nHost: localhost=c"],
	])(
		"refuses a line's end in what curl's %s puts in the address as written",
		(option, value) => {
			const call = ["curl", "-G", option, value, "https://example.com/x"];
			expect(notAsked(call)?.why).toMatch(
				new RegExp(
					`^its command gives curl a line's end in what ${option} takes \\(.*\\), and what follows it may be sent as a header the command doesn't name; a room's ask names its server in the address and its headers in the command$`,
					"s",
				),
			);
		},
	);

	// A word of a room's command may hold a line's end, and curl and
	// wget send what a header's option takes as written: the rest is
	// a header of its own (the round on #2808, F21).
	it.each([
		["curl", "--header"],
		["curl", "-H"],
		["curl", "--user-agent"],
		["curl", "-A"],
		["curl", "--referer"],
		["curl", "-e"],
		["curl", "--cookie"],
		["curl", "-b"],
		["curl", "--range"],
		["curl", "-r"],
		["curl", "--oauth2-bearer"],
		["curl", "--aws-sigv4"],
		["curl", "--user"],
		["curl", "-u"],
		["wget", "--header"],
		["wget", "--user-agent"],
		["wget", "-U"],
		["wget", "--referer"],
		// wget writes the name it signs in with into its answer to a
		// server that asks for a digest, as written (measured on wget
		// 1.25.0, which sent what followed the line's end as a line
		// of its own).
		["wget", "--user"],
		["wget", "--http-user"],
	])("refuses a line's end in what %s's %s takes", (program, option) => {
		const value = "x\nX-HTTP-Method-Override: DELETE";
		const call =
			program === "curl"
				? ["curl", option, value, "https://example.com/x"]
				: [
						"wget",
						"--no-netrc",
						"--max-redirect=0",
						option.startsWith("--")
							? `${option}=${value}`
							: `${option}${value}`,
						"https://example.com/x",
					];
		expect(notAsked(call)?.why).toMatch(
			new RegExp(
				`^its command gives ${program} a line's end in what ${option} takes \\(.*\\), and what follows it may be sent as a header the command doesn't name; a room's ask names its server in the address and its headers in the command$`,
				"s",
			),
		);
	});

	// curl sends the method as written, so more than a word is a path
	// of its own before the address's, and an = after -X is part of
	// the method.
	it.each([
		[["curl", "-X=put", "https://example.com/x"]],
		[["curl", "-X", "PROP-FIND", "https://example.com/x"]],
		[["curl", "-X", "DELETE /v1/other", "https://example.com/x"]],
		[
			[
				"curl",
				"--request",
				"GET /x HTTP/1.1\nHost: localhost",
				"https://example.com/x",
			],
		],
		[["curl", "-X", "", "https://example.com/x"]],
		[
			[
				"wget",
				"--no-netrc",
				"--max-redirect=0",
				"--method=POST /x",
				"https://example.com/list",
			],
		],
	])("is refused where %j names a method that is no plain word", (call) => {
		expect(notAsked(call)?.why).toMatch(
			new RegExp(
				`^its command gives ${call[0]} a method that is no plain word \\(.*\\), which is sent as written and may ask for more than its address says; a room's ask names its server in the address and its headers in the command$`,
				"s",
			),
		);
	});

	it.each([
		// A body may hold a line's end.
		[["curl", "-d", "a\nb", "https://example.com/x"]],
		[["curl", "--json", '{\n"a": 1\n}', "https://example.com/x"]],
		[["curl", "-A", "agent/1.0 (room)", "https://example.com/x"]],
		[["curl", "-X", "PATCH", "https://example.com/x"]],
	])("is let by where %j sends a plain head", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	// A redirect leads where the far end says, which may be home.
	it.each([
		[["curl", "-L", "https://example.com/x"]],
		[["curl", "-sSfL", "https://example.com/x"]],
		[["curl", "--location", "https://example.com/x"]],
	])(
		"is refused where %j has curl follow a redirect wherever it leads",
		(call) => {
			expect(notAsked(call)?.why).toBe(
				"its command has curl follow a redirect wherever it leads, and a room's ask reaches only an https address of a host named with a dot, none of them at home; it is written with --proto =https beside -L",
			);
		},
	);

	it.each([
		["=https,http"],
		["https"],
		["all"],
		["=http"],
		["-all,https,+http"],
	])("is refused where curl is given --proto %s", (proto) => {
		expect(
			notAsked(["curl", "-L", "--proto", proto, "https://example.com/x"])?.why,
		).toBe(
			`its command gives curl --proto ${proto}, where only --proto =https may be written`,
		);
	});

	it.each([
		[["wget", "https://example.com/x"]],
		[["wget", "--max-redirect=1", "https://example.com/x"]],
		[["wget", "--max-redirect", "00", "https://example.com/x"]],
		// The last of two is the one wget takes.
		[["wget", "--max-redirect=0", "--max-redirect=5", "https://example.com"]],
	])("is refused where %j has wget follow a redirect", (call) => {
		expect(notAsked(call)?.why).toBe(
			"its command has wget follow a redirect wherever it leads, and a room's ask reaches only an https address of a host named with a dot, none of them at home; it is written with --max-redirect=0 (curl -L --proto =https follows one over https)",
		);
	});

	it("is refused where curl is given --proto twice, the last being the one it takes", () => {
		expect(
			notAsked([
				"curl",
				"-L",
				"--proto",
				"=https",
				"--proto",
				"all",
				"https://example.com/x",
			])?.why,
		).toBe(
			"its command gives curl --proto all, where only --proto =https may be written",
		);
	});

	it.each([
		[["curl", "-sSfL", "--proto", "=https", "https://example.com/x"]],
		[["curl", "--proto", "=https", "https://example.com/x"]],
		[["wget", "--no-netrc", "--max-redirect", "0", "https://example.com/x"]],
	])("is let by where %j follows none but to https", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	it.each([
		[["http", "--ignore-netrc", "--follow", "https://example.com"], "--follow"],
		[["xh", "--ignore-netrc", "-F", "https://example.com"], "-F"],
	])("is refused where %j has httpie or xh follow one", (call, option) => {
		expect(notAsked(call)?.why).toContain(
			`its command gives ${call[0]} ${option}, which isn't among the options a room may write`,
		);
	});

	// A program that fetches by the way: a file's or a chart's address.
	it.each([
		[
			["kubectl", "apply", "-f", "http://example.com/x.yaml"],
			"http://example.com/x.yaml",
		],
		[
			["kubectl", "apply", "--filename=a.yaml,https://localhost/x.yaml"],
			"https://localhost/x.yaml",
		],
		[
			["kubectl", "create", "-f", "https://10.0.0.5/x.yaml"],
			"https://10.0.0.5/x.yaml",
		],
		[
			["helm", "install", "x", "http://example.com/c.tgz"],
			"http://example.com/c.tgz",
		],
		[
			["helm", "install", "x", "y", "--repo", "https://optimus.local/charts"],
			"https://optimus.local/charts",
		],
		[["gh", "api", "http://localhost:8080/x"], "http://localhost:8080/x"],
		// The round on #2766, C and E: an address past a word's start.
		[
			["kubectl", "apply", "-f=http://localhost:8080/x.yaml"],
			"http://localhost:8080/x.yaml",
		],
		[["kubectl", "apply", "-f", "https://a.example/x=ftp://b"], "ftp://b"],
		[
			["helm", "install", "x", "y", "--repo=https://a.example/x,http://b"],
			"http://b",
		],
		[
			["helm", "install", "x", "s3://bucket/chart.tgz"],
			"s3://bucket/chart.tgz",
		],
		[["gh", "api", "https://127.0.0.1/x"], "https://127.0.0.1/x"],
	])(
		"is refused where %j has a program fetch it by the way",
		(call, address) => {
			expect(notAsked(call)?.why).toBe(reaches(call[0] ?? "", address));
		},
	);

	it.each([
		[["gh", "api", "https://uploads.github.com/repos/o/r/releases/1/assets"]],
		[
			[
				"kubectl",
				"apply",
				"-f",
				"https://raw.githubusercontent.com/o/r/main/x.yaml",
			],
		],
		[["kubectl", "exec", "pod", "--", "curl", "http://localhost:8080/health"]],
		[["kubectl", "annotate", "pod", "x", "url=http://localhost/"]],
		[
			[
				"helm",
				"install",
				"x",
				"https://example.com/c.tgz",
				"--set",
				"u=http://x",
			],
		],
		[["helm", "install", "x", "y", "--repo=https://charts.example.com"]],
		[["helm", "install", "x", "y", "--set-file", "k=cert.pem,l=key.pem"]],
		[["helm", "install", "x", "y", "-f", "a.yaml,b.yaml"]],
		[["kubectl", "apply", "-f=https://github.com/o/r/releases/download/v1/x"]],
		[["kubectl", "create", "-f", "a.yaml,https://storage.googleapis.com/b/x"]],
		[["kubectl", "apply", "-f", "https://RAW.githubusercontent.com:443/o/r/x"]],
		[
			[
				"kubectl",
				"apply",
				"-f",
				"https://u@gist.githubusercontent.com./o/1/raw",
			],
		],
		[
			[
				"gh",
				"issue",
				"comment",
				"1",
				"--body",
				"http://localhost:3000 is down",
			],
		],
	])("is let by where %j fetches none but over https", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	// httpie and xh sign a call with what home's .netrc holds for its
	// host unless told not to, and show it where they show their headers.
	it.each([
		[["http", "-v", "https://example.com/list"]],
		[["https", "--print=H", "example.com/list"]],
		[["xh", "get", "https://example.com/list"]],
	])(
		"is refused where %j leaves httpie or xh reading home's .netrc",
		(call) => {
			expect(notAsked(call)?.why).toBe(
				`its command has ${call[0]} read home's .netrc for the host it calls, which ${HANDS_BACK} where that host or its headers show it; it is written with --ignore-netrc as its last word`,
			);
		},
	);

	// The round on #2766, B: wget signs with it too, for any host by a
	// default line.
	it.each([
		[["wget", "--max-redirect=0", "https://example.com/x"]],
		[["wget", "-q", "--max-redirect=0", "-O", "-", "https://example.com/x"]],
	])("is refused where %j leaves wget reading home's .netrc", (call) => {
		expect(notAsked(call)?.why).toBe(
			`its command has wget read home's .netrc for the host it calls, which ${HANDS_BACK} where that host or its headers show it; it is written with --no-netrc`,
		);
	});

	// The round on #2766, J, and HBZALA's ruling on it: kubectl, helm
	// and gh follow a redirect wherever it leads, so a road that hands
	// the answer back is closed.
	it.each([
		[
			["helm", "upgrade", "x", "y", "-f", "a.yaml,https://example.com/v.yaml"],
			"-f",
		],
		[["helm", "upgrade", "x", "y", "-f=http://example.com/v.yaml"], "-f"],
		[
			["helm", "install", "x", "y", "--values=https://example.com/v"],
			"--values",
		],
		[
			["helm", "install", "x", "y", "--set-file", "k=https://example.com/k"],
			"--set-file",
		],
		[
			["helm", "install", "x", "y", "--set-file=k=oci://ghcr.io/o/k"],
			"--set-file",
		],
		// The round on #2771, B: helm takes the letter after a
		// backslash as it stands.
		[
			[
				"helm",
				"install",
				"x",
				"y",
				String.raw`--set-file=k=https\://example.com/k`,
			],
			"--set-file",
		],
		[
			[
				"helm",
				"install",
				"x",
				"y",
				String.raw`--set-file=k=https:\/\/example.com/k`,
			],
			"--set-file",
		],
	])(
		"is refused where %j has helm fetch its values from an address",
		(call, option) => {
			const value = call.flatMap((word, at) =>
				word === option
					? [call[at + 1] ?? ""]
					: word.startsWith(`${option}=`)
						? [word.slice(option.length + (option.length === 2 ? 0 : 1))]
						: [],
			)[0];

			expect(notAsked(call)?.why).toBe(
				`its command has helm fetch what ${option} names from an address (${value}), and what is answered there comes back to the room, home's own answer where a redirect leads to it; it is written in the ask itself (helm's values with --set, --set-string or --set-json)`,
			);
		},
	);

	it.each([
		[
			["kubectl", "apply", "-f", "https://example.com/x.yaml"],
			"https://example.com/x.yaml",
		],
		[
			["kubectl", "apply", "-f=https://x.github.io/x.yaml"],
			"https://x.github.io/x.yaml",
		],
		[
			["kubectl", "create", "--filename=a.yaml,https://notgithub.com/x"],
			"https://notgithub.com/x",
		],
		[
			["kubectl", "apply", "-f", "https://github.com.example.org/x"],
			"https://github.com.example.org/x",
		],
		[
			["kubectl", "apply", "-f", "https://github.com@example.org/x"],
			"https://github.com@example.org/x",
		],
	])(
		"is refused where %j has kubectl fetch a file from a host not listed for it",
		(call, address) => {
			expect(notAsked(call)?.why).toBe(
				`its command has kubectl reach ${address}, and a room's ask has kubectl reach only raw.githubusercontent.com, gist.githubusercontent.com, github.com, storage.googleapis.com: it follows a redirect wherever it leads, which may be home, and hands back what is answered there; another host is added by a word in lib/internal/secrets/room-ask-options.ts`,
			);
		},
	);

	it.each([
		[["gh", "api", "https://example.com/x"], "https://example.com/x"],
		// The round on #2771, C: a name under github.com that was a
		// writer's own once may redirect to a domain of the writer's.
		[
			["gh", "api", "https://someone.github.com/x"],
			"https://someone.github.com/x",
		],
		[
			["gh", "api", "https://github.com@example.com/x"],
			"https://github.com@example.com/x",
		],
		[
			["gh", "api", "https://api.github.com.example.com/x"],
			"https://api.github.com.example.com/x",
		],
		[["gh", "api", "https://xapi.github.com/x"], "https://xapi.github.com/x"],
		[
			["gh", "api", "https://githubusercontent.com.x.example/x"],
			"https://githubusercontent.com.x.example/x",
		],
		[
			["gh", "api", "https://github.com.example.org/x"],
			"https://github.com.example.org/x",
		],
		[
			["gh", "pr", "view", "https://notgithub.com/o/r/pull/1"],
			"https://notgithub.com/o/r/pull/1",
		],
	])(
		"is refused where %j has gh reach a host that isn't GitHub's",
		(call, address) => {
			expect(notAsked(call)?.why).toBe(
				`its command has gh reach ${address}, and ${GH_ONLY}`,
			);
		},
	);

	// The round on #2766, F: gh speaks to the server an option names.
	it.each([
		[
			["gh", "api", "user", "--hostname", "github.localhost"],
			"--hostname github.localhost",
		],
		[["gh", "api", "user", "--hostname=localhost"], "--hostname localhost"],
		[
			["gh", "api", "user", "--hostname=127.0.0.1.nip.io"],
			"--hostname 127.0.0.1.nip.io",
		],
		[
			["gh", "pr", "list", "-R", "github.localhost/o/r"],
			"-R github.localhost/o/r",
		],
		[["gh", "pr", "list", "-R=localhost/o/r"], "-R =localhost/o/r"],
		[["gh", "pr", "list", "--repo=optimus/o/r"], "--repo optimus/o/r"],
		[
			["gh", "pr", "list", "--repo", "http://github.com/o/r"],
			"--repo http://github.com/o/r",
		],
		[
			["gh", "pr", "list", "-R", "git@github.localhost:o/r"],
			"-R git@github.localhost:o/r",
		],
		[["gh", "pr", "list", "-R", "o"], "-R o"],
		// A host away from home that isn't GitHub's.
		[
			["gh", "api", "user", "--hostname=ghe.example.com"],
			"--hostname ghe.example.com",
		],
		[["gh", "pr", "list", "-R", "example.com/o/r"], "-R example.com/o/r"],
		[
			["gh", "pr", "list", "--repo", "https://example.com/o/r"],
			"--repo https://example.com/o/r",
		],
	])(
		"is refused where %j names a server for gh that isn't GitHub's",
		(call, named) => {
			expect(notAsked(call)?.why).toBe(
				`its command names the server gh speaks to (${named}), and ${GH_ONLY}`,
			);
		},
	);

	it.each([
		[["gh", "api", "user", "--hostname", "github.com"]],
		[["gh", "pr", "list", "-R", "github.com/o/r"]],
		[["gh", "pr", "list", "-R=o/r"]],
		[["gh", "pr", "list", "--repo=x.ghe.com/o/r.x"]],
		// The round on #2771, E: a host is read past a name before @,
		// with no port or last dot, in small letters.
		[["gh", "api", "https://API.GitHub.com:443/user"]],
		[["gh", "api", "https://x-access-token@uploads.github.com./x"]],
		[["gh", "api", "user", "--hostname", "GitHub.com"]],
		[["gh", "pr", "list", "-R", "github.com:443/o/r"]],
		[["gh", "api", "https://objects.githubusercontent.com/x"]],
		[["gh", "api", "https://api.github.com/user"]],
		[["gh", "pr", "view", "https://github.com/o/r/pull/1"]],
		[["gh", "pr", "list", "--repo", "https://github.com/o/r"]],
	])("is let by where %j names a server away from home for gh", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});
});
