import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	DOOR_HELP,
	doorAsked,
	doorVerdict,
	listedProjects,
	recordedLine,
} from "../../../extensions/production-cloud-guardian/door.ts";
import type { CloudAmbient } from "../../../lib/core/internal/guardian/production-cloud-gate.ts";

let folder = "";
let list = "";

/** A settings file whose production-cloud section lists `projects`. */
const settings = (projects: unknown) =>
	JSON.stringify({ sections: { "production-cloud": { projects } } });

/** A production context's name, as `get-credentials` writes it. */
const PROD_CONTEXT = "gke_acme-prod_us-east1_main";

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "production-cloud-door-"));
	list = join(folder, "config.json");
	// Made-up projects: which are production is the person's to say.
	writeFileSync(list, settings([{ id: "acme-prod", number: 111122223333 }]));
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

/** The door's answer for `call`, its words split at spaces. */
const verdict = (call: string, ambient: CloudAmbient = {}) =>
	doorVerdict(call.split(" "), list, ambient);

/** What stopped `call`, or `run`, or `recorded`. */
function outcome(call: string, ambient: CloudAmbient = {}): string {
	const answer = verdict(call, ambient);
	if (!answer.run) return answer.stop;
	if (answer.handed === true) return "handed";
	return answer.recorded === undefined ? "run" : "recorded";
}

describe("how the door is asked", () => {
	const OWN = ["--list", "/l", "--record", "/r"];

	it("takes its list and record, then the program and its arguments after a `--`", () => {
		expect(doorAsked([...OWN, "--", "kubectl", "get"])).toEqual({
			argv: ["kubectl", "get"],
			list: "/l",
			record: "/r",
		});
		expect(
			doorAsked([...OWN, "--caller", "lane-1", "--", "gcloud", "version"]),
		).toEqual({
			argv: ["gcloud", "version"],
			list: "/l",
			record: "/r",
			caller: "lane-1",
		});
	});

	it("leaves every word after the `--` to the program, its own help and a second `--` too", () => {
		expect(doorAsked([...OWN, "--", "gcloud", "--help"])).toMatchObject({
			argv: ["gcloud", "--help"],
		});
		expect(
			doorAsked([...OWN, "--", "kubectl", "exec", "p", "--", "ls"]),
		).toMatchObject({ argv: ["kubectl", "exec", "p", "--", "ls"] });
		expect(doorAsked([...OWN, "--", "gcloud", "--list", "x"])).toMatchObject({
			argv: ["gcloud", "--list", "x"],
			list: "/l",
		});
	});

	it("says how it is asked on its own --help, where no program is named", () => {
		expect(doorAsked(["--help"])).toEqual({ help: true });
		expect(doorAsked(["-h"])).toEqual({ help: true });
		expect(DOOR_HELP).toContain(
			"node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/pi-cloud-judge.ts",
		);
	});

	it("never answers help for an asking that names a program", () => {
		expect(doorAsked(["--help", "--", "gcloud"])).toHaveProperty("wrong");
		expect(doorAsked([...OWN, "-h", "--", "gcloud"])).toHaveProperty("wrong");
	});

	it("is asked wrongly with no `--`, no program, no list, no record, or an option it doesn't take", () => {
		for (const words of [
			["gcloud", "version"],
			["--list", "/l", "gcloud"],
			[...OWN, "--"],
			[...OWN, "--", ""],
			["--", "gcloud", "version"],
			["--list", "/l", "--", "gcloud"],
			["--record", "/r", "--", "gcloud"],
			["--list", "--", "gcloud"],
			["--list", "", "--record", "/r", "--", "gcloud"],
			["--list", "/a", "--list", "/b", "--record", "/r", "--", "gcloud"],
			[...OWN, "--keeps", "/x", "--", "gcloud"],
			[...OWN, "--caller", "two words", "--", "gcloud"],
			[...OWN, "--caller", 'a","refused":"', "--", "gcloud"],
		]) {
			expect(doorAsked(words), words.join(" ")).toHaveProperty("wrong");
		}
	});

	it("says a wrong asking in words of its own, never a word it was given", () => {
		const asked = doorAsked([...OWN, "--bad\nword", "x", "--", "gcloud"]);
		expect(asked).toEqual({
			wrong: "a word before the `--` is no option of it",
		});
	});
});

