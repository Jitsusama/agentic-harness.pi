/**
 * The command of a secret ask from another machine is refused, before
 * Joel sees it, where a shell would fill in more than the secret, where
 * a cloud program's call isn't the command's one plain call, and where
 * the call writes an option apart from its value: each is a way for
 * what runs to differ from what the production-cloud guard read.
 */

import { describe, expect, it } from "vitest";
import { standsAlone } from "../../../../lib/internal/secrets/room-ask-plain.ts";
import { reachesProduction } from "../../../../lib/internal/secrets/room-ask-production.ts";

const projects = [{ id: "prod-project", number: "123456789012" }];

const UNREAD = ", so what it would do can't be read";

/** The refusal of a call of `program` that isn't its command's one plain call. */
const alone = (program: string): string =>
	`its command runs ${program} as more than its one plain call${UNREAD}`;

/** The refusal of a call of `program` that writes an option apart from its value. */
const apart = (program: string): string =>
	`its command writes an option apart from its value in ${program}'s call${UNREAD}`;

// The round on #2741, A: each name the refusals sought as written
// could be spelled another way by what a shell builds as it runs.
describe("a command that names a shell", () => {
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
	])("is refused where %j has it fill in more than the secret", (argv) => {
		expect(reachesProduction(argv, { projects })).toBe(
			`its command has a shell fill in more than $SECRET${UNREAD}`,
		);
	});

	it("takes the secret's variable by the name the ask gives it", () => {
		const argv = ["sh", "-c", 'gh api user -H "Authorization: Bearer $TOKEN"'];

		expect(reachesProduction(argv, { projects }, "TOKEN")).toBeUndefined();
		expect(reachesProduction(argv, { projects }, "TOKEN_2")).toBe(
			`its command has a shell fill in more than $TOKEN_2${UNREAD}`,
		);
		expect(
			reachesProduction(["sh", "-c", "echo $TOKEN_2"], { projects }, "TOKEN"),
		).toBe(`its command has a shell fill in more than $TOKEN${UNREAD}`);
		expect(reachesProduction(argv, { projects })).toBe(
			`its command has a shell fill in more than $SECRET${UNREAD}`,
		);
	});

	// An item with nothing in it would make the two parts one word.
	it.each([
		// `\x7b` is a brace: sh expands the variable, not JavaScript.
		[["sh", "-c", "g$\x7bSECRET}cloud projects list"]],
		[["sh", "-c", "g$\x7bSECRET}''cloud projects list"]],
		[["sh", "-c", "rm -r /srv/prod$SECRET-project"]],
	])(
		"is refused where %j joins two parts of a word with the secret",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				`its command joins two parts of a word with $SECRET${UNREAD}`,
			);
		},
	);

	it.each([
		[["zsh", "-c", "curl https://example.com/list"], "zsh"],
		[["fish", "-c", "gh release list"], "fish"],
		[["env", "busybox", "sh", "-c", "gh release list"], "busybox"],
	])(
		"is refused where %j runs a shell whose words aren't read here",
		(argv, shell) => {
			expect(reachesProduction(argv, { projects })).toBe(
				`its command runs ${shell}, a shell whose words aren't read here${UNREAD}`,
			);
		},
	);

	it.each([
		[["sh", "-c", "gh release upload v1 x.tgz && gh release view v1"]],
		[["sh", "-c", 'printf %s "$SECRET" | gh auth login --with-token']],
		// `\x7b` is a brace, as above.
		[["bash", "-c", 'echo "token=$\x7bSECRET}" > .npmrc; npm publish']],
		[["sh", "-c", "grep -c x$ notes.txt"]],
	])(
		"is let through where %j has it fill in the secret and nothing else",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBeUndefined();
		},
	);

	it.each([
		[["gh", "api", "graphql", "-f", "query=query($n:String!){viewer{login}}"]],
		[["curl", "https://example.com/it's?a=$(id)"]],
		[["echo", "`date`", "$HOME"]],
	])(
		"is let through where %j names no shell, so each word is what it says",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBeUndefined();
		},
	);
});

