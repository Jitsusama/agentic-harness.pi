/**
 * The command of a secret ask from another machine is refused, before
 * Joel sees it, where it tells a program that fetches (curl, wget, xh
 * or httpie) what to do where the production-cloud guard doesn't read
 * it, or changes where a cloud program is found; one whose words only
 * look like that is let through.
 */

import { describe, expect, it } from "vitest";
import { reachesProduction } from "../../../../lib/internal/secrets/room-ask-production.ts";

describe("a command whose fetching the guard can't read", () => {
	const projects = [{ id: "prod-project", number: "123456789012" }];

	// The round on #2730, F: a config file can set curl's method and address.
	it.each([
		[["curl", "-K", "request.txt"]],
		[["curl", "--config", "request.txt", "https://example.com/prod-project"]],
		[["curl", "-sSK", "request.txt"]],
		[["sh", "-c", "curl -K- https://example.com/prod-project < request.txt"]],
		[["env", "curl", "--config", "request.txt"]],
	])("is refused where %j has curl take its options from a file", (argv) => {
		expect(reachesProduction(argv, { projects })).toBe(
			"its command has curl take its options from a file, so what it would do can't be read",
		);
	});

	// The round on #2736, B: a file of options is found from the home a
	// command sets, and a method can be made from a variable, run as a
	// setting, or told by an option's name cut short.
	it.each([
		[
			["sh", "-c", "CURL_HOME=/tmp/x curl https://example.com/prod-project"],
			"its command has curl take its options from a file",
		],
		[
			["env", "XDG_CONFIG_HOME=/tmp/x", "curl", "https://example.com/list"],
			"its command has curl take its options from a file",
		],
		[
			["sh", "-c", "export HOME=/tmp/x; curl https://example.com/list"],
			"its command has curl take its options from a file",
		],
		[
			["sh", "-c", "WGETRC=/tmp/rc wget https://example.com/list"],
			"its command has wget take its options from a file",
		],
		[
			["wget", "--config=/tmp/rc", "https://example.com/list"],
			"its command has wget take its options from a file",
		],
		[
			["curl", "--variable", "m=DELETE", "--expand-request", "{{m}}", "x"],
			"its command has curl make its options from variables",
		],
		[
			["curl", "--expand-url=https://example.com/{{p}}"],
			"its command has curl make its options from variables",
		],
		[
			["wget", "-e", "method=DELETE", "https://example.com/prod-project"],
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
			["curl", "--req", "DELETE", "https://example.com/prod-project"],
			"its command cuts an option of curl's short",
		],
		[
			["curl", "--conf", "request.txt"],
			"its command cuts an option of curl's short",
		],
		[
			["wget", "--meth=DELETE", "https://example.com/prod-project"],
			"its command cuts an option of wget's short",
		],
		[
			["wget", "--post-d=x", "https://example.com/prod-project"],
			"its command cuts an option of wget's short",
		],
	])(
		"is refused where %j tells curl or wget what to do where the guard doesn't read it",
		(argv, why) => {
			expect(reachesProduction(argv, { projects })).toBe(
				`${why}, so what it would do can't be read`,
			);
		},
	);

	// The round on #2738, A and C: a home was sought as a word setting it
	// with `=`, as written, for curl and wget alone.
	it.each([
		[
			["sh", "-c", 'export H""OME=/tmp/x; curl https://example.com/list'],
			"curl",
		],
		[["sh", "-c", "read HOME < /tmp/x; curl https://example.com/list"], "curl"],
		// `\x7b` is a brace: sh expands the variable, not JavaScript.
		[
			["sh", "-c", ": $\x7bHOME:=/tmp/x}; curl https://example.com/list"],
			"curl",
		],
		[["env", "-u", "HOME", "curl", "https://example.com/list"], "curl"],
		[
			["sh", "-c", "SYSTEM_WGETRC=/tmp/rc wget https://example.com/list"],
			"wget",
		],
		[["env", "HTTPIE_CONFIG_DIR=/tmp/x", "http", "example.com/list"], "http"],
		[["sh", "-c", "XH_CONFIG_DIR=/tmp/x xh https://example.com/list"], "xh"],
		[["sh", "-c", "HOME=/tmp/x https example.com/list"], "https"],
	])(
		"is refused where %j names a home of %s's options as more than a read of it",
		(argv, program) => {
			expect(reachesProduction(argv, { projects })).toBe(
				`its command has ${program} take its options from a file, so what it would do can't be read`,
			);
		},
	);

	// The same round, A: a command may write the file where the program
	// looks for it, with no home set.
	it.each([
		[
			[
				"sh",
				"-c",
				"echo 'request = DELETE' > ~/.curlrc; curl https://example.com/prod-project",
			],
			"curl",
		],
		[
			["sh", "-c", "echo method=DELETE > ~/.wget''rc; wget example.com/list"],
			"wget",
		],
		[
			[
				"sh",
				"-c",
				"echo '{}' > ~/.config/httpie/config.json; http example.com/list",
			],
			"http",
		],
	])(
		"is refused where %j names a file %s takes its options from",
		(argv, program) => {
			expect(reachesProduction(argv, { projects })).toBe(
				`its command names a file ${program} takes its options from, so what it would do can't be read`,
			);
		},
	);

	// The same round, C, and what its reading turned up: the guard takes
	// a word after an option for the option's value, and httpie's method
	// is a word.
	it.each([
		[
			["http", "--ra=x", "https://example.com/prod-project"],
			"its command cuts an option of http's short",
		],
		[
			["http", "--check-status", "DELETE", "https://example.com/prod-project"],
			"its command names a method after an option of http's",
		],
		[
			["xh", "-v", "post", "https://example.com/list"],
			"its command names a method after an option of xh's",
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
		"is refused where %j tells a program that fetches what to do past the guard's reading",
		(argv, why) => {
			expect(reachesProduction(argv, { projects })).toBe(
				`${why}, so what it would do can't be read`,
			);
		},
	);

	// A bare name runs whatever lies where PATH points.
	it.each([
		[["env", "PATH=/tmp/x:/usr/bin", "gcloud", "projects", "list"]],
		[["sh", "-c", "export PATH=/tmp/x:$PATH; kubectl get pods"]],
		[["sh", "-c", 'P""ATH=/tmp/x curl https://example.com/list']],
	])("is refused where %j changes where a cloud program is found", (argv) => {
		expect(reachesProduction(argv, { projects })).toBe(
			"its command changes where its programs are found, so what it would do can't be read",
		);
	});

	it.each([
		[["wget", "-qO-", "https://example.com/prod-project"]],
		[["wget", "-O/dev/null", "--tries=2", "https://example.com/list"]],
		[["curl", "--retry", "3", "--compressed", "https://example.com/list"]],
		[["curl", "--get", "--data-urlencode", "q=x", "https://example.com/list"]],
		[["sh", "-c", "HOME=/tmp/x gcloud auth list"]],
		[["curl", "-o", "$HOME/out", "https://example.com/list"]],
		[["sh", "-c", 'curl -o "$\x7bHOME}/out" https://example.com/list']],
		[["sh", "-c", "MY_HOME=/tmp/x curl https://example.com/list"]],
		[["http", "GET", "https://example.com/prod-project"]],
		[["http", "--check-status", "GET", "https://example.com/list"]],
		[["sh", "-c", "echo $PATH; gcloud projects list"]],
		[["env", "PATH=/tmp/x", "ls"]],
	])(
		"lets %j through, whose words only look like one told elsewhere",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBeUndefined();
		},
	);

	it("lets a curl through whose words only look like a config's", () => {
		expect(
			reachesProduction(
				[
					"curl",
					"-s",
					"--connect-timeout",
					"5",
					"-H",
					"K: v",
					"https://example.com/K",
				],
				{ projects },
			),
		).toBeUndefined();
	});
});