describe("the list the door judges by", () => {
	it("is the settings' projects when the file reads whole", () => {
		expect(listedProjects(list)).toEqual({
			projects: [{ id: "acme-prod", number: "111122223333" }],
		});
	});

	it.each([
		["a file that isn't there", undefined, "ENOENT"],
		["a half-saved file", '{"sections":', "it isn't JSON"],
		["a file that isn't a record", "[]", "it names no project"],
		["no section", JSON.stringify({ sections: {} }), "it names no project"],
		["a list that isn't one", settings("acme-prod"), "must be a list"],
		[
			"an entry with no id",
			settings([{ id: "acme-prod", number: "1" }, { number: "2" }]),
			"entry 2 has no id",
		],
		[
			"a number that isn't one",
			settings([{ id: "acme-prod", number: { a: 1 } }]),
			"acme-prod's number",
		],
		[
			"an entry with no number",
			settings([{ id: "acme-prod" }]),
			"acme-prod has no project number in digits",
		],
		[
			"a number that isn't digits",
			settings([{ id: "acme-prod", number: "abc" }]),
			"acme-prod has no project number in digits",
		],
		[
			"an empty number",
			settings([{ id: "acme-prod", number: "" }]),
			"acme-prod has no project number in digits",
		],
		["an empty list", settings([]), "it names no project"],
	])("can't be judged by with %s", (_what, text, why) => {
		if (text === undefined) rmSync(list);
		else writeFileSync(list, text);
		const read = listedProjects(list);
		if (!("unread" in read)) throw new Error("it read");
		expect(read.unread).toContain(why);
	});

	it("passes nothing when it can't be read whole, a read included", () => {
		writeFileSync(list, settings([]));
		const answer = verdict("gcloud compute instances list --project other");
		expect(answer).toMatchObject({ run: false, refused: false, stop: "list" });
		if (answer.run) throw new Error("run");
		expect(answer.why).toContain(list);
		expect(answer.why).toContain("it names no project");
	});
});

