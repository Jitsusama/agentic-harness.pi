/**
 * The command of a secret ask from another machine is refused, before
 * Joel sees it, where it would change a production project or names
 * one, or a cloud tool, where nothing can read what is done; a read
 * and work on any other project are let through. And the list of
 * production projects is read whole from the person's settings or not
 * at all.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	productionProjects,
	reachesProduction,
} from "../../../../lib/internal/secrets/room-ask-production.ts";

let runtime: string;

beforeEach(() => {
	runtime = mkdtempSync(join(tmpdir(), "room-ask-production-"));
});

afterEach(() => rmSync(runtime, { recursive: true, force: true }));

describe("a command that may reach a cloud's production", () => {
	const projects = [{ id: "prod-project", number: "123456789012" }];

	it.each([
		[["gcloud", "compute", "instances", "list"]],
		[["gcloud", "compute", "instances", "list", "--project", "prod-project"]],
		[["gcloud", "compute", "instances", "delete", "x", "--project=other"]],
		[["/run/current-system/sw/bin/kubectl", "get", "pods"]],
		[["curl", "https://example.com/v1/projects/prod-project/things"]],
		[["curl", "x?p=123456789012"]],
		[["docker", "push", "example/image"]],
		[["sh", "-c", "gcloud auth list && kubectl get pods"]],
		[["gcloud", "compute", "ssh", "vm", "--command", "gcloud version"]],
	])(
		"is let through where %j only reads, or reaches no production project",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBeUndefined();
		},
	);

	it.each([
		[
			[
				"gcloud",
				"compute",
				"instances",
				"delete",
				"x",
				"--project",
				"prod-project",
			],
		],
		[["gcloud", "compute", "instances", "stop", "x", "--project=123456789012"]],
		[["env", "X=1", "gcloud", "projects", "delete", "prod-project"]],
		[["bash", "-c", "cd /tmp && terraform apply -var project=prod-project"]],
		[
			[
				"curl",
				"-X",
				"DELETE",
				"https://example.com/v1/projects/prod-project/things",
			],
		],
		[["docker", "push", "gcr.io/prod-project/image"]],
		[
			[
				"timeout",
				"5",
				"kubectl",
				"delete",
				"pod",
				"x",
				"--context",
				"gke_prod-project_us_c",
			],
		],
	])(
		"is refused where %j changes a production project, grave or not",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				"its command would change a production project",
			);
		},
	);

	it.each([
		[["sh", "-c", 'gc""loud projects delete prod-project']],
		[["sh", "-c", "g\\cloud projects delete prod-project"]],
		[["sh", "-c", "g'cl'oud projects delete prod-project"]],
	])(
		"is refused where %j changes one behind a shell's quotes or backslash, which the guard reads through",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				"its command would change a production project",
			);
		},
	);

	it("is refused for a bare change where this machine's gcloud or kubectl points at production", () => {
		const bare = ["gcloud", "compute", "instances", "delete", "x"];

		expect(reachesProduction(bare, { projects })).toBeUndefined();
		expect(
			reachesProduction(bare, {
				projects,
				ambient: { gcloudProject: "prod-project" },
			}),
		).toBe("its command would change a production project");
		expect(
			reachesProduction(["kubectl", "delete", "pod", "x"], {
				projects,
				ambient: { kubeContext: "gke_prod-project_us_c" },
			}),
		).toBe("its command would change a production project");
	});

	it.each([
		[["env", "X=1", "GSUTIL", "ls"], "gsutil"],
		[["sh", "-c", "x=1;TERRAFORM plan"], "terraform"],
		[["/opt/google/bin/gcloud.real", "version"], "gcloud"],
		[["env", "--chdir=/tmp", "--helm"], "helm"],
		[
			["python3", "-c", "os.system('gcloud projects delete prod-project')"],
			"gcloud",
		],
		[
			["sh", "-c", "gcloud auth list; echo 'kubectl delete ns x' > run.sh"],
			"kubectl",
		],
		[["gcloud", "auth", "list", "--format=gcloud"], "gcloud"],
		[["kubectl-1.29", "delete", "ns", "x"], "kubectl"],
		[["terraform1.5", "apply"], "terraform"],
		[["helm3", "uninstall", "x"], "helm"],
		[["/opt/bin/gcloud-real", "version"], "gcloud"],
		[["gcloud_real", "version"], "gcloud"],
		[["docker-compose", "up"], "docker"],
		[["sh", "-c", "2kubectl delete ns x"], "kubectl"],
	])(
		"is refused where %j names a tool the guard finds no call of",
		(argv, tool) => {
			expect(reachesProduction(argv, { projects })).toBe(
				`its command names ${tool} where what it would do can't be read`,
			);
		},
	);

	it.each([
		[
			[
				"sh",
				"-c",
				'bash -c "gcloud auth list" | sh; python3 -c "run(\'gcloud projects delete prod-project\')"',
			],
		],
		[["sh", "-c", "echo 'gc'\"loud\" > run.sh; gcloud auth list"]],
		[["sh", "-c", 'python3 -c \'run("gc""loud")\'; gcloud auth list']],
		[["sh", "-c", "gcloud auth list; \u{1F600}gcloud.real x"]],
	])(
		"is refused where %j names a tool unread beside a call the guard reads, even one it reads twice",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				"its command names gcloud where what it would do can't be read",
			);
		},
	);

	it.each([
		[["ls", "dockerfiles"]],
		[["cat", "rehelm.txt", "skopeos", "abq", "bqs"]],
		[["gcloud", "auth", "list", "--format=xgcloudx"]],
	])(
		"takes no tool for named in %j, where letters run on from its name",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBeUndefined();
		},
	);

	it("names the longer of two tools where one's name holds the other's", () => {
		expect(
			reachesProduction(["docker-buildx", "docker-buildx-1"], { projects: [] }),
		).toBe(
			"its command names docker-buildx where what it would do can't be read",
		);
	});

	it("is refused where it names cloud tools more often than each is tried for", () => {
		const calls = (times: number) =>
			Array.from({ length: times }, () => "gcloud auth list").join("; ");

		expect(
			reachesProduction(["sh", "-c", calls(32)], { projects }),
		).toBeUndefined();
		expect(reachesProduction(["sh", "-c", calls(33)], { projects })).toBe(
			"its command names gcloud where what it would do can't be read",
		);
	});

	it.each([
		[["buildx", "build", "--push", "-t", "b", "."], "buildx"],
		[["docker-buildx", "build", "--push", "."], "docker-buildx"],
		[["oras", "push", "example/artifact"], "oras"],
		[["regctl", "image", "copy", "a", "b"], "regctl"],
	])(
		"is refused for the image tool %j names, which the guard doesn't know",
		(argv, tool) => {
			expect(reachesProduction(argv, { projects: [] })).toBe(
				`its command names ${tool} where what it would do can't be read`,
			);
		},
	);

	it("is refused for a production project named only past quotes, a backslash or capitals", () => {
		expect(
			reachesProduction(["sh", "-c", "curl x/pro''d-pro\\ject"], { projects }),
		).toBe("its command names a production project past quotes or capitals");
		expect(
			reachesProduction(["curl", "https://example.com/PROD-Project"], {
				projects,
			}),
		).toBe("its command names a production project past quotes or capitals");
		expect(
			reachesProduction(["curl", "https://example.com/shop"], {
				projects: [{ id: "Shop" }],
			}),
		).toBe("its command names a production project past quotes or capitals");
	});

	it.each([
		[["python3", "-c", "delete('prod-project')"]],
		[["node", "-e", "fetch('https://example.com/prod-project', del)"]],
		[["echo", "123456789012"]],
		[["sh", "-c", "gcl$(printf o)ud projects delete prod-project"]],
		[["sh", "-c", "curl https://example.com/prod-project; rm prod-project"]],
		[
			[
				"sh",
				"-c",
				"gcloud projects list --project prod-project; python3 x.py prod-project",
			],
		],
	])(
		"is refused where %j names a production project outside every call the guard reads",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				"its command names a production project outside any call that can be read",
			);
		},
	);

	// The round on #2730, A: the guard keeps a command's words whole for
	// its first call, so a bare cloud word after another program made
	// that program's own text read as the call's.
	it.each([
		[["python3", "-c", "delete('prod-project')", "curl"]],
		[["python3", "-c", "delete('prod-project')", "kubectl", "get", "pods"]],
		[
			[
				"node",
				"-e",
				"fetch('https://x/prod-project',{method:'DELETE'})",
				"curl",
			],
		],
		[
			[
				"python3",
				"-c",
				"import sys; delete(sys.argv[2])",
				"curl",
				"prod-project",
			],
		],
		[["make", "PROJECT=prod-project", "destroy", "curl"]],
		[["sh", "-c", "python3 -c \"delete('prod-project')\" curl"]],
		[["./curl", "https://example.com/prod-project"]],
		[["env", "curl", "https://example.com/prod-project"]],
	])(
		"is refused where %j names a production project to anything but a cloud program its command starts with",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				"its command names a production project outside any call that can be read",
			);
		},
	);

	it.each([
		[["curl", "https://example.com/prod-project"]],
		[["gcloud", "projects", "describe", "prod-project"]],
		[["sh", "-c", "TOKEN=$SECRET gcloud projects describe 123456789012"]],
		[["kubectl", "get", "pods", "--context", "gke_prod-project_us_c"]],
		[["python3", "-c", "print('hello')", "curl"]],
	])(
		"lets %j through, which names production only to a cloud program its command starts with, or not at all",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBeUndefined();
		},
	);

	// The same round, E: a project named plainly in a call the guard
	// reads no longer hides one spelled past quotes or capitals elsewhere.
	it.each([
		[
			[
				"sh",
				"-c",
				"gcloud projects describe prod-project; gcloud projects delete PROD-PROJECT",
			],
		],
		[
			[
				"sh",
				"-c",
				"curl https://example.com/prod-project; python3 -c \"delete('pr''od-project')\"",
			],
		],
		[
			[
				"curl",
				"https://example.com/prod-project",
				"https://example.com/Prod-Project",
			],
		],
	])(
		"is refused where %j spells a production project past quotes or capitals beside one named plainly",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				"its command names a production project past quotes or capitals",
			);
		},
	);

	// The same round, F: a config file can set curl's method and address.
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
		// biome-ignore lint/suspicious/noTemplateCurlyInString: sh expands it, not JavaScript.
		[["sh", "-c", ": ${HOME:=/tmp/x}; curl https://example.com/list"], "curl"],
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
		// biome-ignore lint/suspicious/noTemplateCurlyInString: sh expands it, not JavaScript.
		[["sh", "-c", 'curl -o "${HOME}/out" https://example.com/list']],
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

	// The same round, A: an image tool's call but a push is a read to the
	// guard, and after `run` or `exec` its words are another program's.
	it.each([
		[["docker", "run", "image", "python3", "-c", "delete('prod-project')"]],
		[["podman", "exec", "box", "sh", "-c", "rm -r /srv/prod-project"]],
		[["nerdctl", "run", "--rm", "example.com/prod-project/tool"]],
		[["buildah", "run", "box", "--", "deploy", "123456789012"]],
		[["docker", "--context=x", "run", "image", "deploy", "prod-project"]],
		[["docker", "image", "build", "--build-arg", "P=prod-project", "."]],
	])(
		"is refused where %j names a production project among words an image tool hands on",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				"its command names a production project outside any call that can be read",
			);
		},
	);

	// The round on #2738, D: this refusal stood among those above, as
	// though the words were handed on. They aren't: which of a tool's
	// options take a word is the tool's to say, so the verb can't be told.
	it.each([
		[["docker", "--context", "x", "pull", "example.com/prod-project/image"]],
		[["docker", "-D", "run", "pull", "example.com/prod-project/tool"]],
		[["docker", "-D", "pull", "example.com/prod-project/image"]],
	])(
		"is refused where %j names a production project after an image tool's option that doesn't hold its own value",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				"its command names a production project outside any call that can be read",
			);
		},
	);

	// The same round, B: helm runs a post-renderer with words of the
	// command's choosing, and its template is a read to the guard.
	it.each([
		[
			[
				"helm",
				"template",
				"x",
				"--post-renderer",
				"sh",
				"--post-renderer-args",
				"-c",
				"--post-renderer-args",
				"python3 -c \"delete('prod-project')\"",
			],
		],
		[
			[
				"helm",
				"template",
				"x",
				"--post-renderer=/tmp/render",
				"--set",
				"project=prod-project",
			],
		],
	])(
		"is refused where %j names a production project among words helm hands a post-renderer",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				"its command names a production project outside any call that can be read",
			);
		},
	);

	it.each([
		[["docker", "pull", "example.com/prod-project/image"]],
		[["podman", "inspect", "example.com/prod-project/image"]],
		[["docker", "image", "inspect", "example.com/prod-project/image"]],
		[["podman", "image", "pull", "example.com/prod-project/image"]],
		[["docker", "--context=x", "pull", "example.com/prod-project/image"]],
		[["helm", "template", "x", "--set", "project=prod-project"]],
		[["helm", "template", "x", "--post-renderer", "cat"]],
		[["docker", "run", "image", "python3", "-c", "print('hello')"]],
	])(
		"lets %j through, a tool reading with its own words or naming no production",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBeUndefined();
		},
	);

	// The same round, C: a shell joins a line that ends in a backslash to
	// the next, so a name broken there is still the name.
	it.each([
		[["sh", "-c", "curl https://example.com/prod-\\\nproject"]],
		[["sh", "-c", "python3 -c \"delete('prod-pro\\\nject')\""]],
	])("is refused where %j breaks a production project across lines", (argv) => {
		expect(reachesProduction(argv, { projects })).toBe(
			"its command names a production project past quotes or capitals",
		);
	});

	it("is refused for a cloud tool whose name is broken across lines", () => {
		expect(
			reachesProduction(["sh", "-c", "python3 -c \"run('gcl\\\noud')\""], {
				projects: [],
			}),
		).toBe("its command names gcloud where what it would do can't be read");
	});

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

	it("is refused where it names production projects more often than each is tried for", () => {
		const reads = (times: number) =>
			Array.from(
				{ length: times },
				() => "gcloud projects describe prod-project",
			).join("; ");

		expect(
			reachesProduction(["sh", "-c", reads(16)], { projects }),
		).toBeUndefined();
		expect(reachesProduction(["sh", "-c", reads(33)], { projects })).toBe(
			"its command names gcloud where what it would do can't be read",
		);
		expect(
			reachesProduction(
				["curl", ...Array.from({ length: 33 }, () => "x/prod-project")],
				{ projects },
			),
		).toBe(
			"its command names a production project outside any call that can be read",
		);
	});

	it("takes a method a shell would build for a change, and lets a read holding the secret's variable through", () => {
		expect(
			reachesProduction(
				["sh", "-c", "curl -X $M https://example.com/prod-project"],
				{ projects },
			),
		).toBe("its command would change a production project");
		expect(
			reachesProduction(
				[
					"sh",
					"-c",
					'curl -H "Authorization: Bearer $SECRET" https://example.com/prod-project',
				],
				{ projects },
			),
		).toBeUndefined();
	});

	it("takes no project for named where a longer name holds its letters", () => {
		expect(
			reachesProduction(
				["curl", "-X", "DELETE", "https://example.com/prod-project-staging"],
				{ projects },
			),
		).toBeUndefined();
		expect(
			reachesProduction(
				["curl", "-X", "DELETE", "https://example.com/PROD-Project-Staging"],
				{ projects },
			),
		).toBeUndefined();
		expect(
			reachesProduction(["echo", "prod-project-staging", "xprod-project"], {
				projects,
			}),
		).toBeUndefined();
	});

	it("judges a word a shell would split or expand as the one word it is", () => {
		// The daemon runs the words as they are: no shell splits the last
		// one, so no gcloud runs, and the words still name one unread.
		expect(
			reachesProduction(["echo", "x; gcloud projects delete prod-project"], {
				projects,
			}),
		).toBe("its command names gcloud where what it would do can't be read");
		expect(
			reachesProduction(["curl", "https://example.com/it's?a=$(id)"], {
				projects,
			}),
		).toBeUndefined();
	});

	it("reads a word holding a quote as the one word it is, whatever follows the quote", () => {
		// Were the quote not escaped, a shell would end the word at it and
		// run what follows: a second call, which the guard would then read.
		expect(
			reachesProduction(
				[
					"curl",
					"https://example.com/'; curl -X DELETE https://example.com/prod-project; echo '",
				],
				{ projects },
			),
		).toBeUndefined();
		expect(
			reachesProduction(
				["echo", "'; gcloud projects delete prod-project; echo '"],
				{ projects: [] },
			),
		).toBe("its command names gcloud where what it would do can't be read");
	});

	it("judges nothing as production where the settings list no project, a tool unread aside", () => {
		expect(
			reachesProduction(["gcloud", "projects", "delete", "anything"], {
				projects: [],
			}),
		).toBeUndefined();
	});
});

describe("the production projects the person's settings list", () => {
	/** A settings file holding `text`. */
	function settings(text: string): string {
		const path = join(runtime, "config.json");
		writeFileSync(path, text);
		return path;
	}

	it("are each project's id, and its number where it has one", () => {
		const path = settings(
			JSON.stringify({
				sections: {
					"production-cloud": {
						projects: [
							{ id: "prod-project", number: "123456789012" },
							{ id: "other" },
							{ id: "counted", number: 210987654321 },
						],
					},
				},
			}),
		);

		expect(productionProjects(path)).toEqual([
			{ id: "prod-project", number: "123456789012" },
			{ id: "other" },
			{ id: "counted", number: "210987654321" },
		]);
	});

	it("are none only where the section's list is there and empty", () => {
		const path = settings(
			JSON.stringify({ sections: { "production-cloud": { projects: [] } } }),
		);

		expect(productionProjects(path)).toEqual([]);
	});

	it("can't be read where there is no file, so nothing is judged by no list", () => {
		expect(productionProjects(join(runtime, "absent.json"))).toBeUndefined();
	});

	it.each([
		["half-saved", '{"sections": {'],
		["a list", "[]"],
		["without sections", "{}"],
		["without the section", JSON.stringify({ sections: {} })],
		["holding sections that are no record", JSON.stringify({ sections: 7 })],
		[
			"a project whose number is neither digits nor a number",
			JSON.stringify({
				sections: {
					"production-cloud": { projects: [{ id: "a", number: [1] }] },
				},
			}),
		],
		[
			"a section that lists no projects",
			JSON.stringify({ sections: { "production-cloud": { projects: "all" } } }),
		],
		[
			"a project with no id",
			JSON.stringify({
				sections: { "production-cloud": { projects: [{ number: "1" }] } },
			}),
		],
	])(
		"can't be read where the file is %s, so nothing is judged by a part of it",
		(_what, text) => {
			expect(productionProjects(settings(text))).toBeUndefined();
		},
	);
});
