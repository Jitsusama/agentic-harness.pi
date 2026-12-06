/**
 * The command of a secret ask from another machine is refused, before
 * Joel sees it, where it would change a production project or names
 * one where nothing can read what is done; a read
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
		[["gcloud", "compute", "instances", "list", "--project=prod-project"]],
		[["gcloud", "compute", "instances", "delete", "x", "--project=other"]],
		[["curl", "https://example.com/v1/projects/prod-project/things"]],
		[["curl", "x?p=123456789012"]],
		[["docker", "push", "example/image"]],
		[["sh", "-c", "gcloud auth list"]],
		[["gcloud", "compute", "instances", "describe", "vm"]],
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

	it.each([
		[["bash", "-c", "cat <<EOF\n$(gcloud projects delete prod-project)\nEOF"]],
		[
			[
				"sh",
				"-c",
				"tee notes <<EOF\n`gcloud projects delete prod-project`\nEOF",
			],
		],
	])(
		"is refused where %j changes one as the shell writes a heredoc's body, whatever the heredoc is fed to",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				"its command would change a production project",
			);
		},
	);

	it.each([
		[
			[
				"bash",
				"-c",
				"cat <<'EOF'\n$(gcloud projects delete prod-project)\nEOF",
			],
		],
		[
			[
				"bash",
				"-c",
				"cat <<EOF\n\\$(gcloud projects delete prod-project)\nEOF",
			],
		],
	])(
		"is refused as unread, and as no change, where %j only writes one out under a quoted name or a kept dollar",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				"its command holds more than $SECRET for a shell to fill in, so what it would do can't be read",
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
		[["sh", "-c", "rm -r /srv/prod-project"]],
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
	// The door refuses the first nine before this is asked, eight for
	// their program, which is on no list, and `./curl` for its path
	// (room-ask-command.test.ts); the last two are a listed program's,
	// which the door hands it.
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
		[["nice", "curl", "https://example.com/prod-project"]],
		[["sh", "-c", "nice curl https://example.com/prod-project"]],
		[["gh", "issue", "comment", "1", "--body=prod-project", "curl"]],
		[["sh", "-c", "gh issue comment 1 --body=prod-project curl"]],
	])(
		"is refused where %j names a production project in words that are no call of a cloud program's",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				"its command names a production project outside any call that can be read",
			);
		},
	);

	it.each([
		[["curl", "https://example.com/prod-project"]],
		[["gcloud", "projects", "describe", "prod-project"]],
		[["sh", "-c", "gcloud projects describe 123456789012"]],
		[["kubectl", "get", "pods", "--context=gke_prod-project_us_c"]],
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

	// The same round, A: an image tool's call but a push is a read to the
	// guard, and after `run` or `exec` its words are another program's.
	it.each([
		[["docker", "run", "image", "deploy", "prod-project"]],
		[["podman", "exec", "box", "rm", "/srv/prod-project"]],
		[["nerdctl", "run", "example.com/prod-project/tool"]],
		[["buildah", "run", "box", "--", "deploy", "123456789012"]],
		[["docker", "--context=x", "run", "image", "deploy", "prod-project"]],
		[["docker", "image", "build", "--build-arg=P=prod-project", "."]],
	])(
		"is refused where %j names a production project among words an image tool hands on",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				"its command names a production project outside any call that can be read",
			);
		},
	);

	// The round on #2738, D: an option that holds no value of its own
	// leaves the verb untold. One before a plain word is refused for
	// that alone (room-ask-plain.test.ts).
	it.each([[["docker", "-q", "pull", "example.com/prod-project/x"]]])(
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
				"--post-renderer=/bin/sh",
				"--post-renderer-args=-c",
				"--post-renderer-args=python3 -c \"delete('prod-project')\"",
			],
		],
		[
			[
				"helm",
				"template",
				"x",
				"--post-renderer=/tmp/render",
				"--set=project=prod-project",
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
		[["helm", "template", "x", "--set=project=prod-project"]],
		[["helm", "template", "x", "--post-renderer=cat"]],
		[["docker", "run", "image", "echo", "hello"]],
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

	it("is refused where it names production projects more often than each is tried for", () => {
		expect(
			reachesProduction(
				["curl", ...Array.from({ length: 32 }, () => "x/prod-project")],
				{ projects },
			),
		).toBeUndefined();
		expect(
			reachesProduction(
				["curl", ...Array.from({ length: 33 }, () => "x/prod-project")],
				{ projects },
			),
		).toBe(
			"its command names a production project outside any call that can be read",
		);
	});

	it("is refused where it names them so often past an escape", () => {
		const past = (count: number) => [
			"curl",
			...Array.from({ length: count }, () => "x%2Fprod-project"),
		];
		expect(reachesProduction(past(32), { projects })).toBeUndefined();
		expect(reachesProduction(past(33), { projects })).toBe(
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
		// one, so no gcloud runs, and the project it names is read by none.
		expect(
			reachesProduction(["echo", "x; gcloud projects delete prod-project"], {
				projects,
			}),
		).toBe(
			"its command names a production project outside any call that can be read",
		);
		expect(
			reachesProduction(["curl", "https://example.com/it's?a=1;b=2"], {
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
	});

	it("judges nothing as production where the settings list no project", () => {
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
