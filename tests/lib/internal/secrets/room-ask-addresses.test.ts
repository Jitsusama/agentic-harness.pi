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
		[["curl", "https://example.com/{a,b}/[1-3]"]],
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
		[["http", "--ignore-netrc", "https://example.com/list", "Host:localhost"]],
		[["xh", "--ignore-netrc", "post", "https://example.com/x", "a=b"]],
		[["https", "--ignore-netrc", "PUT", "example.com/x", "path=v1/x"]],
		[["https", "--ignore-netrc", "https://example.com/x"]],
	])("is let by where %j reaches a host that is none of home's", (call) => {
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
		[
			["helm", "upgrade", "x", "y", "-f", "a.yaml,http://example.com/v.yaml"],
			"http://example.com/v.yaml",
		],
		[["gh", "api", "http://localhost:8080/x"], "http://localhost:8080/x"],
		// The round on #2766, C and E: an address past a word's start.
		[
			["kubectl", "apply", "-f=http://localhost:8080/x.yaml"],
			"http://localhost:8080/x.yaml",
		],
		[
			["helm", "upgrade", "x", "y", "-f=http://example.com/v.yaml"],
			"http://example.com/v.yaml",
		],
		[
			["helm", "install", "x", "y", "--set-file", "k=http://localhost/x"],
			"http://localhost/x",
		],
		[
			["helm", "install", "x", "y", "--set-file=https://a.example/k=ftp://b"],
			"ftp://b",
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
		[["kubectl", "apply", "-f", "https://example.com/x.yaml"]],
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
		[["helm", "install", "x", "y", "--set-file", "k=https://example.com/k"]],
		[["helm", "install", "x", "y", "--set-file", "k=cert.pem,l=key.pem"]],
		[["kubectl", "apply", "-f=https://example.com/x.yaml"]],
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
				`its command has ${call[0]} read home's .netrc for the host it calls, which ${HANDS_BACK} where that host or its headers show it; it is written with --ignore-netrc`,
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
	])("is refused where %j names a server at home for gh", (call, named) => {
		expect(notAsked(call)?.why).toBe(
			`its command names the server gh speaks to (${named}), and a room's ask reaches only a host named with a dot, none of them at home`,
		);
	});

	it.each([
		[["gh", "api", "user", "--hostname", "github.com"]],
		[["gh", "pr", "list", "-R", "github.com/o/r"]],
		[["gh", "pr", "list", "-R=o/r"]],
		[["gh", "pr", "list", "--repo=ghe.example.com/o/r.x"]],
		[["gh", "pr", "list", "--repo", "https://github.com/o/r"]],
	])("is let by where %j names a server away from home for gh", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});
});
