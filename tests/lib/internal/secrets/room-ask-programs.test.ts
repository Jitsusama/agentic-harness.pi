/**
 * A session on another machine asks only for a program on the list,
 * named bare, and only for what the list lets by of it: nothing that
 * hands a credential of Joel's back, changes how a program is set up
 * at home or runs a program the command doesn't show, no option but
 * those listed for it, no address but an https one of a host
 * that is none of home's, and no word naming a path outside the ask's
 * own folder.
 */

import { describe, expect, it } from "vitest";
import { notAsked } from "../../../../lib/internal/secrets/room-ask-programs.ts";

const HANDS_BACK = "would hand a credential of Joel's back to the room";
const SETS_UP = "would change how the program is set up at home";
const RUNS = "would run a program at home that the command doesn't show";
const OPENS =
	"would open a port on this machine that anything here could reach as Joel";
const APART =
	"a word after an option is read both as its value and as the program's next word, so a value is written against its option (--namespace=x)";
const LISTED =
	"curl, wget, xh, http, https, gh, gcloud, gsutil, bq, kubectl, helm, crane, skopeo, docker, podman, nerdctl, buildah";

describe("a program a room asks to run with a secret", () => {
	it.each([
		[["curl", "-H", "Authorization: Bearer $TOKEN", "https://example.com/v1"]],
		[["curl", "-sSf", "https://example.com/v1"]],
		[
			[
				"wget",
				"--no-netrc",
				"--max-redirect=0",
				"-O",
				"-",
				"https://example.com/list",
			],
		],
		[["xh", "--ignore-netrc", "get", "https://example.com/list"]],
		[["http", "--ignore-netrc", "https://example.com/list"]],
		[["https", "--ignore-netrc", "--print=b", "POST", "example.com/x", "a=b"]],
		[["gh", "api", "repos/o/r/issues", "--jq", ".[].title"]],
		[["gh", "api", "repos/o/r", "-f", "name=x", "-f", "title=y"]],
		[["gh", "release", "upload", "v1", "dist.tgz", "-R", "o/r"]],
		[["gh", "pr", "list", "-R", "o/r"]],
		[["gh", "pr", "view", "1", "--json=title"]],
		[["gh", "secret", "set", "NAME", "--body", "$SECRET", "-R", "o/r"]],
		[["gh", "label", "create", "x", "-f", "-d", "what it is", "-c", "ff0000"]],
		[["gcloud", "auth", "list"]],
		[["gcloud", "beta", "auth", "list"]],
		[["gcloud", "config", "list"]],
		[["gcloud", "beta", "compute", "instances", "list", "--project=x"]],
		[["gcloud", "compute", "instances", "list", "--quiet"]],
		// A word held back as a program's first is any word after it.
		[["gcloud", "compute", "instances", "describe", "components"]],
		[["gcloud", "config", "get", "set"]],
		[["gsutil", "ls", "gs://bucket/x"]],
		[["gsutil", "-m", "cp", "gs://a/x", "gs://b/x"]],
		// -d is ls's and rsync's own, after the command's name.
		[["gsutil", "ls", "-d", "gs://bucket/*"]],
		[["gsutil", "-m", "rsync", "-d", "-r", "dist", "gs://bucket/dist"]],
		[["bq", "ls", "--format=json"]],
		[["kubectl", "get", "pods", "-A"]],
		[["kubectl", "get", "pods", "-ojson"]],
		[["kubectl", "get", "pods", "--namespace=x", "--output=json"]],
		[["kubectl", "config", "view", "--minify"]],
		[["kubectl", "config", "current-context"]],
		[
			[
				"kubectl",
				"apply",
				"-f",
				"https://raw.githubusercontent.com/o/r/x.yaml",
			],
		],
		[
			[
				"kubectl",
				"apply",
				"--server-side",
				"--filename=https://gist.githubusercontent.com/o/1/raw/y",
			],
		],
		[["kubectl", "logs", "-f", "pod"]],
		[["helm", "list", "-A"]],
		[["helm", "list", "--kube-context=x"]],
		[["helm", "repo", "list"]],
		[["helm", "upgrade", "x", "oci://ghcr.io/o/chart", "--set=a=b"]],
		[["docker", "pull", "ghcr.io/o/r:tag"]],
		[["docker", "--context=x", "image", "inspect", "y"]],
		[["skopeo", "inspect", "docker://ghcr.io/o/r"]],
		[["crane", "digest", "ghcr.io/o/r"]],
	])("is one on the list, as %j is", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	it.each([
		[["npm", "publish"], "npm"],
		[["cargo", "publish"], "cargo"],
		[["git", "ls-remote", "https://example.com/o/r"], "git"],
		[["python3", "-c", "print(1)"], "python3"],
		[["env", "X=1", "curl", "https://example.com"], "env"],
		[["timeout", "9", "curl", "https://example.com"], "timeout"],
		[["terraform", "plan"], "terraform"],
		[["tmux", "new", "curl https://example.com"], "tmux"],
		[["sh", "-c", "curl https://example.com | sort"], "sh"],
		[["constructor", "x"], "constructor"],
	])("is refused by name where %j runs one on no list", (call, program) => {
		expect(notAsked(call)).toEqual({
			why: `its command runs ${program}, which isn't among the programs a room may ask to run with a secret (${LISTED}); one is added by a line in lib/internal/secrets/room-ask-programs.ts`,
			unlisted: program,
		});
	});

	it.each([
		[["a b", "x"]],
		[["-c", "x"]],
		[["__proto__", "x"]],
		[[`${"n".repeat(65)}`]],
		[[]],
	])("is counted under no name where %j names none as a program is", (call) => {
		const not = notAsked(call);

		expect(not?.why).toContain("which isn't among the programs a room may ask");
		expect(not).not.toHaveProperty("unlisted");
	});

	it("says no more of a long word of the room's than its start", () => {
		expect(notAsked([`${"n".repeat(200)} publish`])?.why).toContain(
			`its command runs ${"n".repeat(60)}…, which`,
		);
	});

	it.each([
		[["/usr/bin/curl", "https://example.com"]],
		[["./curl", "https://example.com"]],
		[["bin/gh", "api", "user"]],
	])("is refused where %j names it by a path", (call) => {
		const not = notAsked(call);

		expect(not?.why).toBe(
			`its command names its program by a path (${call[0]}), and a room may ask for one only by its name, one of ${LISTED}`,
		);
		expect(not).not.toHaveProperty("unlisted");
	});
});

describe("what a room asks of a listed program", () => {
	it.each([
		[["gh", "auth", "token"], "gh", "auth"],
		[["gh", "alias", "set", "x", "!id"], "gh", "alias"],
		[["gh", "extension", "exec", "x"], "gh", "extension"],
		[["gh", "repo", "clone", "o/r", "--", "-c", "core.pager=x"], "gh", "repo"],
		[["gh", "codespace", "ssh"], "gh", "codespace"],
		[["gh", "x"], "gh", "x"],
		// An option's value written before the verb stands as the verb.
		[["gh", "-R", "o/r", "pr", "checkout", "1"], "gh", "o/r"],
		[["kubectl", "edit", "deploy/x"], "kubectl", "edit"],
		[["kubectl", "whoami"], "kubectl", "whoami"],
		[["kubectl", "proxy"], "kubectl", "proxy"],
		[
			["kubectl", "port-forward", "svc/x", "8080:80"],
			"kubectl",
			"port-forward",
		],
		[["kubectl", "plugin", "list"], "kubectl", "plugin"],
		[["helm", "diff", "upgrade", "x", "y"], "helm", "diff"],
		[["helm", "plugin", "install", "x"], "helm", "plugin"],
		[["helm", "registry", "login", "ghcr.io"], "helm", "registry"],
		[["docker", "login", "ghcr.io"], "docker", "login"],
		[["docker", "run", "alpine", "id"], "docker", "run"],
		[["podman", "logout"], "podman", "logout"],
		[["nerdctl", "exec", "x", "id"], "nerdctl", "exec"],
		[["buildah", "bud", "."], "buildah", "bud"],
		// The round on #2758: gcloud's first words were open.
		[["gcloud", "components", "install", "x"], "gcloud", "components"],
		[["gcloud", "init"], "gcloud", "init"],
		[["gcloud", "cloud-shell", "ssh"], "gcloud", "cloud-shell"],
		[["gcloud", "emulators", "pubsub", "start"], "gcloud", "emulators"],
		[["gcloud", "beta", "interactive"], "gcloud", "interactive"],
		[["gcloud", "ai-platform", "local", "predict"], "gcloud", "ai-platform"],
	])(
		"is refused where %j has %s run %s, a first word not its own",
		(call, program, verb) => {
			expect(notAsked(call)?.why).toContain(
				`its command has ${program} run ${verb}, which isn't among what a room may ask of ${program} (`,
			);
		},
	);

	it.each([[["gh"]], [["kubectl", "--context=x"]], [["helm", "-A"]]])(
		"is refused where %j gives a program held to its own words none",
		(call) => {
			expect(notAsked(call)?.why).toContain("run with no word after it");
		},
	);

	// HBZALA's probes of #2785 (routes) and the round on #2796
	// (sosreport): every verb of the group but one runs ssh at home.
	it.each([
		[["gcloud", "compute", "diagnose", "routes"], "routes"],
		[["gcloud", "beta", "compute", "diagnose", "routes", "--quiet"], "routes"],
		[
			["gcloud", "compute", "diagnose", "sosreport", "vm", "--zone=z"],
			"sosreport",
		],
		[
			["gcloud", "alpha", "compute", "diagnose", "sosreport", "vm"],
			"sosreport",
		],
		[["gcloud", "compute", "diagnose"], "with no word after it"],
	])(
		"is refused where %j may start ssh at home for a diagnosis",
		(call, verb) => {
			expect(notAsked(call)?.why).toBe(
				`its command has gcloud compute diagnose run ${verb}, where only export-logs may be asked of it, and any other ${RUNS}`,
			);
		},
	);

	it("lets a diagnosis by that asks only the API", () => {
		expect(
			notAsked(["gcloud", "compute", "diagnose", "export-logs", "vm"]),
		).toBeUndefined();
	});

	// HBZALA's ruling on #2796: a key added to Joel's OS Login profile
	// is a credential of his handed to the room.
	it.each([
		[
			["gcloud", "compute", "os-login", "ssh-keys", "add", "--key=k"],
			"gcloud compute os-login ssh-keys run add",
			"list, describe",
		],
		[
			["gcloud", "beta", "compute", "os-login", "ssh-keys", "update"],
			"gcloud compute os-login ssh-keys run update",
			"list, describe",
		],
		[
			["gcloud", "compute", "os-login", "ssh-keys", "remove", "--key=k"],
			"gcloud compute os-login ssh-keys run remove",
			"list, describe",
		],
		[
			["gcloud", "compute", "os-login", "remove-profile"],
			"gcloud compute os-login run remove-profile",
			"describe-profile, ssh-keys",
		],
	])("is refused where %j changes who logs in as Joel", (call, runs, only) => {
		expect(notAsked(call)?.why).toBe(
			`its command has ${runs}, where only ${only} may be asked of it, and any other ${HANDS_BACK}`,
		);
	});

	it.each([
		[["gcloud", "compute", "os-login", "describe-profile"]],
		[["gcloud", "compute", "os-login", "ssh-keys", "list"]],
		[["gcloud", "alpha", "compute", "os-login", "ssh-keys", "describe"]],
	])(
		"lets %j by, which reads Joel's profile and changes none of it",
		(call) => {
			expect(notAsked(call)).toBeUndefined();
		},
	);

	it.each([
		[["gcloud", "auth", "print-access-token"], "gcloud auth", "list"],
		[["gcloud", "beta", "auth", "print-identity-token"], "gcloud auth", "list"],
		[
			["gcloud", "auth", "application-default", "print-access-token"],
			"gcloud auth",
			"list",
		],
		[["gcloud", "auth", "--format=json"], "gcloud auth", "list"],
	])(
		"is refused where %j may hand Joel's credential back",
		(call, begins, only) => {
			expect(notAsked(call)?.why).toContain(`its command has ${begins} run `);
			expect(notAsked(call)?.why).toContain(
				`where only ${only} may be asked of it, and any other ${HANDS_BACK}`,
			);
		},
	);

	it.each([
		[
			["gcloud", "config", "config-helper", "--format=json"],
			"gcloud config run config-helper",
			HANDS_BACK,
		],
		[["crane", "auth", "token", "ghcr.io"], "crane run auth", HANDS_BACK],
		[["crane", "auth", "get", "ghcr.io"], "crane run auth", HANDS_BACK],
		[
			["gcloud", "config", "set", "project", "x"],
			"gcloud config run set",
			SETS_UP,
		],
		[
			["gcloud", "config", "unset", "project"],
			"gcloud config run unset",
			SETS_UP,
		],
		[
			["gcloud", "config", "configurations", "activate", "x"],
			"gcloud config run configurations",
			SETS_UP,
		],
		[
			["gcloud", "container", "clusters", "get-credentials", "c"],
			"gcloud run get-credentials",
			SETS_UP,
		],
		// The round on #2758, C and D: held only where one command took them.
		[
			["gcloud", "container", "fleet", "memberships", "get-credentials", "m"],
			"gcloud run get-credentials",
			SETS_UP,
		],
		[
			["gcloud", "container", "aws", "clusters", "get-credentials", "c"],
			"gcloud run get-credentials",
			SETS_UP,
		],
		[["gcloud", "compute", "config-ssh"], "gcloud run config-ssh", SETS_UP],
		[["gcloud", "sql", "connect", "db"], "gcloud sql run connect", RUNS],
		// The hold on #2785: gcloud starts ssh and scp at home itself.
		[
			["gcloud", "compute", "ssh", "vm", "--command=uptime"],
			"gcloud run ssh",
			RUNS,
		],
		[["gcloud", "app", "instances", "ssh", "i"], "gcloud run ssh", RUNS],
		[
			["gcloud", "compute", "scp", "vm:log.txt", "log.txt"],
			"gcloud run scp",
			RUNS,
		],
		[
			["gcloud", "compute", "connect-to-serial-port", "vm"],
			"gcloud run connect-to-serial-port",
			RUNS,
		],
		// HBZALA's probes of #2785: scp by its older name, and a verb
		// that runs ssh into each instance it asks.
		[
			["gcloud", "compute", "copy-files", "vm:log.txt", "log.txt"],
			"gcloud run copy-files",
			RUNS,
		],
		// HBZALA's finding on #2766: verbs that make a credential and
		// print it.
		[
			["gcloud", "sql", "generate-login-token"],
			"gcloud run generate-login-token",
			HANDS_BACK,
		],
		[
			["gcloud", "iam", "service-accounts", "sign-jwt", "in", "out"],
			"gcloud run sign-jwt",
			HANDS_BACK,
		],
		[
			["gcloud", "beta", "iam", "service-accounts", "sign-blob", "in", "out"],
			"gcloud run sign-blob",
			HANDS_BACK,
		],
		[
			["gcloud", "compute", "reset-windows-password", "vm"],
			"gcloud run reset-windows-password",
			HANDS_BACK,
		],
		[
			["gcloud", "redis", "instances", "get-auth-string", "x"],
			"gcloud run get-auth-string",
			HANDS_BACK,
		],
		[
			["gcloud", "iam", "service-accounts", "keys", "create", "key.json"],
			"gcloud iam service-accounts keys run create",
			HANDS_BACK,
		],
		// HBZALA's ruling of 4 December: the room's own key put on a
		// service account, a browser on Joel's desktop, a database's
		// own client.
		[
			["gcloud", "iam", "service-accounts", "keys", "upload", "k.pem"],
			"gcloud iam service-accounts keys run upload",
			HANDS_BACK,
		],
		[["gcloud", "app", "browse"], "gcloud app run browse", RUNS],
		[
			["gcloud", "app", "services", "browse", "default"],
			"gcloud app run browse",
			RUNS,
		],
		[["gcloud", "app", "open-console"], "gcloud app run open-console", RUNS],
		[["gcloud", "spanner", "cli", "db"], "gcloud spanner run cli", RUNS],
		[
			["gcloud", "alpha", "spanner", "cli", "db", "--instance=i"],
			"gcloud spanner run cli",
			RUNS,
		],
		[
			["gcloud", "alpha", "spanner", "migrate", "web"],
			"gcloud spanner run migrate",
			RUNS,
		],
		[
			["kubectl", "create", "token", "default"],
			"kubectl create run token",
			HANDS_BACK,
		],
		[
			["kubectl", "create", "--namespace=x", "token", "default"],
			"kubectl create run token",
			HANDS_BACK,
		],
		// The round on #2766, H: a port opened at home on Joel's access.
		[
			["gcloud", "run", "services", "proxy", "svc", "--port=8080"],
			"gcloud run proxy",
			OPENS,
		],
		[
			["gcloud", "beta", "compute", "start-iap-tunnel", "vm", "22"],
			"gcloud run start-iap-tunnel",
			OPENS,
		],
		[["gh", "issue", "develop", "1"], "gh issue run develop", RUNS],
		[
			["kubectl", "apply", "edit-last-applied", "deploy/x"],
			"kubectl run edit-last-applied",
			RUNS,
		],
		[["gsutil", "config"], "gsutil run config", SETS_UP],
		[["bq", "init"], "bq run init", SETS_UP],
		// HBZALA's ruling of 4 December, on a second sweep of the door.
		[["gsutil", "update"], "gsutil run update", SETS_UP],
		[["gsutil", "-m", "update"], "gsutil run update", SETS_UP],
		[["bq", "shell"], "bq run shell", RUNS],
		[["crane", "registry", "serve"], "crane run registry", OPENS],
		[["skopeo", "login", "ghcr.io"], "skopeo run login", SETS_UP],
		[["skopeo", "logout", "ghcr.io"], "skopeo run logout", SETS_UP],
		[["gh", "pr", "checkout", "1"], "gh pr run checkout", RUNS],
		[["gh", "pr", "-R", "o/r", "checkout", "1"], "gh pr run checkout", RUNS],
		[["gh", "pr", "create"], "gh pr run create", RUNS],
		[["gh", "pr", "new"], "gh pr run new", RUNS],
	])(
		"is refused where %j has a verb the list holds back",
		(call, runs, why) => {
			expect(notAsked(call)?.why).toBe(`its command has ${runs}, which ${why}`);
		},
	);

	it.each([
		[
			["kubectl", "config", "use-context", "x"],
			"kubectl config",
			"use-context",
		],
		[
			["kubectl", "config", "set-credentials", "x"],
			"kubectl config",
			"set-credentials",
		],
		[["kubectl", "config"], "kubectl config", "with no word after it"],
		[["helm", "repo", "add", "x", "https://example.com"], "helm repo", "add"],
		[["helm", "repo", "update"], "helm repo", "update"],
		[["helm", "get", "manifest", "x"], "helm get", "manifest"],
		[["helm", "get", "all", "x"], "helm get", "all"],
		[["helm", "get", "hooks", "x"], "helm get", "hooks"],
		[["helm", "get"], "helm get", "with no word after it"],
		[["docker", "image", "rm", "x"], "docker image", "rm"],
	])(
		"is refused where %j follows a word with one not let by",
		(call, begins, next) => {
			expect(notAsked(call)?.why).toContain(
				`its command has ${begins} run ${next}, where only `,
			);
		},
	);

	it.each([
		[["gcloud", "compute", "ssh", "vm", "--", "-o", "ProxyCommand=x"]],
		[
			[
				"gcloud",
				"compute",
				"tpus",
				"tpu-vm",
				"ssh",
				"x",
				"--",
				"-oProxyCommand=x",
			],
		],
	])("is refused where %j gives gcloud words past --", (call) => {
		expect(notAsked(call)?.why).toBe(
			`its command gives gcloud words past --, which ${RUNS}`,
		);
	});

	// HBZALA's finding on #2758, and the round's F7: an option written
	// apart from its value moved the verb out from under its rule.
	it.each([
		// The value is a product of gcloud's, so only the reading that
		// takes it for the option's is refused, by auth's own row (the
		// round on #2766, K: with a value that is no product the call
		// was refused for that, whatever the row said).
		[
			["gcloud", "--project", "compute", "auth", "print-access-token"],
			"gcloud auth run print-access-token",
		],
		[
			["kubectl", "create", "-n", "x", "token", "default"],
			"kubectl create run token",
		],
		[
			["gcloud", "config", "--project", "x", "config-helper"],
			"gcloud config run config-helper",
		],
		[
			["kubectl", "-n", "get", "config", "set-context", "x"],
			"kubectl config run set-context",
		],
		[["kubectl", "-n", "get", "proxy"], "kubectl run proxy"],
		[
			["helm", "-n", "list", "repo", "add", "x", "https://h.example"],
			"helm repo run add",
		],
		[
			["helm", "-n", "list", "plugin", "install", "https://h.example/p"],
			"helm run plugin",
		],
		[
			["gh", "--hostname", "api", "auth", "token", "--hostname=github.com"],
			"gh run auth",
		],
		[["docker", "--context", "pull", "run", "alpine", "id"], "docker run run"],
		// Read both ways whatever the option is listed as taking: a row
		// that is wrong of an option moves no verb.
		[
			["kubectl", "-A", "get", "config", "set-context", "x"],
			"kubectl config run set-context",
		],
	])(
		"is refused where %j may be read as a call the list holds back",
		(call, says) => {
			const why = notAsked(call)?.why;

			expect(why).toContain(says);
			expect(why).toContain(APART);
		},
	);

	it("is refused where more options stand apart from their values than are read", () => {
		const apart = Array.from({ length: 80 }, () => ["--quiet", "v"]).flat();

		expect(notAsked(["gcloud", ...apart, "auth", "list"])?.why).toBe(
			`its command writes more options apart from their values than are read; ${APART}`,
		);
	});
});

describe("a path a room's command names", () => {
	it.each([
		[["curl", "-d", "@/etc/passwd", "https://example.com"], "@/etc/passwd"],
		[["curl", "file:///etc/passwd"], "file:///etc/passwd"],
		[["curl", "FILE:///etc/passwd"], "FILE:///etc/passwd"],
		[
			["curl", "-o", "/home/joel/.bashrc", "https://example.com"],
			"/home/joel/.bashrc",
		],
		[
			["curl", "-o/home/joel/.bashrc", "https://example.com"],
			"-o/home/joel/.bashrc",
		],
		[["curl", "-sSo~/.bashrc", "https://example.com"], "-sSo~/.bashrc"],
		// The round on #2758, A: only letters were read as short options.
		[
			["curl", "-4o/home/joel/.bashrc", "https://example.com"],
			"-4o/home/joel/.bashrc",
		],
		[["curl", "-#o~/.bashrc", "https://example.com"], "-#o~/.bashrc"],
		[["wget", "-4O../x", "https://example.com"], "-4O../x"],
		[["curl", "-o", "~/.bashrc", "https://example.com"], "~/.bashrc"],
		[
			["wget", "--output-document=~joel/.bashrc", "https://example.com"],
			"--output-document=~joel/.bashrc",
		],
		[["wget", "-P", "~", "https://example.com"], "~"],
		[["curl", "-o", "../x", "https://example.com"], "../x"],
		[["curl", "-o", "a/../../x", "https://example.com"], "a/../../x"],
		[["curl", "-o", "..", "https://example.com"], ".."],
		[["gh", "api", "/repos/o/r"], "/repos/o/r"],
		[
			["gh", "api", "repos/o/r", "-F", "body=@/etc/passwd"],
			"body=@/etc/passwd",
		],
		[
			["gh", "release", "upload", "v1", "/home/joel/.ssh/id_ed25519"],
			"/home/joel/.ssh/id_ed25519",
		],
		[["gsutil", "cp", "/home/joel/x", "gs://bucket/"], "/home/joel/x"],
		[["kubectl", "apply", "-f", "/home/joel/x.yaml"], "/home/joel/x.yaml"],
		[
			["skopeo", "copy", "dir:/home/joel/x", "docker://r/x"],
			"dir:/home/joel/x",
		],
		[["kubectl", "cp", "pod:/var/log/x", "x"], "pod:/var/log/x"],
		[
			["helm", "install", "x", "y", "--set-file=key=/etc/passwd"],
			"--set-file=key=/etc/passwd",
		],
	])(
		"is refused where %j names one outside the ask's own folder",
		(call, word) => {
			expect(notAsked(call)?.why).toBe(
				`its command names a path outside its own folder (${word}), and a room has no files at home; an address's path is written with no / before it (gh api repos/o/r)`,
			);
		},
	);

	// The round on #2758, A: a path past the patterns, in the ways an
	// option of the program's own names a file.
	it.each([
		[["curl", "-F", "x=</home/joel/.netrc", "https://example.com"], "-F"],
		[["curl", "-F", 'x=@"/etc/passwd"', "https://example.com"], "-F"],
		[["curl", "--form", 'x=@a;filename="/b"', "https://example.com"], "--form"],
		[["curl", "-T", "{/etc/hostname,x}", "https://example.com/up/x"], "-T"],
		[["curl", "-T", "{x,../y}", "https://example.com/up/x"], "-T"],
		[
			["curl", "-w", "%output{/home/joel/.bashrc}", "https://example.com"],
			"-w",
		],
		[
			["curl", "-w", "%output{>>~/.bashrc}%{json}", "https://example.com"],
			"-w",
		],
		[
			["curl", "--write-out", "%{stderr}%output{>../x}", "https://example.com"],
			"--write-out",
		],
		[
			["helm", "install", "x", "y", "--values", "a.yaml,/home/joel/b"],
			"--values",
		],
		[["helm", "install", "x", "y", "-f", "a.yaml,~/b.yaml"], "-f"],
	])("is refused where %j names one as its option does", (call, option) => {
		const why = notAsked(call)?.why;

		expect(why).toContain(
			`its command names a path outside its own folder (${option} `,
		);
		expect(why).toContain("), and a room has no files at home");
	});

	// The same round: an image tool's folders and files, written with
	// more slashes than one.
	it.each([
		[
			["skopeo", "copy", "dir://home/joel/x", "docker://r/x"],
			"dir://home/joel/x",
		],
		[["skopeo", "copy", "docker://r/x", "oci:x:tag"], "oci:x:tag"],
		[["podman", "push", "x", "oci-archive:x.tar"], "oci-archive:x.tar"],
		[["podman", "pull", "docker-archive://x.tar"], "docker-archive://x.tar"],
		[["buildah", "push", "x", "DIR:x"], "DIR:x"],
		[["skopeo", "inspect", "containers-storage:x"], "containers-storage:x"],
		[["podman", "pull", "docker-daemon:x:latest"], "docker-daemon:x:latest"],
	])("is refused where %j takes an image from no registry", (call, word) => {
		expect(notAsked(call)?.why).toBe(
			`its command has ${call[0]} take an image from somewhere other than a registry (${word}), and a room has no files at home`,
		);
	});

	// A registry is reached too.
	it.each([
		[["docker", "pull", "localhost:5000/x:1"], "localhost:5000"],
		[["docker", "push", "LOCALHOST/x"], "LOCALHOST"],
		[["podman", "pull", "10.0.0.5:5000/x"], "10.0.0.5:5000"],
		[["nerdctl", "tag", "a:1", "optimus.local/a:1"], "optimus.local"],
		[["crane", "manifest", "127.0.0.1:8080/a/b"], "127.0.0.1:8080"],
		// The round on #2766, G: crane speaks in the clear to a name
		// that holds 127.0.0.1, and its catalog takes a registry alone.
		[["crane", "ls", "127.0.0.1.nip.io:5000/a"], "127.0.0.1.nip.io:5000"],
		[["crane", "catalog", "localhost:5000"], "localhost:5000"],
		[["crane", "catalog", "optimus"], "optimus"],
		[["docker", "pull", "127.0.0.1.nip.io:8080/a/b"], "127.0.0.1.nip.io:8080"],
		[["helm", "push", "c.tgz", "oci://localhost:5000"], "localhost:5000"],
		[
			["helm", "install", "x", "y", "--repo=oci://localhost:5000/c"],
			"localhost:5000",
		],
		[["skopeo", "inspect", "docker://localhost:5000/x"], "localhost:5000"],
		[["helm", "pull", "oci://localhost:5000/charts/x"], "localhost:5000"],
		[
			["helm", "install", "x", "oci://registry.internal/c"],
			"registry.internal",
		],
	])("is refused where %j reaches a registry at home", (call, registry) => {
		expect(notAsked(call)?.why).toBe(
			`its command has ${call[0]} reach the registry ${registry}, and a room's ask reaches only a host named with a dot, none of them at home`,
		);
	});

	// The round on #2766, G: docker's daemon speaks in the clear to a
	// name that leads to this machine, whatever the name.
	it.each([
		[["docker", "pull", "registry.example.com/a/b"], "registry.example.com"],
		[["docker", "push", "x.example.com:8080/a"], "x.example.com:8080"],
		[["docker", "pull", "notghcr.io/a/b"], "notghcr.io"],
	])(
		"is refused where %j has docker reach a registry not listed for it",
		(call, registry) => {
			expect(notAsked(call)?.why).toBe(
				`its command has docker reach the registry ${registry}, which isn't among those a room may ask docker for (docker.io, ghcr.io, gcr.io, *.gcr.io, *.pkg.dev, quay.io, registry.k8s.io, public.ecr.aws, *.amazonaws.com, mcr.microsoft.com, *.azurecr.io, registry.gitlab.com): its daemon speaks in the clear to a name that leads to this machine; one is added by a word in lib/internal/secrets/room-ask-reaches.ts`,
			);
		},
	);

	it.each([
		[["docker", "pull", "us-docker.pkg.dev/p/r/image:1"]],
		[["docker", "push", "GCR.io:443/p/image"]],
		[["docker", "pull", "ubuntu:22.04"]],
		[["podman", "pull", "registry.example.com/a/b"]],
		[["crane", "catalog", "ghcr.io"]],
		[["helm", "push", "c.tgz", "oci://ghcr.io"]],
	])("is let by where %j reaches a registry it may", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	it.each([
		[["curl", "-o", "/dev/null", "https://example.com"]],
		[
			[
				"wget",
				"--no-netrc",
				"--max-redirect=0",
				"--output-document=/dev/null",
				"--post-file=/dev/stdin",
				"https://example.com",
			],
		],
		[["curl", "-o/dev/null", "https://example.com"]],
		[["curl", "-4o/dev/null", "https://example.com"]],
		[["curl", "-o", "out.json", "https://example.com/a/b?c=d"]],
		[["curl", "-d", "@body.json", "https://user@example.com:8443/x"]],
		[["curl", "-H", "Accept: */*", "https://example.com"]],
		[["curl", "-g", 'https://example.com/q?query=up{job=~"x"}']],
		[["curl", "-d", '{"path":"/v1/x"}', "https://example.com"]],
		[["curl", "-F", "x=@a.txt;type=text/plain", "https://example.com"]],
		[["curl", "-T", "{a,b}.txt", "https://example.com/up/x"]],
		[
			[
				"curl",
				"-w",
				"%{http_code} %{json}\n%output{out.txt}",
				"https://example.com",
			],
		],
		[["helm", "install", "x", "y", "-f", "a.yaml,b.yaml", "--set", "p=x/y"]],
		[["gh", "issue", "create", "--title", "the profile: x", "-R", "o/r"]],
		[["gh", "api", "repos/o/r", "--jq", ".[] | select(.a == 1) | .b"]],
		[["docker", "pull", "ghcr.io/o/r:1.2"]],
		[["docker", "pull", "library/ubuntu:22.04"]],
		[["crane", "push", "./dist/x.tar", "ghcr.io/o/r:1"]],
		[["helm", "install", "x", "charts.d/y"]],
		[["kubectl", "get", "pods", "-o", "jsonpath={.items[0].metadata.name}"]],
		[["gsutil", "cp", "x.tgz", "gs://bucket/dir/x.tgz"]],
	])("is let by where %j names none", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});
});
