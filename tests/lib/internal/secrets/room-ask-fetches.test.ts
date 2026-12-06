/**
 * The command of a secret ask from another machine is refused, before
 * Joel sees it, where it tells a program that fetches (curl, wget, xh
 * or httpie) what to do where the production-cloud guard doesn't read
 * it: in the call's own words, since nothing may run before the call
 * (room-ask-plain.test.ts). One whose words only look like that is let
 * through.
 */

import { describe, expect, it } from "vitest";
import { reachesProduction } from "../../../../lib/internal/secrets/room-ask-production.ts";

describe("a command whose fetching the guard can't read", () => {
	const projects = [{ id: "prod-project", number: "123456789012" }];

	// The guard is asked before the list reads the call, and a call of
	// curl's it can't read is no read to it: held to every production
	// project where curl fills in a method, and to each the call names
	// where an option is one the guard doesn't take as curl does. The
	// option it stopped at is said with why, as far as its `=`, and
	// never an address or a word run on to an option, either of which
	// may hold a sign-in name (the round on #2917, F2).
	const ADDRESS = "https://example.com/prod-project";
	const unknown = (word: string) =>
		`gives curl a word opening ${word} that is no option of curl 8.23's`;
	it.each([
		[
			["curl", "--variable", "m=DELETE", "--expand-request", "{{m}}", "x"],
			"has curl fill --expand-request in from a variable",
		],
		[
			["curl", "--config", "request.txt", ADDRESS],
			"has curl take its options from a file (--config)",
		],
		[
			["sh", "-c", `curl -K- ${ADDRESS}`],
			"has curl take its options from a file (-K)",
		],
		// Of several calls it can't read, the first one's word.
		[
			["sh", "-c", `curl --sile ${ADDRESS}; curl --bogus ${ADDRESS}`],
			unknown("--sile"),
		],
		[["curl", "--req", "DELETE", ADDRESS], unknown("--req")],
		// An option curl doesn't know, long or short, with a method beside it.
		[["curl", "--sile", "-X", "DELETE", ADDRESS], unknown("--sile")],
		[["curl", "-W", "-X", "DELETE", ADDRESS], unknown("-W")],
		[["curl", "--no-next", ADDRESS], unknown("--no-next")],
		// A password run on to its option is never said.
		[["curl", "--userjoel:hunter2", ADDRESS], unknown("--user")],
		[
			["curl", "--next", ADDRESS],
			"gives curl --next with no address before it",
		],
		[
			["curl", "--expand-request={{m}}", ADDRESS],
			"has curl fill --expand-request in from a variable",
		],
		// A header's line end, which curl sends as a line of its own.
		[
			["curl", "-H", "X: a\nb", ADDRESS],
			"gives curl a line's end in what -H holds",
		],
		[
			["curl", "https://joel:secret@example.com/prod-project\nx"],
			"gives curl a line's end in an address",
		],
		[
			["curl", "-H", "Content-Length: 0", "-d", "x", ADDRESS],
			"gives curl a body's length or coding (-H) that isn't curl's own count, or a header the shell may fill in to say one",
		],
		[
			[
				"curl",
				"-X",
				"DELETE",
				"https://joel:secret@example.com/prod-project",
				"--sile",
			],
			unknown("--sile"),
		],
		// wget's, read as wget 1.25 takes each: an option it takes for
		// several or for none, a setting it doesn't have, a file it
		// reads addresses from, a line's end in a referrer, a blank in
		// a method and a body's length that isn't wget's own count.
		[
			["wget", "--pro", ADDRESS],
			"gives wget a word opening --pro that is no one option of wget 1.25's",
		],
		[
			["wget", "--bogus", ADDRESS],
			"gives wget a word opening --bogus that is no one option of wget 1.25's",
		],
		[
			["wget", "-e", "bogus=1", ADDRESS],
			"has wget run a line (-e) that is no setting of wget 1.25's",
		],
		[
			["wget", "--exec=bogus=1", ADDRESS],
			"has wget run a line (--exec) that is no setting of wget 1.25's",
		],
		[
			["wget", "--inp=urls.txt", ADDRESS],
			"has wget take its options or addresses from a file (--inp)",
		],
		[
			["wget", "--referer=a\r\nX: y", ADDRESS],
			"gives wget a line's end in what --referer holds",
		],
		[
			["wget", "--method=GET /other?", ADDRESS],
			"gives wget a method (--method) with a blank in it, or one the shell may fill in, which wget sends as written",
		],
		[
			["wget", "--header=Content-Length: 0", "--post-data=x", ADDRESS],
			"gives wget a body's length or coding (--header) that isn't wget's own count, or a header the shell may fill in to say one",
		],
		// A password run on to its option is never said.
		[
			[
				"wget",
				"--bogus=hunter2",
				"https://joel:secret@example.com/prod-project",
			],
			"gives wget a word opening --bogus that is no one option of wget 1.25's",
		],
	])(
		"is refused as a change where %j is one the guard can't read, and says it %s",
		(argv, why) => {
			expect(reachesProduction(argv, { projects })).toBe(
				`its command would change a production project; its command ${why}, so what it would do can't be read`,
			);
		},
	);

	// The same round, F10 and F15: a change the guard read is said as
	// one and nothing more, whatever stands beside it that the list
	// below would have a cause for.
	it.each([
		[["curl", "-X", "DELETE", ADDRESS]],
		[["curl", "--request=DELETE", ADDRESS]],
		[["curl", "--variable", "x=1", "-X", "DELETE", ADDRESS]],
		[["curl", "-X", "DELETE", "-o", "out#1", ADDRESS]],
		// wget's method by a setting or an option cut short, read since
		// 6 December as wget takes it.
		[["wget", "-e", "method=DELETE", ADDRESS]],
		[["wget", "--meth=DELETE", ADDRESS]],
		[["wget", "--post-d=x", ADDRESS]],
	])("is refused as a change and no more where the guard read %j", (argv) => {
		expect(reachesProduction(argv, { projects })).toBe(
			"its command would change a production project",
		);
	});

	// The round on #2730, F: a config file can set curl's method and address.
	it.each([
		[["curl", "-K", "request.txt"]],
		[["curl", "--config", "request.txt", "https://example.com/list"]],
		[["curl", "-sSK", "request.txt"]],
		[["sh", "-c", "curl -K- https://example.com/list"]],
		[["bash", "-c", "curl --config request.txt"]],
	])("is refused where %j has curl take its options from a file", (argv) => {
		expect(reachesProduction(argv, { projects })).toBe(
			"its command has curl take its options from a file, so what it would do can't be read",
		);
	});

	// The round on #2736, B: a method can be made from a variable, run
	// as a setting, or told by an option's name cut short. Since 6
	// December the guard holds a method made so to be a change, which
	// is said first (cloud-http-options.test.ts), so an address is
	// made here.
	it.each([
		[
			["wget", "--config=/tmp/rc", "https://example.com/list"],
			"its command has wget take its options from a file",
		],
		[
			[
				"curl",
				"--variable",
				"p=a",
				"--expand-url",
				"https://example.com/{{p}}",
			],
			"its command has curl make its options from variables",
		],
		[
			["curl", "--expand-url=https://example.com/{{p}}"],
			"its command has curl make its options from variables",
		],
		[
			["wget", "-e", "method=DELETE", "https://example.com/list"],
			"its command has wget run a line of its settings",
		],
		[
			["wget", "-qe", "method=DELETE", "https://example.com/list"],
			"its command has wget run a line of its settings",
		],
		[
			["wget", "--execute=method=DELETE", "https://example.com/list"],
			"its command has wget run a line of its settings",
		],
		[
			["curl", "--req", "DELETE", "https://example.com/list"],
			"its command cuts an option of curl's short",
		],
		[
			["curl", "--conf", "request.txt"],
			"its command cuts an option of curl's short",
		],
		[
			["wget", "--meth=DELETE", "https://example.com/list"],
			"its command cuts an option of wget's short",
		],
		[
			["wget", "--post-d=x", "https://example.com/list"],
			"its command cuts an option of wget's short",
		],
		// The round on #2738, C: xh and httpie are read as curl is.
		[
			["http", "--ra=x", "https://example.com/prod-project"],
			"its command cuts an option of http's short",
		],
		[
			["xh", "--ra=x", "https://example.com/list"],
			"its command cuts an option of xh's short",
		],
		[
			["wget", "--use-askpass=/tmp/x", "https://example.com/list"],
			"its command has wget run a program for it",
		],
		[
			["wget", "--use-ask=/tmp/x", "https://example.com/list"],
			"its command cuts an option of wget's short",
		],
	])(
		"is refused where %j tells a program that fetches what to do where the guard doesn't read it",
		(argv, why) => {
			expect(reachesProduction(argv, { projects })).toBe(
				`${why}, so what it would do can't be read`,
			);
		},
	);

	// The round on #2738, A: a call may write the file its program
	// looks for its options in, for the next call to find.
	it.each([
		[["curl", "-o", "/home/joel/.curlrc", "https://example.com/list"]],
		[["sh", "-c", "curl -o /home/joel/.curl''rc https://example.com/list"]],
		[["wget", "-O", "/home/joel/.wgetrc", "https://example.com/list"]],
		[
			[
				"http",
				"https://example.com/list",
				"--output=/home/joel/.config/httpie/config.json",
				"--download",
			],
		],
		[["xh", "--output=config.json", "https://example.com/list"]],
		// The round on #2748, D: a folder and a file's name told in two
		// words, and xh's own folder.
		[["wget", "-P", "/home/joel/.config/httpie", "https://example.com/x"]],
		[
			[
				"curl",
				"--output-dir",
				"/home/joel/.config/xh",
				"-O",
				"https://example.com/config.json",
			],
		],
		// The round on #2743, I: one of them may write what another reads.
		[["wget", "-O", "/home/joel/.curlrc", "https://example.com/list"]],
		[["curl", "-o", "/home/joel/.wgetrc", "https://example.com/list"]],
		[
			[
				"curl",
				"-o",
				"/home/joel/.config/httpie/config.json",
				"https://example.com/list",
			],
		],
	])(
		"is refused where %j names a file a program that fetches takes its options from",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				"its command names a file a program that fetches takes its options from, so what it would do can't be read",
			);
		},
	);

	// The same round, D: curl writes `#1` in a file's name as the first
	// list or range of its address.
	it("is refused where curl names a file from parts of its address", () => {
		expect(
			reachesProduction(
				["curl", "-o", "/home/joel/.curl#1", "https://example.com/{rc}"],
				{ projects },
			),
		).toBe(
			"its command has curl name a file from parts of its address, so what it would do can't be read",
		);
	});

	it.each([
		[["wget", "-qO-", "https://example.com/prod-project"]],
		[["wget", "-O/dev/null", "--tries=2", "https://example.com/list"]],
		[["curl", "--retry", "3", "--compressed", "https://example.com/list"]],
		[["curl", "--get", "--data-urlencode", "q=x", "https://example.com/list"]],
		[["curl", "-o", "config.json", "https://example.com/config.json"]],
		[["http", "GET", "https://example.com/prod-project"]],
		[
			[
				"curl",
				"-s",
				"--connect-timeout",
				"5",
				"-H",
				"K: v",
				"https://example.com/K",
			],
		],
	])(
		"lets %j through, whose words only look like one told elsewhere",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBeUndefined();
		},
	);
});