describe("the door's answer", () => {
	it("runs a read, and a change that names a project outside production", () => {
		expect(
			verdict("gcloud compute instances list --project acme-prod"),
		).toEqual({ run: true });
		expect(verdict("gcloud compute instances list")).toEqual({ run: true });
		expect(verdict("kubectl get pods")).toEqual({ run: true });
		expect(
			verdict("gcloud compute instances delete x --project other"),
		).toEqual({ run: true });
		expect(verdict("kubectl --context dev delete ns x")).toEqual({ run: true });
	});

	it("runs a production change that isn't grave, with what to record", () => {
		const answer = verdict("gcloud compute ssh h --project acme-prod");
		expect(answer).toMatchObject({ run: true });
		if (!answer.run || answer.recorded === undefined) throw new Error("unrun");
		expect(recordedLine(answer.recorded, answer.call ?? "")).toBe(
			"Recorded: a change in production cloud project acme-prod (gcloud compute ssh h).",
		);
	});

	it("refuses a delete, or a change to access or keys, in production", () => {
		for (const call of [
			"gcloud compute instances delete x --project acme-prod",
			"gcloud projects add-iam-policy-binding acme-prod --project acme-prod --member user:a@b.c --role roles/owner",
			`kubectl --context ${PROD_CONTEXT} delete ns x`,
			"gcloud compute instances delete x --project 111122223333",
			"gcloud compute instances delete x --project=other --project=acme-prod",
		]) {
			const answer = verdict(call);
			expect(answer, call).toMatchObject({
				run: false,
				refused: true,
				stop: "grave",
				projects: ["acme-prod"],
			});
			if (answer.run) throw new Error("run");
			expect(answer.why).toMatch(/^Not run: this deletes/);
			expect(answer.why).toContain("acme-prod");
			expect(answer.why).toContain("nobody can approve it here");
			expect(answer.why, "what the stop gives the person").toContain(
				"so that nothing there is deleted, and no access or key changed, under their sign-in without their yes",
			);
			expect(answer.why, "a door that takes no grant").toContain(
				"No grant is taken for this call at this door.",
			);
			expect(answer.why, "no hand-back").not.toContain(
				"the person runs it themselves",
			);
		}
	});

	it("refuses a call that replaces the sign-in, whatever project it names", () => {
		const answer = verdict("gcloud auth login");
		expect(answer).toMatchObject({
			run: false,
			refused: true,
			stop: "sign-in",
		});
		if (answer.run) throw new Error("run");
		expect(answer.why).toContain(
			"every caller of this door shares the one sign-in",
		);
	});

	it("runs a call that prints a token to its caller, as curl, docker and kubectl's plugin ask, and has it recorded", () => {
		for (const [call, kept] of [
			["gcloud auth print-access-token", "gcloud auth print-access-token"],
			["gcloud auth print-identity-token", "gcloud auth print-identity-token"],
			[
				"gcloud config config-helper --format=json",
				"gcloud config config-helper",
			],
			["gcloud auth docker-helper get", "gcloud auth docker-helper get"],
		] as const) {
			expect(verdict(call), call).toEqual({
				run: true,
				handed: true,
				call: kept,
			});
		}
	});

	it("reads docker's credential helper as the gcloud call it runs", () => {
		expect(verdict("docker-credential-gcloud get")).toEqual({
			run: true,
			handed: true,
			call: "gcloud auth docker-helper get",
		});
		expect(outcome("/nix/store/x-sdk/bin/docker-credential-gcloud list")).toBe(
			"handed",
		);
		expect(
			outcome("docker-credential-gcloud get --no-log-http-redact-token"),
		).toBe("sign-in");
		expect(outcome("docker-credential-gcloud get --flags-file f.yaml")).toBe(
			"words",
		);
	});

	it("never says a flag's value in what it recorded", () => {
		const answer = verdict(
			"gcloud run services update svc --project acme-prod --set-env-vars TOKEN=hunter2",
		);
		if (!answer.run || answer.recorded === undefined) throw new Error("unrun");
		expect(recordedLine(answer.recorded, answer.call ?? "")).not.toContain(
			"hunter2",
		);
	});

	it("judges only the programs it knows", () => {
		for (const call of [
			"python3 tidy.py",
			"gcloud.py auth login",
			".gcloud-wrapped compute instances list",
			"kubectl1.30 get pods",
			"helm list",
		]) {
			expect(verdict(call), call).toMatchObject({
				run: false,
				refused: false,
				stop: "program",
			});
		}
		expect(outcome("/nix/store/x-sdk/bin/gcloud projects list")).toBe("run");
		expect(outcome("bq ls")).toBe("run");
		expect(outcome("gsutil ls gs://b")).toBe("run");
	});
});

