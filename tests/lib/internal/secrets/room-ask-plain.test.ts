/**
 * The command of a secret ask from another machine is refused, before
 * Joel sees it, where a shell would make more of its words than is
 * written: where a word holds more to fill in than the secret, where a
 * shell is anything but the command itself handed one plain command,
 * where a cloud program's call isn't the command's one call, and where
 * the call writes an option that may take the word after it. Each is a
 * way for what runs to differ from what the production-cloud guard
 * read.
 */

import { describe, expect, it } from "vitest";
import {
	oneCall,
	standsAlone,
} from "../../../../lib/internal/secrets/room-ask-plain.ts";
import { reachesProduction } from "../../../../lib/internal/secrets/room-ask-production.ts";

const projects = [{ id: "prod-project", number: "123456789012" }];

const UNREAD = ", so what it would do can't be read";

/** The refusal of a shell run as anything but `sh -c` of one plain command. */
const NOT_PLAIN = `its command runs a shell as anything but sh -c of one plain command${UNREAD}`;

/** The refusal of a word that may run the command's other words as a script. */
const named = (name: string): string =>
	`its command names ${name} as a word of its own, which may run its other words as a script${UNREAD}`;

/** The refusal of a call of `program` that isn't its command's one plain call. */
const alone = (program: string): string =>
	`its command runs ${program} as more than its one plain call${UNREAD}`;

/** The refusal of a call of `program` that writes an option apart from its value. */
const apart = (program: string): string =>
	`its command writes an option apart from its value in ${program}'s call${UNREAD}`;

// The round on #2741, A: each name the refusals sought as written
// could be spelled another way by what a shell builds as it runs.
describe("what a command's words hold for a shell to fill in", () => {
	it.each([
		[["sh", "-c", "gcl$(printf o)ud projects delete prod-project"]],
		[["sh", "-c", "export $'PATH'=/tmp/x; curl https://example.com/list"]],
		[["sh", "-c", "H$(:)OME=/tmp/x curl https://example.com/list"]],
		[["sh", "-c", "echo x > ~/.cu`:`rlrc; curl https://example.com/list"]],
		[["sh", "-c", "g$x'cloud' projects delete pr$x'od-project'"]],
		[["sh", "-c", "curl https://example.com/$1", "sh", "list"]],
		[["sh", "-c", "echo $HOME; npm publish"]],
		[["/bin/sh", "-c", "echo $HOME"]],
		[["bash", "-c", "eval 'g$(:)cloud projects list'"]],
		[["env", "-S", "sh -c 'echo $HOME'"]],
		[["timeout", "9", "/bin/bash", "-c", 'sh -c "echo \\$(id)"']],
		[["kubectl", "exec", "pod", "--", "sh", "-c", "echo $HOSTNAME"]],
		// The round on #2743, A: a word is a script to whatever is handed
		// it, so one is held to this whether or not a shell is named.
		[["watch", "gcl$(printf o)ud projects delete pr$(:)od-project"]],
		[["script", "-c", "gcl$(printf o)ud projects list"]],
		[["git", "-c", "alias.x=!gcl$(printf o)ud projects list", "x"]],
		[["gh", "api", "graphql", "-f", "query=query($n:String!){viewer{login}}"]],
		[["curl", "https://example.com/it's?a=$(id)"]],
		[["echo", "`date`"]],
		// The same round, C: `env -S` splits a word into a command.
		[["env", "-Ssh -c 'echo $HOME'"]],
	])("is refused where %j holds more than the secret", (argv) => {
		expect(reachesProduction(argv, { projects })).toBe(
			`its command holds more than $SECRET for a shell to fill in${UNREAD}`,
		);
	});

	it("takes the secret's variable by the name the ask gives it", () => {
		const argv = ["sh", "-c", 'gh api user -H "Authorization: Bearer $TOKEN"'];

		expect(reachesProduction(argv, { projects }, "TOKEN")).toBeUndefined();
		expect(reachesProduction(argv, { projects }, "API_TOKEN")).toBe(
			`its command holds more than $API_TOKEN for a shell to fill in${UNREAD}`,
		);
		expect(
			reachesProduction(["sh", "-c", 'echo "$TOKEN_2"'], { projects }, "TOKEN"),
		).toBe(
			`its command holds more than $TOKEN for a shell to fill in${UNREAD}`,
		);
		expect(reachesProduction(argv, { projects })).toBe(
			`its command holds more than $SECRET for a shell to fill in${UNREAD}`,
		);
	});

	// An item with nothing in it would make the two parts one word, or
	// leave one part a name by itself (the round on #2743, B).
	it.each([
		// `\x7b` is a brace: sh expands the variable, not JavaScript.
		[["sh", "-c", "g$\x7bSECRET}cloud projects list"]],
		[["sh", "-c", "g$\x7bSECRET}''cloud projects list"]],
		[["sh", "-c", "rm -r /srv/prod$SECRET-project"]],
		[["sh", "-c", 'rm -r /srv/pro"$SECRET"d-project']],
		[["sh", "-c", "$SECRET'x' projects list"]],
		[["sh", "-c", "$SECRET''gcloud projects list"]],
		[["sh", "-c", "gc$SECRET\\loud projects list"]],
		[["curl", "https://example.com/pro$SECRET"]],
	])("is refused where %j reads the secret beside a part of a name", (argv) => {
		expect(reachesProduction(argv, { projects })).toBe(
			`its command joins two parts of a word with $SECRET${UNREAD}`,
		);
	});

	it.each([
		[["sh", "-c", 'curl -H "Authorization: Bearer $SECRET" example.com/list']],
		[["sh", "-c", 'curl -u "joel:$SECRET" https://example.com/list']],
		[["sh", "-c", 'curl "https://example.com/list?key=$SECRET&page=2"']],
		// `\x7b` is a brace, as above.
		[["bash", "-c", 'npm publish "--token=$\x7bSECRET}"']],
		[["sh", "-c", "grep -c x$ notes.txt"]],
		[["sh", "-c", 'curl -H "x-api-key:$SECRET" "https://x-$SECRET-y/"']],
		[["curl", "-H", "Authorization: Bearer $SECRET", "example.com/list"]],
		[["gh", "api", "graphql", "-f", "query=query{viewer{login}}"]],
	])(
		"is let through where %j holds the secret's read and nothing else to fill in",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBeUndefined();
		},
	);
});

