/**
 * The order a room's ask is refused in before Joel sees it: the list
 * first, and what a command would do to production only of a call
 * the list lets by. Until 5 December three rules by name refused
 * these for a tool or a shell named among their words; each is now
 * refused for its program, which is on no list, and what is let by
 * is what it was.
 */

import { describe, expect, it } from "vitest";
import { refusedUnseen } from "../../../../lib/internal/secrets/room-ask-command.ts";

const projects = [{ id: "prod-project", number: "123456789012" }];

const NOT_FROM_AWAY =
	", and nothing that may reach production is asked for from another machine";
const CHANGES = `its command would change a production project${NOT_FROM_AWAY}`;
const NOT_PLAIN = `its command runs a shell as anything but sh -c of one plain command, so what it would do can't be read${NOT_FROM_AWAY}`;
const RUNS = "would run a program at home that the command doesn't show";
const UNREAD = `, so what it would do can't be read${NOT_FROM_AWAY}`;

/** What the door says of `argv` before Joel sees it. */
const unseen = (argv: readonly string[]) =>
	refusedUnseen(argv, { projects }, "SECRET");

/** How the refusal of a program on no list begins. */
const unlisted = (program: string): string =>
	`its command runs ${program}, which isn't among the programs a room may ask to run with a secret (curl, `;