describe("a call whose words read more than one way", () => {
	it("is refused when a flag that may stand alone hides a production delete", () => {
		for (const call of [
			`kubectl --match-server-version delete ns x --context ${PROD_CONTEXT}`,
			`kubectl --disable-compression delete ns x --context=${PROD_CONTEXT}`,
			"gcloud projects --no-log-http delete acme-prod --project acme-prod",
			"gcloud compute instances --some-flag delete x --project acme-prod",
			"bq --debug_mode rm -f -t acme-prod:ds.t --project_id acme-prod",
		]) {
			expect(outcome(call), call).toBe("grave");
		}
	});

	it("is refused when a flag's value shows it a read the program never runs", () => {
		expect(outcome("gcloud auth --project list login")).toBe("sign-in");
		expect(outcome("gcloud auth --some-flag list login")).toBe("sign-in");
		expect(outcome("gcloud auth --some-flag list print-access-token")).toBe(
			"handed",
		);
	});

	it("records a token printed where another reading of its flags shows a plain read", () => {
		expect(outcome("gcloud --foo auth print-access-token")).toBe("handed");
	});

	it("records a token printed where another reading shows a change in production", () => {
		const prod = { gcloudProject: "acme-prod" };

		expect(outcome("gcloud --foo auth print-access-token", prod)).toBe(
			"handed",
		);
	});

	it("runs a token print whose flag stands between the group and the verb", () => {
		expect(outcome("gcloud auth --quiet print-access-token")).toBe("handed");
		expect(
			outcome("gcloud auth application-default --quiet print-access-token"),
		).toBe("handed");
		expect(outcome("gcloud auth --quiet login")).toBe("sign-in");
	});

	it("runs a change to a service named as the proxy command is", () => {
		expect(outcome("gcloud run deploy proxy --image=i")).toBe("run");
	});

	it("records a production call whose read word stands deeper than any command's verb", () => {
		expect(
			outcome("gcloud iam service-accounts keys list --project=acme-prod"),
		).toBe("run");
		expect(
			outcome("gcloud compute one two three four list --project=acme-prod"),
		).toBe("recorded");
	});

	it("records a production change that one reading shows a read", () => {
		const answer = verdict(
			"gcloud logging --quiet write list hello --project=acme-prod",
		);
		if (!answer.run) throw new Error("unrun");
		expect(answer.recorded?.projects).toEqual(["acme-prod"]);
		expect(answer.call).toBe("gcloud logging write list hello");
	});

	it("says that is one way its words read, and how to write the other", () => {
		const answer = verdict(
			"gcloud compute instances --some-flag delete list --project acme-prod",
		);
		if (answer.run) throw new Error("run");
		expect(answer.stop).toBe("grave");
		expect(answer.why).toContain(
			"That is one way its words read: where a word after a flag is the flag's value, write it as --flag=value.",
		);
		expect(
			outcome(
				"gcloud compute instances --some-flag=delete list --project acme-prod",
			),
		).toBe("run");
	});

	it("says no such thing where every reading agrees", () => {
		const answer = verdict(
			"gcloud compute instances delete x --some-flag y --project acme-prod",
		);
		if (answer.run) throw new Error("run");
		expect(answer.why).not.toContain("one way its words read");
	});

	it("runs a read whose flags hold the usual values, as written", () => {
		for (const call of [
			"gcloud compute instances list --project acme-prod --format json --filter name:x --limit 5",
			`kubectl --context ${PROD_CONTEXT} -n kube-system get pods -o wide -l app=x`,
			"kubectl -v 6 get pods",
			"kubectl logs pod --since 1h --tail 20",
		]) {
			expect(outcome(call), call).toBe("run");
		}
	});

	it("isn't read at all where its flags read more ways than a door reads", () => {
		const flags = Array.from({ length: 9 }, (_, n) => `--flag-${n} v`);
		const answer = verdict(
			`gcloud compute instances list --project other ${flags.join(" ")}`,
		);
		expect(answer).toMatchObject({ run: false, refused: false, stop: "words" });
		if (answer.run) throw new Error("run");
		expect(answer.why).toContain("more than 256 ways");
		expect(
			outcome(
				`gcloud compute instances list --project other ${flags.slice(1).join(" ")}`,
			),
		).toBe("run");
	});

	it("answers for the reading kubectl takes when a flag swallows the flag after it", () => {
		// kubectl gives `--cache-dir` the `-n`, and runs what follows.
		expect(
			outcome(`kubectl --cache-dir -n delete ns x --context=${PROD_CONTEXT}`),
		).toBe("grave");
		expect(outcome("kubectl --cache-dir -n edit deploy x --context=dev")).toBe(
			"sign-in",
		);
		expect(
			outcome("kubectl --cache-dir -n config view --raw --context=dev"),
		).toBe("sign-in");
		expect(
			outcome(
				"kubectl --cache-dir --context --match-server-version delete --filename=x.yaml",
				{ kubeContext: PROD_CONTEXT },
			),
		).toBe("grave");
	});

	it("refuses a write of kubectl's preferences whatever context it names, and runs a look unrecorded", () => {
		// The file is on the machine and in no cluster: every later call
		// of the one sign-in reads it, so the context says nothing.
		const set = "kuberc set --section defaults --command get";
		expect(outcome(`kubectl ${set} --option server=https://x.test`)).toBe(
			"sign-in",
		);
		expect(outcome(`kubectl --context dev ${set}`)).toBe("sign-in");
		expect(outcome(`kubectl --context=${PROD_CONTEXT} ${set}`)).toBe("sign-in");
		expect(outcome("kubectl kuberc --overwrite view set --section x")).toBe(
			"sign-in",
		);
		expect(outcome("kubectl kuberc view", { kubeContext: PROD_CONTEXT })).toBe(
			"run",
		);
	});

	it("refuses an output kubectl reads from a file whatever context it names, and runs one in the call's own words", () => {
		// The file is on the machine and in no cluster, so the context
		// says nothing of what the keeper would read and print.
		const read = "get ns -o go-template-file=/etc/passwd";
		expect(outcome(`kubectl ${read}`)).toBe("sign-in");
		expect(outcome(`kubectl --context dev ${read}`)).toBe("sign-in");
		expect(outcome(`kubectl --context=${PROD_CONTEXT} ${read}`)).toBe(
			"sign-in",
		);
		expect(
			outcome("kubectl get ns -o jsonpath={.items}", {
				kubeContext: PROD_CONTEXT,
			}),
		).toBe("run");
	});

	it("takes no flag to stand alone on the session guard's word", () => {
		expect(outcome("gcloud --user-output-enabled true auth login")).toBe(
			"sign-in",
		);
		expect(
			outcome("gcloud --log-http true config set proxy/address 10.0.0.1"),
		).toBe("sign-in");
	});

	it("runs the usual spellings of kubectl's short flags", () => {
		for (const call of [
			"kubectl get pods -ojson",
			"kubectl -nstaging get pods",
			"kubectl get pods -A --watch --show-labels -o wide",
			"kubectl logs -f pod --context=dev",
		]) {
			expect(outcome(call), call).toBe("run");
		}
	});
});