// The round on #2743, A, C and D: a shell's text is read only where it
// is the command itself and one plain command, so nothing in it is
// built, and what hands words to a shell unseen is refused by name.
describe("a command that runs a shell", () => {
	it.each([
		[["sh", "-c", "gh release upload v1 x.tgz && gh release view v1"]],
		[["sh", "-c", 'printf %s "$SECRET" | gh auth login --with-token']],
		// `\x7b` is a brace, as above.
		[["bash", "-c", 'echo "token=$\x7bSECRET}" > .npmrc; npm publish']],
		[["sh", "-c", "/run/current-system/sw/bin/g? release list"]],
		[["bash", "-c", "gh release {list,view}"]],
		// The round on #2748, C: bash adds to a variable with `+=`.
		[["bash", "-c", "PATH+=:/tmp/x gh release list"]],
		[["sh", "-c", "ls ~/x"]],
		[["sh", "-c", "printf 'kub\\145ctl delete ns x' | sh"]],
		[["sh", "-c", "gh release list\nls"]],
		[["sh", "-c", "gh release list < body.txt"]],
		[["sh", "-c", "(gh release list)"]],
		[["sh", "-c", "gh release list # and then"]],
		[["sh", "-c", "gh release list &"]],
		[["sh", "-c", "gh release list?a=1"]],
		[["sh", "-c", "gh release list [ab]"]],
		[["sh", "-c", "gh release a\\ b"]],
		[["sh", "-c", "! gh release list"]],
		[["sh", "-c", "gh release 'list"]],
		[["sh", "-c", "gh release list", "extra"]],
		[["sh", "-ec", "gh release list"]],
		[["sh", "release.sh"]],
		[["bash"]],
		[["sh", "-c", ""]],
		[["sh", "-c", "GH_HOST=example.com gh release list"]],
		[["sh", "-c", "HOME=/tmp/x curl https://example.com/list"]],
		[["sh", "-c", "curl https://example.com/list | sh"]],
		[["sh", "-c", "gcloud auth list && kubectl get pods"]],
	])("is refused where %j has it run more than one plain command", (argv) => {
		expect(reachesProduction(argv, { projects })).toBe(NOT_PLAIN);
	});

	// The round on #2743, E: read outside quotes, an item with nothing
	// in it leaves no word, and each word after stands one place earlier.
	it.each([
		[["sh", "-c", "http $SECRET https://example.com/prod-project"]],
		[["dash", "-c", "kubectl get pods --token=$SECRET"]],
		[["sh", "-c", "gh api user -H Authorization:$SECRET"]],
	])("is refused where %j reads the secret outside double quotes", (argv) => {
		expect(reachesProduction(argv, { projects })).toBe(
			`its command reads $SECRET outside double quotes${UNREAD}`,
		);
	});

	it.each([
		[["sh", "-c", "eval 'gh release {list,view}'"], "eval"],
		[["sh", "-c", "trap 'gh release list' EXIT"], "trap"],
		[["sh", "-c", "exec gh release list"], "exec"],
		[["bash", "-c", "command gh release list"], "command"],
		[["bash", "-c", "time gh release list"], "time"],
		[["sh", "-c", ". /tmp/x"], "."],
		[["sh", "-c", "echo hello"], "echo"],
	])(
		"is refused where %j has it run a word it keeps for itself",
		(argv, word) => {
			expect(reachesProduction(argv, { projects })).toBe(
				`its command has a shell run ${word}, a word it keeps for itself${UNREAD}`,
			);
		},
	);

	// The round on #2748, B: the program would be the item's to choose.
	it.each([
		[["sh", "-c", '"$SECRET" release list']],
		[["sh", "-c", '"/run/current-system/sw/bin/$SECRET" release list']],
	])("is refused where %j has it run what the secret holds", (argv) => {
		expect(reachesProduction(argv, { projects })).toBe(
			`its command has a shell run what $SECRET holds as its program${UNREAD}`,
		);
	});

	it.each([
		[["zsh", "-c", "gh release list"], "zsh"],
		[["fish", "-c", "gh release list"], "fish"],
		[["env", "busybox", "sh", "-c", "gh release list"], "env"],
		[["/bin/sh", "-c", "gh release list"], "sh"],
		[["../../bin/sh", "-c", "gh release list"], "sh"],
		[["timeout", "9", "sh", "-c", "gh release list"], "sh"],
		[["sh", "-c", "sh -c 'gh release list'"], "sh"],
		[["sh", "-c", "timeout 9 bash release.sh"], "bash"],
		[["watch", "/run/current-system/sw/bin/g? release list"], "watch"],
		[["ssh", "host", "gh release list"], "ssh"],
		[["script", "-c", "gh release list"], "script"],
		[["nix-shell", "--run", "gh release list"], "nix-shell"],
		[["flock", "/tmp/lock", "-c", "gh release list"], "flock"],
		[["timeout", "9", "watch", "gh release list"], "watch"],
		[["sh", "-c", "watch gh release list"], "watch"],
		[["gcloud", "compute", "ssh", "vm"], "ssh"],
		// The round on #2743, C: `env` sets and splits what follows it.
		[["env", "--split-string=sh -c 'gh release list'"], "env"],
		[["env", "GIT_SSH_COMMAND=x", "git", "ls-remote", "origin"], "env"],
		[["/usr/bin/env", "gh", "release", "list"], "env"],
	])(
		"is refused where %j names what may run its other words as a script",
		(argv, name) => {
			expect(reachesProduction(argv, { projects })).toBe(named(name));
		},
	);

	// The round on #2785, C: these are a listed program's own calls,
	// which the door says so of and lets by (room-ask-mentions.test.ts).
	// Only a caller that doesn't say so takes a word of one for a
	// program's name; the why then says only that the word is there
	// (the round on #2743, H).
	it.each([
		[["kubectl", "exec", "pod", "--", "sh"], "sh"],
		[["gh", "release", "create", "v1", "--title", "fish"], "fish"],
	])(
		"takes a word of %j for a program's name only where the call isn't said to be a listed program's",
		(argv, name) => {
			expect(reachesProduction(argv, { projects })).toBe(named(name));
			expect(
				reachesProduction(argv, { projects }, "SECRET", true),
			).toBeUndefined();
		},
	);

	it.each([
		[["sh", "-c", "gh release list"]],
		[["sh", "-c", 'gh api user -H "Authorization: Bearer $SECRET"']],
		[["bash", "-c", "  gh release view 'v1 (final)' --json name  "]],
		[["dash", "-c", '/run/current-system/sw/bin/gh api "repos/o/r"']],
		// The round on #2743, H: a shell's name inside a longer word, or
		// at the end of a path from elsewhere, runs nothing.
		[["gh", "release", "create", "v1", "--title", "fish and nu shells"]],
		[["gh", "release", "create", "v1", "--title=zsh"]],
		[["gh", "repo", "view", "owner/bash"]],
		[["curl", "https://example.com/install/sh"]],
		[["gh", "run", "view", "--log"]],
	])("is let through where %j runs one plain command, or no shell", (argv) => {
		expect(reachesProduction(argv, { projects })).toBeUndefined();
	});
});

