/**
 * A listed program's words are read by its own list of options: each
 * option one the list names, taking its value as the program does, and
 * every other word the call's own. A word no list names is no option a
 * room may write.
 */

import { describe, expect, it } from "vitest";
import {
	OPTIONS,
	type Options,
	optionsOf,
	readCall,
} from "../../../../lib/internal/secrets/room-ask-options.ts";
import { notAsked } from "../../../../lib/internal/secrets/room-ask-programs.ts";

const PLAIN: Options = {
	bare: ["quiet", "all"],
	valued: ["output", "namespace"],
	shortBare: "qA",
	shortValued: "on",
	shortBy: { logs: { bare: "f" }, apply: { valued: "f" }, top: { bare: "n" } },
};

describe("a call's words read by its program's options", () => {
	it("are the call's own where no option stands among them", () => {
		expect(readCall(["get", "pods", "-", "a=b"], PLAIN)).toEqual({
			words: ["get", "pods", "-", "a=b"],
			given: [],
			past: 0,
		});
	});

	it("leave out an option that takes no value, and keep the word after it", () => {
		expect(readCall(["--quiet", "get", "-q", "pods", "-qA"], PLAIN)).toEqual({
			words: ["get", "pods"],
			given: [
				{ name: "--quiet" },
				{ name: "-q" },
				{ name: "-q" },
				{ name: "-A" },
			],
			past: 0,
		});
	});

	it("give an option its value written against it or as the next word", () => {
		expect(
			readCall(
				["get", "--output=json", "--namespace", "x", "-oyaml", "-n", "y", "z"],
				PLAIN,
			),
		).toEqual({
			words: ["get", "z"],
			given: [
				{ name: "--output", value: "json" },
				{ name: "--namespace", value: "x" },
				{ name: "-o", value: "yaml" },
				{ name: "-n", value: "y" },
			],
			past: 0,
		});
	});

	it("take a value that starts with a dash, or is empty, as the value it is", () => {
		expect(
			readCall(["-o", "--quiet", "--namespace=", "--output", "-x"], PLAIN),
		).toEqual({
			words: [],
			given: [
				{ name: "-o", value: "--quiet" },
				{ name: "--namespace", value: "" },
				{ name: "--output", value: "-x" },
			],
			past: 0,
		});
	});

	it("read a run of letters one by one, the rest being the value of the first that takes one", () => {
		expect(readCall(["-qAonq", "x"], PLAIN)).toEqual({
			words: ["x"],
			given: [{ name: "-q" }, { name: "-A" }, { name: "-o", value: "nq" }],
			past: 0,
		});
		expect(readCall(["-qn", "x", "y"], PLAIN)).toEqual({
			words: ["y"],
			given: [{ name: "-q" }, { name: "-n", value: "x" }],
			past: 0,
		});
	});

	it("keep a value given to an option that takes none", () => {
		expect(readCall(["--all=false", "get"], PLAIN)).toEqual({
			words: ["get"],
			given: [{ name: "--all", value: "false" }],
			past: 0,
		});
	});

	it("read every word past -- as the call's own", () => {
		expect(readCall(["exec", "-q", "--", "--raw", "-x", "--"], PLAIN)).toEqual({
			words: ["exec", "--raw", "-x", "--"],
			given: [{ name: "-q" }],
			past: 3,
		});
	});

	it("read a letter as the call's first word takes it, where commands differ", () => {
		expect(readCall(["logs", "-f", "pod"], PLAIN)).toEqual({
			words: ["logs", "pod"],
			given: [{ name: "-f" }],
			past: 0,
		});
		expect(readCall(["apply", "-f", "x.yaml"], PLAIN)).toEqual({
			words: ["apply"],
			given: [{ name: "-f", value: "x.yaml" }],
			past: 0,
		});
		// The first word's say stands before the program's.
		expect(readCall(["top", "-n", "pods"], PLAIN)).toEqual({
			words: ["top", "pods"],
			given: [{ name: "-n" }],
			past: 0,
		});
		expect(readCall(["get", "-f", "x"], PLAIN)).toEqual({ unknown: "-f" });
		expect(readCall(["-f", "logs"], PLAIN)).toEqual({ unknown: "-f" });
	});

	it.each([
		[["get", "--raw"], { unknown: "--raw" }],
		[["get", "--raw=/x"], { unknown: "--raw" }],
		[["get", "-x"], { unknown: "-x" }],
		[["get", "-qx"], { unknown: "-x", within: "-qx" }],
		[["get", "-1"], { unknown: "-1" }],
		// A name cut short, or longer, is no name on the list.
		[["get", "--out=json"], { unknown: "--out" }],
		[["get", "--outputs"], { unknown: "--outputs" }],
		[["get", "--Quiet"], { unknown: "--Quiet" }],
		[["get", "-Q"], { unknown: "-Q" }],
		[["get", "--=x"], { unknown: "--" }],
	])("say which option of %j is on no list", (words, unread) => {
		expect(readCall(words, PLAIN)).toEqual(unread);
	});

	it.each([
		[["get", "--output"], { lacks: "--output" }],
		[["get", "-o"], { lacks: "-o" }],
		[["get", "-qn"], { lacks: "-n" }],
	])("say which option of %j wants a value and has none", (words, unread) => {
		expect(readCall(words, PLAIN)).toEqual(unread);
	});

	it("say which word joins a value with =, for a program that takes none so", () => {
		const apart: Options = { ...PLAIN, apart: true };

		expect(readCall(["--output=x", "y"], apart)).toEqual({
			joined: "--output=x",
		});
		expect(readCall(["--all=false"], apart)).toEqual({ joined: "--all=false" });
		expect(readCall(["--output", "x=y", "-ox=y"], apart)).toEqual({
			words: [],
			given: [
				{ name: "--output", value: "x=y" },
				{ name: "-o", value: "x=y" },
			],
			past: 0,
		});
	});
});