describe("a change that says where it goes more than once", () => {
	it.each([
		"kubectl --context=dev --context= delete ns x",
		"kubectl --context dev --context  delete ns x",
		"kubectl --context= --context=dev delete ns x",
		"gcloud compute instances delete x --project=other --project=",
		"bq --project_id=other --project_id= rm -f -t ds.t",
	])("isn't run, since the program takes the last: %s", (call) => {
		const answer = verdict(call);
		expect(answer).toMatchObject({ run: false, refused: false, stop: "words" });
		if (answer.run) throw new Error("run");
		expect(answer.why).toContain("more than once");
	});

	it("is refused as grave where the last holds nothing and the tools point at production", () => {
		expect(
			outcome("kubectl --context=dev --context= delete ns x", {
				kubeContext: PROD_CONTEXT,
			}),
		).toBe("grave");
		expect(
			outcome("gcloud compute instances delete x --project=other --project=", {
				gcloudProject: "acme-prod",
			}),
		).toBe("grave");
	});

	it("is still run as a read", () => {
		expect(outcome("kubectl --context=a --context=b get pods")).toBe("run");
	});
});

describe("a grave call a caller spells another way", () => {
	it.each([
		`kubectl --context=${PROD_CONTEXT} patch ClusterRoleBinding cluster-admin --type=json`,
		`kubectl --context=${PROD_CONTEXT} patch clusterrolebindings.rbac.authorization.k8s.io x --type=json`,
		`kubectl --context=${PROD_CONTEXT} get Secret x -o yaml`,
		`kubectl --context=${PROD_CONTEXT} create token deployer`,
		`kubectl --context=${PROD_CONTEXT} certificate approve csr-1`,
		"bq --project_id=acme-prod query --nouse_legacy_sql DROP/**/TABLE ds.t",
		"bq --project_id=acme-prod query DROP MATERIALIZED VIEW ds.v",
		"bq --project_id=acme-prod query EXECUTE IMMEDIATE x",
		"bq --project_id=acme-prod query GRANT `roles/bigquery.dataViewer` ON SCHEMA ds TO 'user:a@b.c'",
		"gcloud firestore bulk-delete --collection-ids=users --project=acme-prod",
		"kubectl --match-server-version delete pod a --context=gke_acme-prod_us_c",
		"bq --project_id=acme-prod query DELETE `ds.a--b` WHERE true",
		"gcloud billing projects unlink acme-prod --project=acme-prod",
		"gcloud compute instance-groups managed delete-instances search-api --instances=a --project=acme-prod",
		"gsutil hmac create -p acme-prod sa@acme-prod.iam.gserviceaccount.com",
		"gsutil -m rm -r gs://acme-prod.appspot.com/x",
		"gcloud storage rm -r gs://acme-prod_tfstate --project=other",
		"gcloud iam service-accounts delete 111122223333-compute@developer.gserviceaccount.com --project=other",
	])("is refused: %s", (call) => {
		expect(outcome(call)).toBe("grave");
	});

	it("records a change a read-like word would have hidden", () => {
		for (const call of [
			"gcloud logging write list hello --project=acme-prod",
			"gcloud dataflow jobs drain job-1 get-x --project=acme-prod",
			"gcloud run services update-traffic search-api --to-latest --project=acme-prod",
			"gsutil mb -pacme-prod gs://x",
			"gcloud run deploy account-delete --image=i --project=acme-prod",
			"gcloud pubsub topics publish nightly-delete --message=x --project=acme-prod",
			"gcloud compute ssh h --project=acme-prod --command 'docker run --cap-drop ALL img'",
		]) {
			expect(outcome(call), call).toBe("recorded");
		}
	});

	it("records a script that says `--cap-drop ALL`, handed over as one word", () => {
		const answer = doorVerdict(
			[
				..."gcloud compute ssh h --project=acme-prod --command".split(" "),
				"docker run --cap-drop ALL img",
			],
			list,
			{},
		);
		if (!answer.run) throw new Error(answer.stop);
		expect(answer.recorded).toBeDefined();
	});

	it("still runs what only looks alike", () => {
		for (const call of [
			"gsutil ls gs://acme-prod-backups",
			// A second project's buckets begin as this one's would.
			"gsutil -m rm -r gs://acme-prod-backups",
			"gsutil rm gs://acme-production/o",
			"kubectl --context=dev patch ClusterRoleBinding x --type=json",
			"bq --project_id=other query SELECT 1",
		]) {
			expect(outcome(call), call).toBe("run");
		}
	});
});