// The round on #2748, A: git's alias, tmux and make each hand a word
// to a shell, and curl makes an address's lists and ranges into each
// address in turn, so a name is sought in what a word may be made into.
describe("a name a word would be made into", () => {
	it.each([
		[["git", "-c", "alias.x=!ku{be,}ctl delete ns x", "x"], "kubectl"],
		[["tmux", "new", "env {x=,gcl}oud projects list"], "gcloud"],
		[["make", "--eval=x:;hel{m,} uninstall y"], "helm"],
		[["tmux", "new", "gclou{d..d} projects list"], "gcloud"],
		[["sh", "-c", "'ku{be,}ctl' get pods"], "kubectl"],
	])("is refused where %j names %s by a list", (argv, tool) => {
		expect(reachesProduction(argv, { projects })).toBe(
			`its command names ${tool} by a list or a range${UNREAD}`,
		);
	});

	it.each([
		[
			["tmux", "new", "/run/current-system/sw/bin/kubect? delete ns x"],
			"kubectl",
		],
		[
			["git", "-c", "alias.x=!~/.nix-profile/bin/g*d projects list", "x"],
			"gcloud",
		],
		[["tmux", "new", "../../bin/[h]elm uninstall y"], "helm"],
		[["tmux", "new", "/bin/[!a-g]elm uninstall y"], "helm"],
	])("is refused where %j names %s by a pattern", (argv, tool) => {
		expect(reachesProduction(argv, { projects })).toBe(
			`its command names ${tool} by a pattern${UNREAD}`,
		);
	});

	it.each([
		[["curl", "-X", "DELETE", "https://example.com/v1/{prod-,}project"]],
		[["curl", "-X", "DELETE", "https://example.com/v1/prod-projec[t-t]"]],
		[["curl", "https://example.com/v1/12345678901[2-3:1]"]],
		[["tmux", "new", "rm -r /srv/prod-{project,x}"]],
		[["curl", "https://example.com/{a,{b,prod-project}}"]],
		[["curl", "https://example.com/{a,pro{d,d}-project}"]],
		// The round on #2753, E: a number written with a nought before it
		// keeps its width.
		[["curl", "https://example.com/v1/123456789[012-012]"]],
		[["curl", "https://example.com/v1/1234567890[09-12]"]],
		// The round on #2758, E: curl's range keeps its first number's
		// width, a shell's run the wider of its two.
		[["curl", "https://example.com/v1/12345678901[2-012]"]],
		[["curl", "https://example.com/v1/1234567890[09-012]"]],
		[["tmux", "new", "rm -r /srv/123456789{9..012}"]],
	])(
		"is refused where %j names a production project by a list or a range",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				`its command names a production project by a list or a range${UNREAD}`,
			);
		},
	);

	it("is refused where a word would be made into more words than are read", () => {
		expect(
			reachesProduction(["curl", "https://example.com/[1-300]"], { projects }),
		).toBe(
			`its command makes more words from a list or a range than are read${UNREAD}`,
		);
		expect(
			reachesProduction(
				[
					"curl",
					"https://example.com/{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}",
				],
				{ projects },
			),
		).toBe(
			`its command makes more words from a list or a range than are read${UNREAD}`,
		);
	});

	// The same round, G: braces that never close were read again from
	// each, with no bound.
	it("is refused where finding a word's choices reads past what is read", () => {
		expect(
			reachesProduction(
				["curl", "-d", "{".repeat(6000), "https://example.com/list"],
				{ projects },
			),
		).toBe(
			`its command makes more words from a list or a range than are read${UNREAD}`,
		);
	});

	it.each([
		[["curl", "https://example.com/v1/12345678[99999999999999999999-9]"]],
		[
			[
				"curl",
				"-d",
				`{"a":${"[".repeat(2000)}1${"]".repeat(2000)}}`,
				"https://x.example",
			],
		],
		[
			[
				"curl",
				"-d",
				'{"a":1,"b":{"c":[1,2],"d":"x"}}',
				"https://example.com/list",
			],
		],
		[["curl", "-H", "Accept: */*", "https://example.com/list?a=1"]],
		[["curl", "https://example.com/list/[1-3]"]],
		[["gh", "api", "/repos/o/r/issues?state=open"]],
		[["gsutil", "ls", "gs://bucket/*"]],
		[["curl", "https://example.com/kubect?"]],
		[["gh", "api", "repos/o/r", "--jq", ".[] | {name, id}"]],
		[["curl", "https://example.com/{unclosed"]],
	])("is let through where %j would be made into no such name", (argv) => {
		expect(reachesProduction(argv, { projects })).toBeUndefined();
	});
});

