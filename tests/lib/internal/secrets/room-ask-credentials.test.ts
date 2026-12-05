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
		// HBZALA's row on the round on #2777: what a key opens.
		[
			["gcloud", "kms", "decrypt", "--key=k", "--ciphertext-file=c"],
			"gcloud kms run decrypt",
		],
		[
			["gcloud", "kms", "asymmetric-decrypt", "--key=k", "--version=1"],
			"gcloud kms run asymmetric-decrypt",
		],
		[
			["gcloud", "beta", "kms", "raw-decrypt", "--key=k"],
			"gcloud kms run raw-decrypt",
		],
		[
			["gcloud", "kms", "asymmetric-sign", "--key=k", "--version=1"],
			"gcloud kms run asymmetric-sign",
		],
		[["gcloud", "kms", "mac-sign", "--key=k"], "gcloud kms run mac-sign"],
		// The round on #2781, C: held whatever it prints.
		[
			["gcloud", "kms", "decapsulate", "--key=k", "--ciphertext-file=c"],
			"gcloud kms run decapsulate",
		],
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
		[["gcloud", "kms", "encrypt", "--key=k", "--plaintext-file=-"]],
		[["gcloud", "kms", "keys", "list", "--keyring=r", "--location=global"]],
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

// HBZALA's ruling of 4 December: the write `gh ssh-key add` makes,
// which is on no list, was let by where `gh api` made it.
describe("a key or an address put on Joel's own account", () => {
	it.each([
		[["gh", "api", "user/keys", "-f", "key=ssh-ed25519 AAAA"], "-f"],
		[["gh", "api", "-X", "POST", "user/keys"], "-X"],
		[["gh", "api", "--method=DELETE", "user/keys/12"], "--method"],
		[["gh", "api", "user/keys?per_page=1", "--input=key.json"], "--input"],
		[["gh", "api", "user/gpg_keys", "-F", "armored_public_key=@k"], "-F"],
		[["gh", "api", "user/ssh_signing_keys", "--field=key=x"], "--field"],
		[
			["gh", "api", "user/emails", "--raw-field=emails[]=x@example.com"],
			"--raw-field",
		],
	])("is refused where %j writes one", (call, option) => {
		expect(notAsked(call)?.why).toBe(
			`its command gives gh api ${call.find((word) => word.startsWith("user/"))} with ${option}, which ${HANDS_BACK}`,
		);
	});

	it.each([
		[["gh", "api", "https://api.github.com/user/keys", "-f", "key=x"]],
		[["gh", "api", "user//keys", "-f", "key=x"]],
		[["gh", "api", "user/%6beys", "-f", "key=x"]],
		[["gh", "api", "USER/KEYS", "-f", "key=x"]],
		[["gh", "api", "-f", "key=x", "user/keys"]],
		// HBZALA's probe of #2799: a space, a tab or a backslash.
		[["gh", "api", " user/keys", "-f", "key=x"]],
		[["gh", "api", "user/keys\t", "-f", "key=x"]],
		[["gh", "api", "user/keys\\", "-f", "key=x"]],
		[["gh", "api", "%20user\\keys", "-f", "key=x"]],
	])("is refused however the address is written: %j", (call) => {
		expect(notAsked(call)?.why).toContain(HANDS_BACK);
	});

	it.each([
		[["gh", "api", "user/keys"]],
		[["gh", "api", "user/keys", "--paginate", "--jq=.[].title"]],
		[["gh", "api", "user/emails"]],
		// Another's keys, which anyone may read, and a repo's own.
		[["gh", "api", "users/octocat/keys"]],
		[["gh", "api", "repos/o/r/keys", "-f", "key=ssh-ed25519 AAAA"]],
		[["gh", "api", "repos/o/r/issues", "-f", "title=user/keys"]],
	])("is let by where %j only lists them, or names none", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	it.each([
		[
			[
				"gh",
				"api",
				"-X",
				"POST",
				"repos/o/r/actions/runners/registration-token",
			],
		],
		[["gh", "api", "--method=POST", "orgs/o/actions/runners/remove-token"]],
		[
			[
				"gh",
				"api",
				"repos/o/r/actions/runners/generate-jitconfig",
				"-f",
				"name=x",
			],
		],
		[["gh", "api", "repos/o/r/actions/runners/registration-token"]],
	])("is refused where %j asks for a token that registers a runner", (call) => {
		expect(notAsked(call)?.why).toContain("/actions/runners/");
		expect(notAsked(call)?.why).toContain(`, which ${HANDS_BACK}`);
	});

	// The round on #2799, A: a `..` written by its numbers would lead
	// an address past what a row holds it to, wherever a server
	// resolves one.
	it.each([
		[["gh", "api", "user/x/%2e%2e/keys", "-f", "key=x"], "user/x/%2e%2e/keys"],
		[["gh", "api", "user/x/%2E%2e/keys", "-f", "key=x"], "user/x/%2E%2e/keys"],
		[["gh", "api", "user/x/.%2e/keys", "-f", "key=x"], "user/x/.%2e/keys"],
		[["gh", "api", "user/x%2f..%2fkeys", "-f", "key=x"], "user/x%2f..%2fkeys"],
		[
			[
				"gh",
				"api",
				"-X",
				"POST",
				"repos/o/r/actions/runners/x/%2e%2e/registration-token",
			],
			"repos/o/r/actions/runners/x/%2e%2e/registration-token",
		],
		[["gh", "api", "repos/o/r/%2e%2e"], "repos/o/r/%2e%2e"],
	])("is refused where %j goes through a folder above", (call, word) => {
		expect(notAsked(call)?.why).toContain(
			`its command names a path outside its own folder (${word})`,
		);
	});

	it.each([
		[["gh", "api", "repos/o/r/contents/a%2eb"]],
		[["gh", "api", "repos/o/r/compare/v1...v2"]],
		[["gh", "api", "search/code?q=%2e%2ecfg"]],
	])("is let by where %j holds dots that are no folder above", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	it("lets a room list a repo's runners", () => {
		expect(
			notAsked(["gh", "api", "repos/o/r/actions/runners"]),
		).toBeUndefined();
	});
});

describe("a cluster's secret", () => {
	const reads = (verb: string, word: string, how = "") =>
		`its command has kubectl ${verb} a secret of the cluster's (${word})${how}, which ${HANDS_BACK}; a room's ask may create or delete one, or get one with no output option, and has kubectl print no value of one`;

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
		// The last round on #2777: a label may hold a value an earlier
		// ask copied there.
		[["kubectl", "get", "secret", "x", "-L", "k"], "get", "secret", "-L"],
		[
			["kubectl", "get", "secrets", "--label-columns=k"],
			"get",
			"secrets",
			"--label-columns",
		],
		[
			["kubectl", "get", "secrets", "--show-labels"],
			"get",
			"secrets",
			"--show-labels",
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

	// The round on #2777: past `--` the words are a program's in the
	// cluster only for a verb that hands them on, and `--` after an
	// option that takes a value is that value.
	it.each([
		[["kubectl", "get", "-o", "yaml", "--", "secret", "x"], "get", " with -o"],
		[["kubectl", "describe", "--", "secret", "x"], "describe", ""],
		[["kubectl", "patch", "--patch={}", "--", "secret", "x"], "patch", ""],
		// The last round on #2777, C: the `--` is `-c`'s value, so
		// nothing stands past the options' end for exec to hand on.
		[["kubectl", "exec", "-c", "--", "secret", "x"], "exec", ""],
	])("is not read where %j names it past --", (call, verb, how) => {
		expect(notAsked(call)?.why).toBe(reads(verb, "secret", how));
	});

	// The same round, B: one reading that hands its words on doesn't
	// shelter another that works on them.
	it("is not read where only one reading of its first word hands the words on", () => {
		const why = notAsked([
			"kubectl",
			"-n",
			"exec",
			"get",
			"-o",
			"yaml",
			"--",
			"secret",
			"x",
		])?.why;

		expect(why).toContain("a secret of the cluster's (secret)");
	});

	it("is not read where -- is an option's value and not the end of them", () => {
		const why = notAsked([
			"kubectl",
			"get",
			"-n",
			"--",
			"secrets",
			"-o",
			"yaml",
		])?.why;

		expect(why).toBe(reads("get", "secrets", " with -o"));
	});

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
		[["kubectl", "get", "pods,secrets", "-A", "--no-headers"]],
		[["kubectl", "get", "pods", "--show-labels", "-L", "app"]],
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
		[["kubectl", "run", "x", "--image=busybox", "--", "echo", "secret"]],
		[["kubectl", "get", "secret", "--", "x"]],
	])("is made, removed or listed, and %j is let by", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});

	// The round on #2781, A: made with an output option it prints what
	// the room itself gave, and nothing of Joel's is read into one.
	it("is made and printed from what the room itself wrote", () => {
		expect(
			notAsked([
				"kubectl",
				"create",
				"secret",
				"generic",
				"x",
				"--from-literal=k=v",
				"--output=yaml",
			]),
		).toBeUndefined();
	});

	it.each([
		[["kubectl", "create", "secret", "generic", "x", "--from-file=k=/p"]],
		[["kubectl", "create", "secret", "generic", "x", "--from-env-file=e"]],
		[["kubectl", "create", "secret", "tls", "x", "--cert=c", "--key=k"]],
		[["kubectl", "create", "configmap", "x", "--from-file=/p"]],
	])("is made from no file at home: %j", (call) => {
		expect(notAsked(call)?.why).toContain(
			"isn't among the options a room may write for kubectl",
		);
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
		// The round on #2777, B: its annotations, the last applied
		// among them, which holds a secret's values.
		[["kubectl", "annotate", "-f", "x.yaml", "--list"], "-f", "--list"],
	])(
		"is not a file's object whole from the verb that wrote it: %j",
		(call, file, option) => {
			expect(notAsked(call)?.why).toBe(
				`its command gives kubectl ${file} with ${option}, which ${READS_UNSAID}; what a file names is printed by its name alone (--output=name)`,
			);
		},
	);

	it("is not a file's object's last applied settings", () => {
		expect(
			notAsked(["kubectl", "apply", "view-last-applied", "-f", "x.yaml"])?.why,
		).toBe(
			`its command gives kubectl apply view-last-applied -f, which ${READS_UNSAID}`,
		);
	});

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
		// The round on #2777, A: read as a path is.
		[
			["kubectl", "exec", "pod", "--", "cat", "var/run//secrets/x"],
			"var/run//secrets/x",
		],
		[
			["kubectl", "exec", "pod", "--", "ls", "var/run/./secrets"],
			"var/run/./secrets",
		],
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
		[["kubectl", "apply", "view-last-applied", "deployment/x"]],
		[["kubectl", "annotate", "pods", "x", "--list"]],
		[["kubectl", "get", "pods", "-o", "yaml"]],
		[["kubectl", "exec", "pod", "--", "ls", "run"]],
	])("is what stays: %j is let by", (call) => {
		expect(notAsked(call)).toBeUndefined();
	});
});