describe("the options listed for each program", () => {
	// The round on #2766, D: a program on one list and not the other
	// had every option open.
	it("are listed for every program a room may ask for, and for no other", () => {
		expect(notAsked(["no-such-program"])?.why).toContain(
			`(${Object.keys(OPTIONS).join(", ")})`,
		);
	});

	it.each([["npm"], ["toString"], ["constructor"]])(
		"are none for %s, which has no list",
		(program) => {
			expect(optionsOf(program)).toEqual({ bare: [], valued: [] });
			expect(readCall(["publish", "--tag=x"], optionsOf(program))).toEqual({
				unknown: "--tag",
			});
		},
	);

	it("are a program's own where it has a list", () => {
		expect(optionsOf("curl")).toBe(OPTIONS.curl);
	});

	it.each(Object.entries(OPTIONS))(
		"name none of %s's twice, as taking a value and as taking none",
		(_program, options) => {
			const both = options.bare.filter((name) => options.valued.includes(name));
			const letters = [...(options.shortBare ?? "")].filter((letter) =>
				(options.shortValued ?? "").includes(letter),
			);

			expect(both).toEqual([]);
			expect(letters).toEqual([]);
		},
	);

	it.each(Object.entries(OPTIONS))(
		"write each of %s's as a name is written",
		(_program, options) => {
			const odd = [...options.bare, ...options.valued].filter(
				(name) => !/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(name),
			);

			expect(odd).toEqual([]);
		},
	);

	// Each of these was let by until 4 December, by a list that named
	// what to refuse (the round on #2758, B to D).
	it.each([
		[
			"curl",
			["netrc", "netrc-file", "insecure", "proxy", "unix-socket"],
			"nkxK",
		],
		["curl", ["config", "resolve", "connect-to", "proto-default", "next"], ":"],
		["wget", ["execute", "use-askpass", "no-check-certificate", "debug"], "ed"],
		["http", ["session", "session-read-only", "proxy", "verify", "cert"], ""],
		["xh", ["session", "proxy", "verify", "resolve", "interface"], ""],
		["gh", ["web", "editor", "verbose"], "we"],
		["gcloud", ["ssh-flag", "scp-flag", "log-http", "flags-file"], ""],
		["gcloud", ["access-token-file", "trace-token", "ssh-key-file"], ""],
		["gsutil", [], "Doid"],
		["bq", ["apilog", "api", "api_version", "bigqueryrc", "flagfile"], ""],
		["kubectl", ["server", "kubeconfig", "token", "raw", "flatten"], "sk"],
		["kubectl", ["edit", "kustomize", "insecure-skip-tls-verify"], "v"],
		["helm", ["post-renderer", "post-renderer-args", "kube-apiserver"], ""],
		["helm", ["kube-token", "kubeconfig", "registry-config", "debug"], ""],
		// HBZALA's findings on #2766: helm fetches whatever a chart's
		// own file names, and gcloud's two are print-identity-token's.
		["helm", ["dependency-update"], ""],
		["gcloud", ["include-email", "audiences"], ""],
		["docker", ["host", "config", "tls", "tlsverify", "tlscacert"], "H"],
		["podman", ["url", "connection", "authfile", "cert-dir", "root"], ""],
		["skopeo", ["authfile", "cert-dir", "tls-verify", "policy"], ""],
		["crane", ["insecure"], ""],
	])(
		"hold none of %s's that hand back, set up or run: %j",
		(program, names, letters) => {
			const options = OPTIONS[program];
			const held = names.filter(
				(name) =>
					options?.bare.includes(name) || options?.valued.includes(name),
			);
			const short = [...letters].filter(
				(letter) =>
					options?.shortBare?.includes(letter) ||
					options?.shortValued?.includes(letter),
			);

			expect(options, "the program has a list").toBeDefined();
			expect(held).toEqual([]);
			expect(short).toEqual([]);
		},
	);
});