describe("a cloud program's call", () => {
	// The rounds on #2736, #2738 and #2741 each found another way to set
	// a home, a path or a program for a call before it ran. Nothing may
	// run before it now, so none is sought.
	it.each([
		[
			["sh", "-c", 'export H""OME=/tmp/x; curl https://example.com/list'],
			NOT_PLAIN,
		],
		[
			["sh", "-c", "read HOME < /tmp/x; curl https://example.com/list"],
			NOT_PLAIN,
		],
		[["env", "-u", "HOME", "curl", "https://example.com/list"], named("env")],
		[
			["env", "-SHOME=/tmp/x", "curl", "https://example.com/list"],
			named("env"),
		],
		[
			["sh", "-c", "SYSTEM_WGETRC=/tmp/rc wget https://example.com/list"],
			NOT_PLAIN,
		],
		[
			["env", "HTTPIE_CONFIG_DIR=/tmp/x", "http", "example.com/list"],
			named("env"),
		],
		[
			["env", "PATH=/tmp/x:/usr/bin", "gcloud", "projects", "list"],
			named("env"),
		],
		[["sh", "-c", "export PATH=/tmp/x:/usr/bin; kubectl get pods"], NOT_PLAIN],
		[["env", "-P", "/tmp/x", "curl", "https://example.com/list"], named("env")],
		[
			["sh", "-c", "hash -p /tmp/x curl; curl https://example.com/list"],
			NOT_PLAIN,
		],
		[
			["sh", "-c", "curl() { /tmp/x; }; curl https://example.com/list"],
			NOT_PLAIN,
		],
		[["sh", "-c", "CLOUDSDK_PYTHON=/tmp/x gcloud projects list"], NOT_PLAIN],
		[["sh", "-c", "LD_PRELOAD=/tmp/x.so gcloud projects list"], NOT_PLAIN],
		[["sh", "-c", "BASH_ENV=/tmp/x bash -c 'gcloud projects list'"], NOT_PLAIN],
		[["sh", "-c", "KUBECONFIG=/tmp/x kubectl get pods"], NOT_PLAIN],
		[
			["sh", "-c", "echo 'request = DELETE' > ~/.curlrc; curl example.com"],
			NOT_PLAIN,
		],
	])(
		"is refused where %j sets something for it before it runs",
		(argv, why) => {
			expect(reachesProduction(argv, { projects })).toBe(why);
		},
	);

	// The same round, D: a folder of helm's plugins names helm where no
	// call of it is read, which was refused before.
	it("is refused where a folder of plugins is set for helm, as naming it unread", () => {
		expect(
			reachesProduction(
				["sh", "-c", "HELM_PLUGINS=/tmp/x helm template chart"],
				{ projects },
			),
		).toBe("its command names helm where what it would do can't be read");
	});

	it.each([
		[["/run/current-system/sw/bin/kubectl", "get", "pods"], "kubectl"],
		[["timeout", "5", "curl", "https://example.com/list"], "curl"],
		[["gcloud", "compute", "scp", "--command=gcloud version"], "gcloud"],
		[["python3", "-c", "print('hello')", "curl"], "curl"],
		[["docker", "run", "image", "gcloud", "projects", "list"], "docker"],
		[["sh", "-c", "timeout 5 curl https://example.com/list"], "curl"],
		[["sh", "-c", "xargs kubectl get pods"], "kubectl"],
	])(
		"is refused where %j runs it as more than the command's one plain call",
		(argv, program) => {
			expect(reachesProduction(argv, { projects })).toBe(alone(program));
		},
	);

	it.each([
		['curl "`id`"'],
		["curl $HOME"],
		['curl "a\\\nb"'],
		['curl "a\\'],
		["curl 'a"],
		["'' curl https://example.com/list"],
		["curl $SECRET"],
		["curl https://example.com/*"],
		["curl https://example.com/{a,b}"],
		["curl -o ~/out https://example.com/list"],
		["curl https://example.com/list; ls"],
		["curl https://example.com/list > out.txt"],
	])("isn't curl's one plain call where the line is %j", (script) => {
		expect(
			standsAlone(["sh", "-c", script], "curl", "SECRET"),
			"it was taken for the one plain call",
		).toBe(false);
	});

	it.each([
		['curl "a\\"b" "c\\d"'],
		["'curl' https://example.com/list"],
		['cu"r"l https://example.com/list'],
		["\tcurl\thttps://example.com/list"],
		['curl "$SECRET"'],
	])("is curl's one plain call where the line is %j", (script) => {
		expect(
			standsAlone(["sh", "-c", script], "curl", "SECRET"),
			"it wasn't taken for the one plain call",
		).toBe(true);
	});

	it("isn't a shell's one plain call where the shell is named by a path, or handed more", () => {
		const line = "curl https://example.com/list";

		expect(
			standsAlone(["/bin/sh", "-c", line], "curl", "SECRET"),
			"a shell by its path was read",
		).toBe(false);
		expect(
			standsAlone(["sh", "-c", line, "more"], "curl", "SECRET"),
			"a shell handed a fourth word was read",
		).toBe(false);
		expect(
			standsAlone(["sh", "-ec", line], "curl", "SECRET"),
			"a shell told more than -c was read",
		).toBe(false);
		expect(
			standsAlone(["zsh", "-c", line], "curl", "SECRET"),
			"another shell was read",
		).toBe(false);
	});

	it.each([
		[["curl", "https://example.com/list"]],
		[["sh", "-c", 'curl -H "Authorization: Bearer $SECRET" example.com/list']],
		[
			[
				"bash",
				"-c",
				"curl -d '{\"a\":1,\"b\":2}' -H 'Content-Type: application/json' https://example.com/list",
			],
		],
		[
			[
				"dash",
				"-c",
				'kubectl get pods "--token=$SECRET" --namespace=kube-system',
			],
		],
		[["sh", "-c", "gcloud projects list --format='value(projectId)'"]],
		[["sh", "-c", '  curl "https://example.com/list?a=1&b=2"  ']],
	])("is let through where %j is the command's one plain call", (argv) => {
		expect(reachesProduction(argv, { projects })).toBeUndefined();
	});

	// The round on #2741, B: the guard takes the word after an option it
	// doesn't know for the option's value, and the word after that for
	// the verb or the method.
	it.each([
		[
			[
				"kubectl",
				"--disable-compression",
				"run",
				"logs",
				"--image=example.com/tool",
			],
			"kubectl",
		],
		[
			["helm", "--kube-insecure-skip-tls-verify", "install", "list", "./chart"],
			"helm",
		],
		[["http", "--check-status", "DELETE", "https://example.com/list"], "http"],
		[["http", "--check-status", "https://example.com/list", "k=v"], "http"],
		[["xh", "-v", "post", "https://example.com/list"], "xh"],
		[
			["gcloud", "compute", "instances", "list", "--project", "prod-project"],
			"gcloud",
		],
		[["kubectl", "get", "pods", "-n", "kube-system"], "kubectl"],
		[
			["docker", "--context", "x", "pull", "example.com/prod-project/image"],
			"docker",
		],
		[
			["docker", "-D", "run", "pull", "example.com/prod-project/tool"],
			"docker",
		],
		[["docker", "-D", "pull", "example.com/prod-project/image"], "docker"],
		[
			["docker", "run", "image", "python3", "-c", "delete('prod-project')"],
			"docker",
		],
		// The round on #2743, F: kubectl, helm and docker take the next
		// word for an option's value though it is an option itself.
		[
			["kubectl", "delete", "ns", "x", "--namespace", "--context=other"],
			"kubectl",
		],
		[["kubectl", "delete", "ns", "x", "--namespace", "--context"], "kubectl"],
		[["helm", "list", "--kube-context", "--debug"], "helm"],
		[["kubectl", "exec", "pod", "--stdin", "--", "ls"], "kubectl"],
	])(
		"is refused where %j writes an option that may take the word after it",
		(argv, program) => {
			expect(reachesProduction(argv, { projects })).toBe(apart(program));
		},
	);

	it("is refused as a change where the guard finds the method past the option", () => {
		expect(
			reachesProduction(
				[
					"http",
					"--check-status",
					"DELETE",
					"https://example.com/prod-project",
				],
				{ projects },
			),
		).toBe("its command would change a production project");
	});

	it.each([
		[["kubectl", "get", "pods", "--namespace=kube-system", "-A"]],
		[["kubectl", "get", "--namespace=kube-system", "pods"]],
		[["kubectl", "get", "pods", "-A", "--namespace=kube-system"]],
		[["kubectl", "get", "pods", "--output=json", "--show-labels"]],
		[["gsutil", "cp", "-", "gs://bucket/x"]],
		[["http", "GET", "https://example.com/prod-project", "--check-status"]],
		[["helm", "list", "--all-namespaces", "--debug"]],
		[["kubectl", "exec", "pod", "-it", "--", "ls", "-l", "/tmp"]],
		[["curl", "-H", "Accept: text/plain", "-o", "out", "https://example.com"]],
		[["wget", "-O", "out", "https://example.com/list"]],
		[["gsutil", "ls", "gs://bucket"]],
	])(
		"is let through where %j writes each option with its value, as one known to take none, or last",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBeUndefined();
		},
	);
});

describe("the words of a command's one call", () => {
	it("are its own, or those of the one plain command a shell is handed", () => {
		expect(oneCall(["curl", "https://example.com"], "TOKEN")).toEqual([
			"curl",
			"https://example.com",
		]);
		expect(
			oneCall(
				["bash", "-c", 'gh api user -H "Authorization: Bearer $TOKEN"'],
				"TOKEN",
			),
		).toEqual(["gh", "api", "user", "-H", "Authorization: Bearer $TOKEN"]);
	});

	it("are the command's own where it hands a shell anything else", () => {
		const piped = ["sh", "-c", "curl https://example.com | sort"];

		expect(oneCall(piped, "TOKEN")).toEqual(piped);
		expect(oneCall(["sh", "-x", "-c", "curl"], "TOKEN")).toEqual([
			"sh",
			"-x",
			"-c",
			"curl",
		]);
	});
});
