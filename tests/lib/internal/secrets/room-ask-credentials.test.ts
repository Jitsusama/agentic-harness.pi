/**
 * A session on another machine asks nothing of a listed program that
 * makes a credential and prints it, or reads one the program keeps
 * for Joel: a key, a signed address, a certificate, and the value of
 * a cluster's secret (the round on #2771, A and D, and HBZALA's ruling
 * on it).
 */

import { describe, expect, it } from "vitest";
import { notAsked } from "../../../../lib/internal/secrets/room-ask-programs.ts";

const HANDS_BACK = "would hand a credential of Joel's back to the room";
const READS_UNSAID = `reads what a file names and the command doesn't, a secret perhaps, and so ${HANDS_BACK}`;
const APART =
	"a word after an option is read both as its value and as the program's next word, so a value is written against its option (--namespace=x)";

describe("a verb that makes a credential and prints it", () => {
	it.each([
		[
			["gcloud", "services", "api-keys", "create", "--display-name=x"],
			"gcloud services api-keys run create",
		],
		[
			["gcloud", "alpha", "services", "api-keys", "create"],
			"gcloud services api-keys run create",
		],
		[
			["gcloud", "services", "api-keys", "get-key-string", "k"],
			"gcloud run get-key-string",
		],
		[
			["gcloud", "storage", "hmac", "create", "sa@p.iam.gserviceaccount.com"],
			"gcloud storage hmac run create",
		],
		[["gcloud", "storage", "sign-url", "gs://b/o"], "gcloud run sign-url"],
		[
			["gcloud", "sql", "ssl", "client-certs", "create", "c", "key.pem"],
			"gcloud sql ssl client-certs run create",
		],
		[
			["gcloud", "sql", "ssl-certs", "create", "c", "key.pem"],
			"gcloud sql ssl-certs run create",
		],
		[["gsutil", "hmac", "create", "sa@p"], "gsutil hmac run create"],
		[
			["gcloud", "secrets", "versions", "access", "latest", "--secret=x"],
			"gcloud secrets versions run access",
		],
		[["gsutil", "signurl", "key.json", "gs://b/o"], "gsutil run signurl"],
		[
			["kubectl", "certificate", "approve", "csr-x"],
			"kubectl certificate run approve",
		],
	])("is refused, as %j is", (call, runs) => {
		expect(notAsked(call)?.why).toBe(
			`its command has ${runs}, which ${HANDS_BACK}`,
		);
	});

	it("is refused where an option written apart may have moved it", () => {
		const why = notAsked([
			"gcloud",
			"storage",
			"hmac",
			"--project",
			"x",
			"create",
			"sa@p",
		])?.why;

		expect(why).toContain("gcloud storage hmac run create");
		expect(why).toContain(APART);
	});

	it.each([
		[["gcloud", "services", "api-keys", "list"]],
		[["gcloud", "secrets", "versions", "list", "x"]],
		[["gcloud", "secrets", "versions", "add", "x", "--data-file=-"]],
		[["gcloud", "storage", "hmac", "list"]],
		[["gcloud", "storage", "buckets", "create", "gs://b"]],
		[["gcloud", "sql", "ssl", "client-certs", "list", "--instance=i"]],
		[["gcloud", "sql", "instances", "create", "i"]],
		[["gsutil", "hmac", "list"]],
		[["kubectl", "certificate", "deny", "csr-x"]],
	])("is no other verb beside it: %j is let by", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});
});

