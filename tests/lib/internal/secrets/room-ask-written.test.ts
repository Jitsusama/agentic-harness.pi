/**
 * A session on another machine writes, for a listed program, only the
 * options listed for it (room-ask-options.ts): one on no list is
 * refused by name, wherever in a word it stands, and the refusal says
 * where one is added.
 */

import { describe, expect, it } from "vitest";
import { notAsked } from "../../../../lib/internal/secrets/room-ask-programs.ts";

describe("an option a room writes for a listed program", () => {
	// The round on #2758, B to D, and HBZALA's ruling on it: each was a
	// row of its own, and any option no row named was let by.
	it.each([
		// A credential of Joel's shown.
		[["curl", "--netrc", "-v", "https://example.com"], "--netrc"],
		[["curl", "--netrc-file", "x", "https://example.com"], "--netrc-file"],
		[["kubectl", "config", "view", "--raw"], "--raw"],
		[["kubectl", "config", "view", "--minify", "--raw=true"], "--raw"],
		[["kubectl", "config", "view", "--flatten"], "--flatten"],
		[["bq", "--apilog=-", "ls"], "--apilog"],
		[["gcloud", "projects", "list", "--log-http"], "--log-http"],
		[["http", "--session=x", "example.com"], "--session"],
		[["xh", "--session-read-only=x", "example.com"], "--session-read-only"],
		// The server, daemon or proxy a program speaks to.
		[["bq", "--api=https://x.example", "ls"], "--api"],
		[["docker", "--host=tcp://x.example:2375", "pull", "y"], "--host"],
		[["podman", "--url=tcp://x.example", "pull", "y"], "--url"],
		[["kubectl", "get", "pods", "--server=https://x.example"], "--server"],
		[
			["helm", "list", "--kube-apiserver=https://x.example"],
			"--kube-apiserver",
		],
		[
			["curl", "--resolve", "example.com:443:127.0.0.1", "https://example.com"],
			"--resolve",
		],
		[["curl", "--proxy", "http://x.example", "https://example.com"], "--proxy"],
		[
			["curl", "--unix-socket", "docker.sock", "https://x.example/"],
			"--unix-socket",
		],
		[
			["curl", "--abstract-unix-socket", "x", "https://x.example/"],
			"--abstract-unix-socket",
		],
		[["curl", "--proto-redir", "all", "https://x.example/"], "--proto-redir"],
		[
			["curl", "--location-trusted", "https://x.example/"],
			"--location-trusted",
		],
		[["curl", "--proto-default", "sftp", "x.example/y"], "--proto-default"],
		// What stops a program checking who it speaks to.
		[["curl", "--insecure", "https://example.com"], "--insecure"],
		[
			["wget", "--no-check-certificate", "https://example.com"],
			"--no-check-certificate",
		],
		[
			["kubectl", "get", "pods", "--insecure-skip-tls-verify"],
			"--insecure-skip-tls-verify",
		],
		// A program run at home, or settings read from a file.
		[["helm", "template", "x", "--post-renderer=./x"], "--post-renderer"],
		[
			["helm", "install", "x", "y", "--post-renderer-args=a"],
			"--post-renderer-args",
		],
		[
			["gcloud", "compute", "ssh", "vm", "--ssh-flag=-oProxyCommand=x"],
			"--ssh-flag",
		],
		[
			["gcloud", "compute", "scp", "--scp-flag=-oProxyCommand=x", "a", "vm:b"],
			"--scp-flag",
		],
		[["gh", "pr", "view", "1", "--web"], "--web"],
		[["kubectl", "create", "--filename=x.yaml", "--edit"], "--edit"],
		[["kubectl", "get", "pods", "--kubeconfig=k.yaml"], "--kubeconfig"],
		[["gcloud", "projects", "list", "--flags-file=f.yaml"], "--flags-file"],
		// A name cut short is no name here, whatever the program takes it for.
		[["bq", "--apil=-", "ls"], "--apil"],
		[["wget", "--out=x", "https://example.com"], "--out"],
		[["kubectl", "get", "pods", "--namesp=x"], "--namesp"],
	])("is refused where %j writes one on no list", (call, option) => {
		expect(notAsked(call)?.why).toBe(
			`its command gives ${call[0]} ${option}, which isn't among the options a room may write for ${call[0]}; one is written by its whole name, a short one by its long name where it isn't listed, and one is added by a word in lib/internal/secrets/room-ask-options.ts`,
		);
	});

	it.each([
		[["curl", "-n", "-v", "https://example.com"], "-n", ""],
		[["curl", "-svn", "https://example.com"], "-n", " (in -svn)"],
		[["curl", "-skL", "https://example.com"], "-k", " (in -skL)"],
		[["curl", "-x", "http://x.example", "https://example.com"], "-x", ""],
		[["gsutil", "-D", "ls", "gs://b"], "-D", ""],
		// The round on #2766, A: -d before the command prints the
		// headers gsutil signs with, as -D does.
		[["gsutil", "-d", "ls", "gs://b"], "-d", ""],
		[["gsutil", "-md", "ls", "gs://b"], "-d", " (in -md)"],
		[["gsutil", "cp", "-d", "x", "gs://b"], "-d", ""],
		[["gsutil", "-mD", "ls", "gs://b"], "-D", " (in -mD)"],
		[
			["gsutil", "-oCredentials:gs_host=x.example", "ls"],
			"-o",
			" (in -oCredentials:gs_host=x.example)",
		],
		[
			["docker", "-Htcp://x.example", "pull", "y"],
			"-H",
			" (in -Htcp://x.example)",
		],
		[
			["kubectl", "get", "pods", "-shttps://x.example"],
			"-s",
			" (in -shttps://x.example)",
		],
		[["gh", "issue", "view", "1", "-w"], "-w", ""],
		// One that a command takes with a value and another with none.
		[["kubectl", "top", "pods", "-f", "x"], "-f", ""],
		[["gh", "pr", "merge", "1", "-d"], "-d", ""],
	])(
		"is refused where %j writes a short one on no list",
		(call, option, within) => {
			expect(notAsked(call)?.why).toContain(
				`its command gives ${call[0]} ${option}${within}, which isn't among the options a room may write for ${call[0]}; `,
			);
		},
	);

	it.each([
		[["kubectl", "get", "pods", "-n"], "-n"],
		[["kubectl", "get", "pods", "--namespace"], "--namespace"],
		[["curl", "https://example.com", "-H"], "-H"],
	])("is refused where %j gives one no value", (call, option) => {
		expect(notAsked(call)?.why).toBe(
			`its command gives ${call[0]} ${option} with no value after it`,
		);
	});

	it("is refused where curl is given a value after =, which it takes only as the next word", () => {
		expect(notAsked(["curl", "--output=x", "https://example.com"])?.why).toBe(
			"its command gives curl --output=x, and curl takes an option's value only as its next word",
		);
	});

	it.each([
		[["kubectl", "logs", "-f", "pod", "-p"]],
		[["kubectl", "patch", "deploy/x", "-p", '{"a":1}', "-f", "x.yaml"]],
		[["kubectl", "delete", "-f", "x.yaml", "-o", "name"]],
		[["curl", "-XPOST", "-d", "-x", "https://example.com"]],
		[["helm", "upgrade", "-i", "x", "y", "-f", "values.yaml", "-n", "ns"]],
		[["kubectl", "exec", "pod", "--", "curl", "--insecure", "https://x/"]],
		[["gh", "api", "repos/o/r", "-X", "POST", "-H", "Accept: x", "-F", "n=1"]],
		[["kubectl", "delete", "pod", "x", "--force", "--grace-period=0"]],
		[["kubectl", "get", "pods", "--all-namespaces=true"]],
	])(
		"is let by where %j writes those listed, as its command takes them",
		(call) => {
			expect(notAsked(call)).toBeUndefined();
		},
	);
});
