import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { doorVerdict } from "../../../extensions/production-cloud-guardian/door.ts";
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

describe("a call that acts on more than its words", () => {
	it.each([
		"gcloud compute instances delete x --project other --flags-file f.yaml",
		"gcloud compute instances delete x --project other --flags-file=f.yaml",
		"gcloud compute instances list --configuration prod",
		"kubectl get pods --kubeconfig k.yaml",
		"kubectl --kubeconfig=k.yaml get pods",
		"bq ls --flagfile f",
		"bq ls -flagfile=f",
		"bq --bigqueryrc rc ls",
		"bq --apilog - ls",
		"bq --proxy_address 10.0.0.1 ls",
		"bq --credential_file c ls",
		"gsutil -o Boto:proxy=10.0.0.1 ls gs://b",
		"gsutil -D ls gs://b",
		"gsutil -mo Boto:proxy=10.0.0.1 ls gs://b",
		"gsutil -d ls gs://b",
		"gsutil --debug ls gs://b",
		"gsutil --detailedDebug ls gs://b",
		"gsutil config -a",
		"bq --httplib2_debuglevel=1 ls",
		"bq --run_with_pdb ls",
		"kubectl get pods --kuberc rc.yaml",
		"kubectl logs -fs https://example.com pod",
		"bq --project_id=other shell",
	])("isn't run: %s", (call) => {
		expect(verdict(call)).toMatchObject({
			run: false,
			refused: false,
			stop: "words",
		});
	});

	it.each([
		"bq --location --flagfile=/tmp/f ls",
		"bq --project_id=other --location -flagfile=/tmp/f rm -f -t ds.t",
		"bq --format --bigqueryrc=rc ls",
		"gcloud compute instances list --filter --flags-file=f.yaml",
		"kubectl -n --kuberc=rc.yaml get pods",
	])(
		"isn't run where a file of more words stands as a flag's value, since the program finds it there: %s",
		(call) => {
			const answer = verdict(call);
			expect(answer).toMatchObject({ run: false, stop: "words" });
			if (answer.run) throw new Error("run");
			expect(answer.why).toContain("reads more words from the file");
		},
	);

	// The round on the granted list's eleventh mend: gcloud looks for
	// these two in every word before it reads any, so past a `--` each
	// still pointed the call, or added to its words, and the call ran.
	it.each([
		"gcloud compute instances delete -- old-1 --configuration=prod",
		"gcloud compute instances delete -- old-1 --configuration prod",
		"gcloud compute instances delete -- old-1 --flags-file=f.yaml",
		"gcloud compute instances delete -- old-1 --flags-file f.yaml",
		// The round on the thirteenth: a flag before takes the `--`.
		"gcloud compute instances list --zone -- --filter --flags-file=f.yaml",
		"gcloud compute instances list --filter -- --zone --configuration=prod",
		"gcloud auth print-access-token --format -- --zone --flags-file=f",
	])(
		"isn't run where gcloud finds a flag of its own past a `--`: %s",
		(call) => {
			const answer = verdict(call);
			expect(answer).toMatchObject({ run: false, stop: "words" });
			if (answer.run) throw new Error("run");
			expect(answer.why).toContain("for its own wherever it stands");
		},
	);

	it("isn't run where a word holds kubectl's file of more words in its middle, which its builds through 1.35 took", () => {
		const answer = verdict("kubectl get pods -l a--kuberc=x");
		expect(answer).toMatchObject({ run: false, stop: "words" });
		if (answer.run) throw new Error("run");
		expect(answer.why).toContain("write that word without it");
	});

	// The rounds on the twelfth and thirteenth mends: looked for as a
	// file of more words, each was refused lighter than main refused it.
	it.each([
		[
			"grave",
			"gcloud compute instances delete old-1 --project=acme-prod -- --flags-file=f.yaml",
		],
		[
			"grave",
			"gcloud compute instances delete old-1 --project=acme-prod --zone -- --filter --flags-file=f.yaml",
		],
		["grave", `kubectl --context ${PROD_CONTEXT} delete pods -l a--kuberc=x`],
		["sign-in", "gcloud compute ssh vm --project=dev-x -- --flags-file=f.yaml"],
	])(
		"is refused as %s still where such a flag is left to the reading: %s",
		(stop, call) => {
			expect(outcome(call)).toBe(stop);
		},
	);

	it.each([
		"gcloud compute ssh vm --project=dev-x -- ls -l",
		"gcloud compute ssh vm -- app --configuration-dir=x",
		"gcloud compute ssh vm -- app --flags-filex",
		"kubectl --context=dev exec pod -- cat a--kuberc=rc.yaml",
	])(
		"still runs a call whose words past its `--` only look like such a flag: %s",
		(call) => {
			expect(verdict(call)).toMatchObject({ run: true });
		},
	);

	it("still runs a remote command that says such a flag, written as one quoted word, the way out a refusal names", () => {
		const split = verdict(
			"gcloud compute ssh vm -- dotnet build --configuration Release",
		);
		expect(split).toMatchObject({ run: false, stop: "words" });
		if (split.run) throw new Error("run");
		expect(split.why).toContain("write that command as one quoted word");
		const words = [
			..."gcloud compute ssh vm --".split(" "),
			"dotnet build --configuration Release",
		];
		expect(doorVerdict(words, list, {})).toMatchObject({ run: true });
	});

	it("still runs a call that says such a flag's name past its `--`, where it is the command's own word", () => {
		expect(
			outcome("kubectl --context=dev exec pod -- cat --kuberc=rc.yaml"),
		).toBe("run");
	});

	it("isn't run past the words a door reads", () => {
		const words = Array.from({ length: 600 }, () => "x").join(" ");
		expect(outcome(`gcloud compute instances list ${words}`)).toBe("words");
		expect(outcome(`gcloud compute instances list ${"x".repeat(40_000)}`)).toBe(
			"words",
		);
	});

	it("isn't run where its words nest more scripts than a door reads, however they are spelled", () => {
		const shells = `${"sh ".repeat(2000)}-c x`;
		for (const script of [
			`${"sh ".repeat(2000)}-c '${shells}'`,
			`bash -c "${"ev\\al ".repeat(2000)}x"`,
			`${"eval ".repeat(2000)}x`,
		]) {
			const answer = doorVerdict(
				[
					"gcloud",
					"compute",
					"ssh",
					"h",
					"--project=other",
					"--command",
					script,
				],
				list,
				{},
			);
			expect(answer, script.slice(0, 40)).toMatchObject({
				run: false,
				refused: false,
				stop: "words",
			});
			if (answer.run) throw new Error("run");
			expect(answer.why).toContain("scripts within scripts");
		}
	});

	// Two hundred once cost more than a door reads, each opened again
	// by every one before it; each is read once now, so the door says
	// what they run.
	it.each([
		["eval ", (script: string) => script],
		["ev\\al ", (script: string) => `bash -c "${script}"`],
	])(
		"reads what two hundred of %srun, for a word and for a delete",
		(spelled, as) => {
			const behind = (word: string) =>
				doorVerdict(
					[
						"gcloud",
						"compute",
						"ssh",
						"h",
						"--project=other",
						"--command",
						as(`${spelled.repeat(200)}${word}`),
					],
					list,
					{},
				);

			expect(behind("x")).toEqual({ run: true });
			expect(behind("gcloud projects delete acme-prod")).toMatchObject({
				run: false,
				refused: true,
				stop: "grave",
			});
		},
	);

	/** How long `argv` takes to answer, with the answer. */
	const timed = (argv: string[], ambient: CloudAmbient = {}) => {
		const from = performance.now();
		const answer = doorVerdict(argv, list, ambient);
		return { answer, took: performance.now() - from };
	};

	/** Far past what each of these takes, far short of what each once took. */
	const SOON = 5000;

	it.each([
		[
			"a command of one cloud program's name over and over",
			"bq ".repeat(10_900),
		],
		["evals in a row, each reading the rest", "eval ".repeat(6000)],
		[
			"evals a `$'...'` hides from all but the reading as bash",
			`echo $'\\''; ${"eval ".repeat(6000)}x #'`,
		],
	])("isn't run where its script is %s, and says so soon", (_, script) => {
		const { answer, took } = timed([
			"gcloud",
			"compute",
			"ssh",
			"h",
			"--project=other",
			"--command",
			script,
		]);
		expect(answer).toMatchObject({ run: false, stop: "words" });
		expect(took).toBeLessThan(SOON);
	});

	it("answers soon for SQL made of comments, of cloud programs' names, or both", () => {
		const prod = { gcloudProject: "acme-prod" };
		const comments = timed(
			["bq", "--project_id=acme-prod", "query", `DROP${"/**/".repeat(8000)}x`],
			prod,
		);
		expect(comments.answer).toMatchObject({ run: true });
		expect(comments.took).toBeLessThan(SOON);

		const both = timed(
			[
				"bq",
				"--project_id=acme-prod",
				"query",
				...Array.from({ length: 400 }, () => "bq"),
				"#GRANT a ON\n".repeat(2500),
			],
			prod,
		);
		expect(both.answer).toMatchObject({ run: false, stop: "words" });
		expect(both.took).toBeLessThan(SOON);

		const gcloud = timed(
			[
				..."gcloud --project=acme-prod spanner databases execute-sql db".split(
					" ",
				),
				...Array.from({ length: 400 }, () => "gcloud"),
				"#GRANT a ON\n".repeat(2500),
			],
			prod,
		);
		expect(gcloud.answer).toMatchObject({ run: false, stop: "words" });
		expect(gcloud.took).toBeLessThan(SOON);
	});

	it("answers, and soon, for a script that holds more commands than a call takes as arguments", () => {
		const script = `${"eval ".repeat(14)}'${"a;".repeat(16_000)}'`;
		const { answer, took } = timed([
			"gcloud",
			"compute",
			"instances",
			"list",
			`--command=${script}`,
		]);
		expect(answer).toEqual({ run: true });
		expect(took).toBeLessThan(SOON);
	});

	it("answers soon for a kubectl word of dots", () => {
		const { answer, took } = timed(
			["kubectl", "get", `${".".repeat(30_000)}:`, "--a", "v", "--b", "v"],
			{ kubeContext: PROD_CONTEXT },
		);
		expect(answer).toMatchObject({ run: true });
		expect(took).toBeLessThan(SOON);
	});

	it("runs a long plain call whose flags read many ways, nothing nested in it", () => {
		const call = [
			..."gcloud run deploy svc --memory 1Gi --cpu 2 --timeout 60".split(" "),
			..."--port 8080 --concurrency 80 --max-instances 3".split(" "),
			"--set-env-vars",
			`A=${"x".repeat(8000)}`,
			"--project=other",
		];
		expect(doorVerdict(call, list, {})).toEqual({ run: true });
		// In production each reading is a change, read for what it deletes.
		expect(
			doorVerdict([...call.slice(0, -1), "--project=acme-prod"], list, {}),
		).toMatchObject({ run: true, call: "gcloud run deploy svc" });
		// One of gcloud's own verbs in it is where a statement could start.
		const said = call.map((word) =>
			word.startsWith("A=") ? `MODE=create,${word}` : word,
		);
		expect(
			doorVerdict([...said.slice(0, -1), "--project=acme-prod"], list, {}),
		).toMatchObject({ run: true, call: "gcloud run deploy svc" });
	});

	it("runs a long change to production that says `create`, its flags read many ways", () => {
		const call = [
			..."gcloud scheduler jobs create http tick --schedule x".split(" "),
			..."--uri u --http-method POST --time-zone UTC".split(" "),
			..."--attempt-deadline 30s --location l --description d".split(" "),
			"--message-body",
			JSON.stringify({ rows: Array.from({ length: 300 }, () => "create it") }),
			"--project=acme-prod",
		];
		expect(doorVerdict(call, list, {})).toMatchObject({
			run: true,
			call: "gcloud scheduler jobs create http",
		});
	});

	it("runs a query of many lines to production, its flags read many ways", () => {
		const branches = Array.from(
			{ length: 40 },
			(_, i) => `  WHEN a = ${i} THEN 'x' -- which`,
		);
		const call = [
			..."bq query --nouse_legacy_sql --destination_table ds.daily".split(" "),
			..."--replace --max_rows 0 --label job:nightly".split(" "),
			`-- daily\nSELECT CASE\n${branches.join("\n")}\nEND FROM ds.t`,
			"--project_id=acme-prod",
		];
		expect(doorVerdict(call, list, {})).toMatchObject({
			run: true,
			call: "bq query",
		});
	});

	it("runs a long change to production whose body is set out on lines", () => {
		const rows = Array.from({ length: 300 }, () => "delete it");
		const call = [
			..."gcloud scheduler jobs create http tick --schedule x".split(" "),
			..."--uri u --http-method POST --time-zone UTC".split(" "),
			..."--attempt-deadline 30s --location l --description d".split(" "),
			"--message-body",
			JSON.stringify({ rows }, null, 2),
			"--project=acme-prod",
		];
		expect(doorVerdict(call, list, {})).toMatchObject({
			run: true,
			call: "gcloud scheduler jobs create http",
		});
	});

	it("answers soon for kubectl named over and over before one long word", () => {
		const { answer, took } = timed(
			[
				...Array.from({ length: 160 }, () => ["kubectl", "get"]).flat(),
				"x".repeat(30_000),
				...Array.from({ length: 8 }, () => ["--a", "v"]).flat(),
			],
			{ kubeContext: PROD_CONTEXT },
		);
		expect(answer).toMatchObject({ run: false, stop: "words" });
		expect(took).toBeLessThan(SOON);
	});

	it("answers for a subshell that holds more commands than a call takes as arguments", () => {
		const script = `$(${"eval ".repeat(14)}'${"a;".repeat(15_000)}')`;
		const answer = doorVerdict(
			["gcloud", "compute", "instances", "list", `--command=${script}`],
			list,
			{},
		);
		expect(answer).toEqual({ run: true });
	});

	it("keeps a refusal it had found when the reading ran out", () => {
		// Read with `--z junk` a flag and its value this removes a table,
		// which is found at once; read with `junk` the command, its long
		// last word is SQL, read once for each way the other flags read.
		const call = [
			..."bq --project_id=acme-prod --z junk rm ds.t".split(" "),
			..."--a b --c d --e f --g h --i j --k l".split(" "),
			"drop\n".repeat(6000),
		];
		expect(doorVerdict(call, list, {})).toMatchObject({
			run: false,
			refused: true,
			stop: "grave",
		});
		const read = [...call];
		read[4] = "ls";
		const stopped = doorVerdict(read, list, {});
		expect(stopped).toMatchObject({ run: false, stop: "words" });
		if (stopped.run) throw new Error("run");
		expect(stopped.why).toContain("--flag=value");
	});

	it("runs a script of the usual size, a shell and an eval in it", () => {
		expect(
			doorVerdict(
				[
					"gcloud",
					"compute",
					"ssh",
					"h",
					"--project=other",
					"--command",
					"sh -c 'eval uptime' && bash -c 'df -h'",
				],
				list,
				{},
			),
		).toEqual({ run: true });
	});

	it("isn't run by a name that holds more than a path", () => {
		expect(
			doorVerdict(["A=b/gcloud", "projects", "delete", "acme-prod"], list, {}),
		).toMatchObject({ run: false, refused: false, stop: "program" });
		expect(
			doorVerdict(["bin dir/gcloud", "projects", "list"], list, {}),
		).toMatchObject({ run: false, stop: "program" });
	});
});