describe("a cluster's secret", () => {
	const reads = (verb: string, word: string, how = "") =>
		`its command has kubectl ${verb} a secret of the cluster's (${word})${how}, which ${HANDS_BACK}; a room's ask may create or delete one, or get one with no output option, and reads no value of one`;

	it.each([
		[["kubectl", "get", "secret", "x", "-o", "yaml"], "get", "secret", "-o"],
		[["kubectl", "get", "secrets", "-ojson"], "get", "secrets", "-o"],
		[
			["kubectl", "get", "secret/x", "--output=jsonpath={.data}"],
			"get",
			"secret/x",
			"--output",
		],
		[
			["kubectl", "get", "pods,secrets", "-A", "-o", "yaml"],
			"get",
			"pods,secrets",
			"-o",
		],
		[
			["kubectl", "get", "Secrets.v1.", "--show-managed-fields"],
			"get",
			"Secrets.v1.",
			"--show-managed-fields",
		],
		// Beside secrets a room wrote, an order tells a value.
		[
			["kubectl", "get", "secrets", "--sort-by=.data.k"],
			"get",
			"secrets",
			"--sort-by",
		],
	])(
		"is not read where %j gets it with an output option",
		(call, verb, word, option) => {
			expect(notAsked(call)?.why).toBe(reads(verb, word, ` with ${option}`));
		},
	);

	it.each([
		// It prints a service account's token whole.
		[["kubectl", "describe", "secret", "x"], "describe", "secret"],
		[["kubectl", "patch", "secret", "x", "--patch={}"], "patch", "secret"],
		[["kubectl", "annotate", "secrets", "x", "a=b"], "annotate", "secrets"],
		[["kubectl", "label", "secret/x", "a=b"], "label", "secret/x"],
		[["kubectl", "wait", "secret/x", "--for=delete"], "wait", "secret/x"],
	])("is not read where %j is any verb but those", (call, verb, word) => {
		expect(notAsked(call)?.why).toBe(reads(verb, word));
	});

	it("is not read where an option written apart may have moved the verb", () => {
		const why = notAsked([
			"kubectl",
			"-n",
			"create",
			"get",
			"secret",
			"-o",
			"yaml",
		])?.why;

		expect(why).toBe(reads("get", "secret", " with -o"));
	});

	it.each([
		[["kubectl", "get", "secrets"]],
		[["kubectl", "get", "secret", "x", "-n", "ns"]],
		[["kubectl", "get", "pods,secrets", "-A", "--show-labels"]],
		[
			[
				"kubectl",
				"create",
				"secret",
				"generic",
				"x",
				"--from-literal=k=$SECRET",
			],
		],
		[["kubectl", "delete", "secret", "x"]],
		// What its kind is and who may read it shows none of them.
		[["kubectl", "explain", "secret"]],
		[["kubectl", "auth", "can-i", "get", "secrets"]],
		// A name that only begins so, an option's value, and a word a
		// program in the cluster is given.
		[["kubectl", "get", "pods", "secret-syncer", "-o", "yaml"]],
		[["kubectl", "get", "externalsecrets", "-o", "yaml"]],
		[["kubectl", "get", "pods", "--selector=app=secret", "-o", "yaml"]],
		[["kubectl", "exec", "pod", "--", "printenv", "secret"]],
	])("is made, removed or listed, and %j is let by", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});
});

describe("what kubectl is asked to show", () => {
	it.each([
		[["kubectl", "config", "view", "-o", "json"], "-o"],
		[
			["kubectl", "config", "view", "--output=jsonpath={.users[0].user}"],
			"--output",
		],
		[["kubectl", "config", "view", "--minify", "-oyaml"], "-o"],
	])(
		"is not Joel's own settings in a shape of the room's: %j",
		(call, option) => {
			expect(notAsked(call)?.why).toBe(
				`its command gives kubectl config view ${option}, which ${HANDS_BACK}`,
			);
		},
	);

	it.each([
		[["kubectl", "get", "-f", "x.yaml", "-o", "yaml"], "get", "-f"],
		[["kubectl", "get", "--filename=x.yaml"], "get", "--filename"],
		[["kubectl", "describe", "-f", "x.yaml"], "describe", "-f"],
	])("is not what a file names: %j", (call, verb, option) => {
		expect(notAsked(call)?.why).toBe(
			`its command gives kubectl ${verb} ${option}, which ${READS_UNSAID}`,
		);
	});

	it.each([
		[["kubectl", "apply", "-f", "x.yaml", "-o", "yaml"], "-f", "-o"],
		[["kubectl", "create", "--filename=x.yaml", "-ojson"], "--filename", "-o"],
		[
			["kubectl", "replace", "-f", "x.yaml", "--output=jsonpath={.data}"],
			"-f",
			"--output",
		],
		[["kubectl", "label", "-f", "x.yaml", "a=b", "-o", "yaml"], "-f", "-o"],
	])(
		"is not a file's object whole from the verb that wrote it: %j",
		(call, file, option) => {
			expect(notAsked(call)?.why).toBe(
				`its command gives kubectl ${file} with ${option}, which ${READS_UNSAID}; what a file names is printed by its name alone (${option}=name)`,
			);
		},
	);

	it.each([
		[
			["kubectl", "exec", "pod", "--", "cat", "var/run/secrets/x/token"],
			"var/run/secrets/x/token",
		],
		[
			[
				"kubectl",
				"exec",
				"pod",
				"--",
				"sh",
				"-c",
				"cat /var/run/secrets/kubernetes.io/serviceaccount/token",
			],
			"cat /var/run/secrets/kubernetes.io/serviceaccount/token",
		],
		[["kubectl", "cp", "pod:run/secrets", "out"], "pod:run/secrets"],
	])("is not where a pod keeps its token: %j", (call, word) => {
		expect(notAsked(call)?.why).toBe(
			`its command gives kubectl ${word}, which ${HANDS_BACK}`,
		);
	});

	it.each([
		[["kubectl", "config", "view", "--minify"]],
		[["kubectl", "apply", "-f", "x.yaml", "-o", "name"]],
		[["kubectl", "delete", "-f", "x.yaml", "--output=name"]],
		[["kubectl", "apply", "-f", "x.yaml"]],
		[["kubectl", "get", "pods", "-o", "yaml"]],
		[["kubectl", "exec", "pod", "--", "ls", "run"]],
	])("is what stays: %j is let by", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});
});