describe("the order a room's ask is refused in", () => {
	// The round on the guard's fourth mend: a bracket a server reads
	// from its number is no range to curl, and the guard, handed the
	// words as a server reads them, held the read to be a change to
	// every production project.
	it("lets by a read with brackets written by their numbers", () => {
		const read =
			"https://logging.googleapis.com/v2/projects/dev-x/logs?filter=full_match(%22%5Ba-z%5D+-%5B0-9%5D+%22)";

		expect(unseen(["curl", read])).toBeUndefined();
		expect(
			unseen(["curl", "-X", "DELETE", `${read}%5Bprod-project`])?.why,
		).toBe(CHANGES);
	});

	it("lets by a read with braces written by their numbers", () => {
		const items = Array.from({ length: 70 }, (_, at) => `a${at}`).join(",");
		const read = `https://logging.googleapis.com/v2/projects/dev-x/logs?filter=%7B${items}%7D`;

		expect(unseen(["curl", read])).toBeUndefined();
	});

	// Each was refused until 5 December for a word that may run the
	// others as a script, a cloud tool the guard read no call of, or a
	// cloud program run as more than the command's one call.
	it.each([
		[["zsh", "-c", "gh release list"], "zsh"],
		[["fish", "-c", "gh release list"], "fish"],
		[["env", "busybox", "sh", "-c", "gh release list"], "env"],
		[["env", "--split-string=sh -c 'gh release list'"], "env"],
		[["env", "GIT_SSH_COMMAND=x", "git", "ls-remote", "origin"], "env"],
		[["env", "PATH=/tmp/x:/usr/bin", "gcloud", "projects", "list"], "env"],
		[["env", "X=1", "GSUTIL", "ls"], "env"],
		[["timeout", "9", "sh", "-c", "gh release list"], "timeout"],
		[["timeout", "5", "curl", "https://example.com/list"], "timeout"],
		[["watch", "/run/current-system/sw/bin/g? release list"], "watch"],
		[["ssh", "host", "gh release list"], "ssh"],
		[["script", "-c", "gh release list"], "script"],
		[["nix-shell", "--run", "gh release list"], "nix-shell"],
		[["flock", "/tmp/lock", "-c", "gh release list"], "flock"],
		[["python3", "-c", "print('hello')", "curl"], "python3"],
		[["python3", "-c", "run('gcl\\\noud')"], "python3"],
		[["git", "-c", "alias.x=!ku{be,}ctl delete ns x", "x"], "git"],
		[["tmux", "new", "/run/current-system/sw/bin/kubect? delete ns x"], "tmux"],
		[["make", "--eval=x:;hel{m,} uninstall y"], "make"],
		[["echo", "'; gcloud projects delete x; echo '"], "echo"],
		// Whatever its words would have a shell fill in: it is no
		// shell read here, and its program is what refuses it.
		[["zsh", "-c", "gh api $OTHER"], "zsh"],
		[["python3", "-c", "print('x$TOKEN')"], "python3"],
		// A tool by another name is another program.
		[["kubectl-1.29", "delete", "ns", "x"], "kubectl-1.29"],
		[["terraform1.5", "apply"], "terraform1.5"],
		[["helm3", "uninstall", "x"], "helm3"],
		[["gcloud_real", "version"], "gcloud_real"],
		[["docker-compose", "up"], "docker-compose"],
		// An image tool the guard doesn't know.
		[["buildx", "build", "--push", "-t", "b", "."], "buildx"],
		[["docker-buildx", "build", "--push", "."], "docker-buildx"],
		[["oras", "push", "example/artifact"], "oras"],
		[["regctl", "image", "copy", "a", "b"], "regctl"],
		// The one plain command a shell is handed, by its own program.
		[["sh", "-c", "timeout 9 bash release.sh"], "timeout"],
		[["sh", "-c", "watch gh release list"], "watch"],
		[["sh", "-c", "xargs kubectl get pods"], "xargs"],
		[["sh", "-c", "2kubectl delete ns x"], "2kubectl"],
	])("refuses %j for its program, which is on no list", (argv, program) => {
		const refused = unseen(argv);

		expect(refused?.why).toContain(unlisted(program));
		expect(refused?.unlisted).toBe(program);
	});

	it.each([
		[["/bin/sh", "-c", "gh release list"], "/bin/sh"],
		[["../../bin/sh", "-c", "gh release list"], "../../bin/sh"],
		[["/usr/bin/env", "gh", "release", "list"], "/usr/bin/env"],
		[
			["/run/current-system/sw/bin/kubectl", "get", "pods"],
			"/run/current-system/sw/bin/kubectl",
		],
		[["/opt/google/bin/gcloud.real", "version"], "/opt/google/bin/gcloud.real"],
		[["./curl", "https://example.com/list"], "./curl"],
	])("refuses %j for a program named by a path", (argv, path) => {
		const refused = unseen(argv);

		expect(refused?.why).toContain(
			`its command names its program by a path (${path}), and a room may ask for one only by its name`,
		);
		expect(refused?.unlisted).toBeUndefined();
	});

	// Only a change the guard itself finds is said ahead: a program on
	// no list that names a production project some other way is told
	// of its program, where main told it of the project.
	it.each([
		[["python3", "-c", "delete('prod-project')"], "python3"],
		[["echo", "123456789012"], "echo"],
		[["npm", "publish", "--tag", "Prod-Project"], "npm"],
		[["tmux", "new", "rm -r /srv/prod-{project,x}"], "tmux"],
	])(
		"says the list's words of %j, which names production and is no change the guard reads",
		(argv, program) => {
			const refused = unseen(argv);

			expect(refused?.why).toContain(unlisted(program));
			expect(refused?.unlisted).toBe(program);
		},
	);

	// HBZALA's ruling of 4 December: a room that tried a production
	// write is told so, and the program is counted all the same.
	it.each([
		[["env", "X=1", "gcloud", "projects", "delete", "prod-project"], "env"],
		[
			[
				"timeout",
				"5",
				"kubectl",
				"delete",
				"pod",
				"x",
				"--context=gke_prod-project_us_c",
			],
			"timeout",
		],
		[["terraform", "destroy", "-var=project=prod-project"], "terraform"],
	])(
		"says a change to production ahead of the list where %j makes one",
		(argv, program) => {
			expect(unseen(argv)).toEqual({ why: CHANGES, unlisted: program });
		},
	);

	// A listed program's call the list holds, and a shell whose line
	// can't be read, are told of the change and counted for no
	// program: the one is listed, and the other names none.
	it.each([
		[
			[
				"docker",
				"run",
				"image",
				"gcloud",
				"projects",
				"delete",
				"prod-project",
			],
		],
		[["bash", "-c", "cd /tmp && terraform apply -var project=prod-project"]],
		[["sh", "-c", "gh release list; gcloud projects delete prod-project"]],
	])("says a change to production of %j and counts no program", (argv) => {
		expect(unseen(argv)).toEqual({ why: CHANGES });
	});

	// A shell is on no list and is let by for the program its one
	// plain command runs, so one handed anything else is told that.
	// It is counted for no program: its line names none that can be
	// read, and a shell is added to no list (the round on #2815).
	it.each([
		[["sh", "-c", "gh release list; gh release list"]],
		[["sh", "-c", "x=1;TERRAFORM plan"]],
		[["sh", "-c", "gcloud auth list; echo 'kubectl delete ns x' > run.sh"]],
		[["sh", "-c", "export PATH=/tmp/x:/usr/bin; kubectl get pods"]],
		[["bash", "-c", "gh release list | cat"]],
		[["sh", "release.sh"]],
	])(
		"says a shell's line is no one plain command ahead of the list: %j",
		(argv) => {
			expect(unseen(argv)).toEqual({ why: NOT_PLAIN });
		},
	);

	it("counts no word a shell keeps for itself as a program", () => {
		expect(unseen(["sh", "-c", "exec gh release list"])).toEqual({
			why: `its command has a shell run exec, a word it keeps for itself, so what it would do can't be read${NOT_FROM_AWAY}`,
		});
	});

	it("says what a shell's line holds for it to fill in ahead of the list", () => {
		expect(unseen(["sh", "-c", "npm publish --token $OTHER"])).toEqual({
			why: `its command holds more than $SECRET for a shell to fill in${UNREAD}`,
		});
	});

	// Each of a shell's refusals for how the secret is read, by the
	// door, which is the one way a room meets them. None is read as
	// one plain command, so none is counted for a program: the
	// secret outside quotes is no plain word, and one run as the
	// program is the item's to choose.
	it.each([
		[
			["sh", "-c", "npm publish --token $SECRET"],
			"its command reads $SECRET outside double quotes",
		],
		[
			["sh", "-c", '"$SECRET" publish'],
			"its command has a shell run what $SECRET holds as its program",
		],
		[
			["sh", "-c", "X=1 npm publish"],
			"its command runs a shell as anything but sh -c of one plain command",
		],
	])("says why the line of %j is unread, and counts none", (argv, why) => {
		expect(unseen(argv)).toEqual({ why: `${why}${UNREAD}` });
	});

	// A line that is one plain command names its program, whatever a
	// word of it holds: the same words with no shell count it too.
	it.each([
		[
			["sh", "-c", "npm publish '$OTHER'"],
			"its command holds more than $SECRET for a shell to fill in",
		],
		[
			["sh", "-c", "npm publish '`id`'"],
			"its command holds more than $SECRET for a shell to fill in",
		],
		[
			["sh", "-c", 'npm publish --token x"$SECRET"'],
			"its command joins two parts of a word with $SECRET",
		],
	])("counts the program the one plain command of %j names", (argv, why) => {
		expect(unseen(argv)).toEqual({
			why: `${why}${UNREAD}`,
			unlisted: "npm",
		});
	});

	// sh, bash and dash are what a room wraps a call in, so none of
	// them is counted: the answer to one in another is the call
	// written bare. Any other shell is counted as the program it is
	// (zsh and fish, above).
	it.each([
		[["sh", "-c", "sh -c 'gh release list'"], "sh"],
		[["sh", "-c", "sh -c 'a; b'"], "sh"],
		[["sh", "-c", "bash release.sh"], "bash"],
		[["bash", "-c", "dash -c 'npm publish'"], "dash"],
	])("refuses %j for its shell and counts none", (argv, shell) => {
		const refused = unseen(argv);

		expect(refused?.why).toContain(unlisted(shell));
		expect(refused?.unlisted).toBeUndefined();
	});

	// A listed program's call that a row or an option holds is said by
	// the list alone, and is counted for no program.
	it.each([
		[
			["gcloud", "compute", "ssh", "vm"],
			`its command has gcloud run ssh, which ${RUNS}`,
		],
		[
			["sh", "-c", "gcloud compute ssh vm"],
			`its command has gcloud run ssh, which ${RUNS}`,
		],
		[
			["gcloud", "compute", "scp", "--command=gcloud version"],
			`its command has gcloud run scp, which ${RUNS}`,
		],
		[
			["docker", "run", "image", "gcloud", "projects", "list"],
			"its command has docker run run, which isn't among what a room may ask of docker",
		],
	])(
		"says the list's own words of %j, a listed program's call it holds",
		(argv, why) => {
			const refused = unseen(argv);

			expect(refused?.why).toContain(why);
			expect(refused?.unlisted).toBeUndefined();
		},
	);

	// What the production reading still says of a call the list lets
	// by: every word of it is read for a production project.
	it.each([
		[["gcloud", "projects", "delete", "prod-project"], CHANGES],
		[
			[
				"gh",
				"issue",
				"comment",
				"1",
				"--body=gcloud projects describe prod-project",
			],
			`its command names a production project outside any call that can be read${NOT_FROM_AWAY}`,
		],
		[
			["kubectl", "get", "pods", "--namespace", "x"],
			`its command writes an option apart from its value in kubectl's call, so what it would do can't be read${NOT_FROM_AWAY}`,
		],
		[
			["gh", "api", "repos/o/r", "--jq", "$OTHER"],
			`its command holds more than $SECRET for a shell to fill in, so what it would do can't be read${NOT_FROM_AWAY}`,
		],
	])("reads %j for production, which the list lets by", (argv, why) => {
		expect(unseen(argv)).toEqual({ why });
	});

	// Words that only name a tool, a shell or a program that runs its
	// words, in a call that runs none of them.
	it.each([
		[["gcloud", "auth", "list", "--format=gcloud"]],
		[["kubectl", "exec", "pod", "--", "sh"]],
		[["gh", "release", "create", "v1", "--title", "fish"]],
		[["gh", "run", "watch", "1"]],
		[["gh", "api", "repos/docker/cli"]],
		[["sh", "-c", "gh release list"]],
		[["curl", "https://example.com/v1/projects/prod-project/things"]],
	])("lets %j by", (argv) => {
		expect(unseen(argv)).toBeUndefined();
	});
});