describe("a cloud program's call", () => {
	// The rounds on #2736, #2738 and #2741 each found another way to set
	// a home, a path or a program for a call before it ran. Nothing may
	// run before it now, so none is sought.
	it.each([
		[["sh", "-c", "HOME=/tmp/x curl https://example.com/list"], "curl"],
		[
			["sh", "-c", 'export H""OME=/tmp/x; curl https://example.com/list'],
			"curl",
		],
		[["sh", "-c", "read HOME < /tmp/x; curl https://example.com/list"], "curl"],
		[["env", "-u", "HOME", "curl", "https://example.com/list"], "curl"],
		[["env", "-SHOME=/tmp/x", "curl", "https://example.com/list"], "curl"],
		[
			["sh", "-c", "SYSTEM_WGETRC=/tmp/rc wget https://example.com/list"],
			"wget",
		],
		[["env", "HTTPIE_CONFIG_DIR=/tmp/x", "http", "example.com/list"], "http"],
		[["sh", "-c", "XH_CONFIG_DIR=/tmp/x xh https://example.com/list"], "xh"],
		[["env", "PATH=/tmp/x:/usr/bin", "gcloud", "projects", "list"], "gcloud"],
		[["sh", "-c", "export PATH=/tmp/x:/usr/bin; kubectl get pods"], "kubectl"],
		[["env", "-P", "/tmp/x", "curl", "https://example.com/list"], "curl"],
		[
			["sh", "-c", "hash -p /tmp/x curl; curl https://example.com/list"],
			"curl",
		],
		[["sh", "-c", "curl() { /tmp/x; }; curl https://example.com/list"], "curl"],
		[["sh", "-c", "CLOUDSDK_PYTHON=/tmp/x gcloud projects list"], "gcloud"],
		[["sh", "-c", "LD_PRELOAD=/tmp/x.so gcloud projects list"], "gcloud"],
		[["sh", "-c", "BASH_ENV=/tmp/x bash -c 'gcloud projects list'"], "gcloud"],
		[["sh", "-c", "KUBECONFIG=/tmp/x kubectl get pods"], "kubectl"],
		[
			["sh", "-c", "echo 'request = DELETE' > ~/.curlrc; curl example.com"],
			"curl",
		],
	])(
		"is refused where %j sets something for %s before it runs",
		(argv, program) => {
			expect(reachesProduction(argv, { projects })).toBe(alone(program));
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
		[["sh", "-c", "gcloud auth list && kubectl get pods"], "gcloud"],
		[["sh", "-c", "curl https://example.com/list | sh"], "curl"],
		[["sh", "-c", "curl https://example.com/list > out.txt"], "curl"],
		[["sh", "-c", "curl https://example.com/*"], "curl"],
		[["sh", "-c", "curl https://example.com/{a,b}"], "curl"],
		[["sh", "-c", "curl https://example.com/list\nls"], "curl"],
		[["sh", "-c", "curl https://example.com/list < body.txt"], "curl"],
		[["sh", "-c", "(curl https://example.com/list)"], "curl"],
		[["sh", "-c", "curl https://example.com/list # and then"], "curl"],
		[["sh", "-c", "curl https://example.com/list &"], "curl"],
		[["sh", "-c", "curl https://example.com/list; ls"], "curl"],
		[["sh", "-c", "curl -o ~/out https://example.com/list"], "curl"],
		[["sh", "-c", "curl https://example.com/list?a=1"], "curl"],
		[["sh", "-c", "curl https://example.com/[ab]"], "curl"],
		[["sh", "-c", "curl https://example.com/a\\ b"], "curl"],
		[["sh", "-c", "! curl https://example.com/list"], "curl"],
		[["sh", "-c", "curl https://example.com/list", "extra"], "curl"],
		[["sh", "-ec", "curl https://example.com/list"], "curl"],
		[["sh", "-c", "curl 'https://example.com/list"], "curl"],
		[["/bin/sh", "-c", "curl https://example.com/list"], "curl"],
		[["/run/current-system/sw/bin/kubectl", "get", "pods"], "kubectl"],
		[["timeout", "5", "curl", "https://example.com/list"], "curl"],
		[["gcloud", "compute", "ssh", "vm", "--command=gcloud version"], "gcloud"],
		[["python3", "-c", "print('hello')", "curl"], "curl"],
		[["docker", "run", "image", "gcloud", "projects", "list"], "docker"],
	])(
		"is refused where %j runs it as more than the command's one plain call",
		(argv, program) => {
			expect(reachesProduction(argv, { projects })).toBe(alone(program));
		},
	);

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
				"kubectl get pods --token=$SECRET --namespace=kube-system",
			],
		],
		[["sh", "-c", "gcloud projects list --format='value(projectId)'"]],
		[["sh", "-c", '  curl "https://example.com/list?a=1&b=2"  ']],
	])("is let through where %j is the command's one plain call", (argv) => {
		expect(reachesProduction(argv, { projects })).toBeUndefined();
	});

	it.each([
		['curl "`id`"'],
		["curl $HOME"],
		['curl "a\\\nb"'],
		['curl "a\\'],
		["curl 'a"],
		["'' curl https://example.com/list"],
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
	])("is curl's one plain call where the line is %j", (script) => {
		expect(
			standsAlone(["sh", "-c", script], "curl", "SECRET"),
			"it wasn't taken for the one plain call",
		).toBe(true);
	});

	// The same round, B: the guard takes the word after an option it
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
		[
			["http", "--check-status", "DELETE", "https://example.com/prod-project"],
			"http",
		],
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
	])(
		"is refused where %j writes an option apart from a word after it",
		(argv, program) => {
			expect(reachesProduction(argv, { projects })).toBe(apart(program));
		},
	);

	it.each([
		[["kubectl", "get", "pods", "--namespace=kube-system", "-A"]],
		[["kubectl", "get", "--namespace=kube-system", "pods"]],
		[["gsutil", "cp", "-", "gs://bucket/x"]],
		[["http", "GET", "https://example.com/prod-project", "--check-status"]],
		[["helm", "list", "--all-namespaces", "--debug"]],
		[["kubectl", "exec", "pod", "--", "ls", "-l", "/tmp"]],
		[["curl", "-H", "Accept: text/plain", "-o", "out", "https://example.com"]],
		[["wget", "-O", "out", "https://example.com/list"]],
		[["gsutil", "ls", "gs://bucket"]],
	])(
		"is let through where %j writes each option with its value, or last",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBeUndefined();
		},
	);
});