describe("a change that doesn't say where it goes", () => {
	it("runs where the tools point at nothing in production, as the scripts a machine already runs leave it unsaid", () => {
		for (const call of [
			"gcloud compute instances delete x",
			"gcloud compute instances create x --zone z",
			"gcloud storage cp a gs://dev-bucket/a",
			"kubectl delete ns x",
			"kubectl apply -f x.yaml",
			"bq rm -f -t ds.t",
		]) {
			expect(outcome(call), call).toBe("run");
			expect(
				outcome(call, { gcloudProject: "other", kubeContext: "dev" }),
				call,
			).toBe("run");
		}
	});

	it("is recorded where the tools point at production and it isn't grave", () => {
		expect(
			outcome("gcloud compute instances create x --zone z", {
				gcloudProject: "acme-prod",
			}),
		).toBe("recorded");
		expect(
			outcome("kubectl apply -f x.yaml", { kubeContext: PROD_CONTEXT }),
		).toBe("recorded");
	});

	it("is refused as grave where the tools point at production now", () => {
		expect(
			outcome("gcloud compute instances delete x", {
				gcloudProject: "acme-prod",
			}),
		).toBe("grave");
		expect(outcome("kubectl delete ns x", { kubeContext: PROD_CONTEXT })).toBe(
			"grave",
		);
	});

	it.each([
		"kubectl --context= delete ns x",
		"kubectl --context  delete ns x",
		"kubectl delete ns x --cache-dir --context",
		"kubectl delete ns x --ignore-not-found -- --context=dev",
		"kubectl delete ns x --cache-dir --context=dev",
		"gcloud compute instances delete x --project=",
	])("isn't named by a flag that holds nothing or isn't one: %s", (call) => {
		expect(outcome(call)).toBe("run");
		expect(
			outcome(call, { gcloudProject: "acme-prod", kubeContext: PROD_CONTEXT }),
		).toBe("grave");
	});

	it("isn't named by a flag that stands past a `--` in one of its readings, and is judged by where kubectl points", () => {
		expect(
			outcome("kubectl --some-flag -- --context=dev delete ns x", {
				kubeContext: PROD_CONTEXT,
			}),
		).toBe("recorded");
		expect(outcome("kubectl --some-flag -- --context=dev delete ns x")).toBe(
			"run",
		);
	});

	it("needs no name for the tool's own settings or word of itself", () => {
		for (const call of [
			"gcloud config set project other",
			"gcloud config unset compute/zone",
			"kubectl config use-context dev",
			"gcloud version",
			"gcloud --version",
			"gcloud help",
			"gcloud info",
			"gcloud",
			"kubectl",
		]) {
			expect(outcome(call), call).toBe("run");
		}
	});

	it("is still asked of gsutil by where gcloud points, having no flag to name it", () => {
		expect(outcome("gsutil rm gs://b/o")).toBe("run");
		expect(outcome("gsutil rm gs://b/o", { gcloudProject: "acme-prod" })).toBe(
			"grave",
		);
	});
});
