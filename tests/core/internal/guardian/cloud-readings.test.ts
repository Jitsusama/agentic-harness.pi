import { describe, expect, it } from "vitest";
import {
	actsOnMoreThanItsWords,
	type CloudReading,
	cloudReadings,
	MOST_READINGS,
	namedOnce,
	namesTwice,
	readingParts,
} from "../../../../lib/core/internal/guardian/cloud-readings.ts";

/** The readings of `call`, whole. */
function read(call: string): readonly CloudReading[] {
	const found = cloudReadings(call.split(" "));
	if ("tooMany" in found) throw new Error(`${call} is past reading`);
	return found.readings;
}

/** The readings of `call`, each as one line, in the order made. */
function readings(call: string): string[] {
	return read(call).map((reading) => reading.words.join(" "));
}

describe("a call with no flag of unknown arity", () => {
	it("reads one way, as written", () => {
		expect(readings("gcloud compute instances list")).toEqual([
			"gcloud compute instances list",
		]);
		expect(readings("kubectl get pods --watch=true")).toEqual([
			"kubectl get pods --watch=true",
		]);
	});

	it("has a flag that always holds a value written with it", () => {
		expect(
			readings("gcloud --project p compute instances list --format json"),
		).toEqual(["gcloud --project=p compute instances list --format=json"]);
		expect(readings("kubectl -n kube-system get pods -o wide")).toEqual([
			"kubectl -n=kube-system get pods -o=wide",
		]);
	});

	it("has a short one's value written with it where the two were run together", () => {
		expect(readings("kubectl -nstaging get pods -ojson")).toEqual([
			"kubectl -n=staging get pods -o=json",
		]);
		expect(readings("kubectl get pods -o=json")).toEqual([
			"kubectl get pods -o=json",
		]);
	});

	it("gives such a flag the word after it whatever the word is", () => {
		expect(readings("kubectl --context --namespace get pods")).toEqual([
			"kubectl --context=--namespace get pods",
		]);
		expect(readings("kubectl get pods --context")).toEqual([
			"kubectl get pods --context",
		]);
	});

	it("moves a flag known to stand alone past the words after it", () => {
		expect(readings("kubectl exec -it pod -- sh")).toEqual([
			"kubectl exec pod -it -- sh",
		]);
		expect(readings("kubectl delete ns x --force --context=dev")).toEqual([
			"kubectl delete ns x --context=dev --force",
		]);
	});

	it("knows gsutil's and bq's own flags only before the command", () => {
		expect(readings("gsutil -m -q rm gs://b")).toEqual([
			"gsutil rm gs://b -m -q",
		]);
		expect(readings("bq --headless -q ls")).toEqual(["bq ls --headless -q"]);
		// Past the command `-m` may be a flag of the command's that holds.
		expect(readings("gsutil notification create -m k:v gs://b")).toHaveLength(
			2,
		);
	});
});

describe("a flag of unknown arity with a word after it", () => {
	it("is read both ways: holding the word, and standing alone at the end", () => {
		expect(readings("kubectl --match-server-version delete ns x")).toEqual([
			"kubectl --match-server-version=delete ns x",
			"kubectl delete ns x --match-server-version",
		]);
		expect(readings("gcloud --quiet projects delete p")).toEqual([
			"gcloud --quiet=projects delete p",
			"gcloud projects delete p --quiet",
		]);
	});

	it("doubles the readings with each one, the first holding at every one and the last at none", () => {
		const made = readings("gcloud --a 1 compute --b 2 list");

		expect(made).toHaveLength(4);
		expect(made[0]).toBe("gcloud --a=1 compute --b=2 list");
		expect(made.at(-1)).toBe("gcloud 1 compute 2 list --a --b");
		expect(new Set(made)).toEqual(
			new Set([
				"gcloud --a=1 compute --b=2 list",
				"gcloud 1 compute --b=2 list --a",
				"gcloud --a=1 compute 2 list --b",
				"gcloud 1 compute 2 list --a --b",
			]),
		);
	});

	it("is read one way with nothing after it", () => {
		expect(readings("kubectl get pods --some-flag")).toEqual([
			"kubectl get pods --some-flag",
		]);
	});

	it("holds no flag in gcloud, whose parser gives a flag no word with a dash", () => {
		expect(readings("gcloud compute instances list --quiet --uri")).toEqual([
			"gcloud compute instances list --uri --quiet",
		]);
		expect(
			readings("gcloud compute instances create x --no-address --project=p"),
		).toEqual(["gcloud compute instances create x --project=p --no-address"]);
		// A number is a value to it, dash and all.
		expect(readings("gcloud x --offset -5 list")).toContain(
			"gcloud x --offset=-5 list",
		);
	});

	it("may hold a flag in kubectl and bq, whose parsers give a flag whatever comes next", () => {
		expect(readings("kubectl get pods --some-flag --other")).toEqual([
			"kubectl get pods --some-flag=--other",
			"kubectl get pods --other --some-flag",
		]);
		expect(readings("kubectl delete ns x --cache-dir --context=dev")).toEqual([
			"kubectl delete ns x --cache-dir=--context=dev",
			"kubectl delete ns x --context=dev --cache-dir",
		]);
		expect(readings("bq rm --job_id --project_id=p t")).toContain(
			"bq rm --job_id=--project_id=p t",
		);
	});

	it("is read with the flag it may hold read both ways too", () => {
		// kubectl gives `--cache-dir` the `-n`, and runs `delete ns x`.
		expect(readings("kubectl --cache-dir -n delete ns x")).toEqual([
			"kubectl --cache-dir=-n delete ns x",
			"kubectl -n=delete ns x --cache-dir",
		]);
		// The flag after a swallowed naming flag is one of its own again.
		expect(readings("kubectl --a --context --b delete")).toEqual(
			expect.arrayContaining([
				"kubectl --a=--context --b=delete",
				"kubectl --a=--context delete --b",
				"kubectl --context=--b delete --a",
			]),
		);
	});

	it("is read both ways before a `--`, which it may hold", () => {
		expect(readings("kubectl --some-flag -- --context=dev delete")).toEqual([
			"kubectl --some-flag=-- --context=dev delete",
			"kubectl --some-flag -- --context=dev delete",
		]);
	});

	it("keeps the words past a `--` as they are", () => {
		expect(readings("kubectl exec pod --some-flag v -- ls --all x")).toEqual([
			"kubectl exec pod --some-flag=v -- ls --all x",
			"kubectl exec pod v --some-flag -- ls --all x",
		]);
	});

	it("is read by its own program's flags, not another's", () => {
		// `-n` holds a namespace for kubectl; gsutil's `cp -n` holds nothing.
		expect(readings("gsutil cp -n a b")).toHaveLength(2);
		expect(readings("kubectl -n a get b")).toHaveLength(1);
	});
});

describe("the flags before a reading's command", () => {
	const leads = (call: string) => read(call).map((reading) => reading.lead);

	it("are those that stand before its first word of its own, as the reading writes them", () => {
		expect(leads("gsutil -m -q rm gs://b")).toEqual([["-m", "-q"]]);
		expect(leads("bq --project_id p --headless query x")).toEqual([
			["--project_id=p", "--headless"],
		]);
	});

	it("differ by reading where a flag may hold the command's word", () => {
		expect(leads("gsutil -o rm gs://b")).toEqual([["-o=rm"], ["-o"]]);
	});

	it("are none of the flags past the command", () => {
		expect(leads("gsutil cp -D a b")).toEqual([[], []]);
	});
});

describe("a call past reading", () => {
	it("is one whose flags read more ways than are read", () => {
		const flags = (count: number) =>
			Array.from({ length: count }, (_, n) => `--flag-${n} v`).join(" ");
		const most = Math.log2(MOST_READINGS);

		expect(cloudReadings(`gcloud x ${flags(most + 1)}`.split(" "))).toEqual({
			tooMany: true,
		});
		expect(readings(`gcloud x ${flags(most)}`)).toHaveLength(MOST_READINGS);
	});

	it("is told so without every reading being made first", () => {
		const flags = Array.from({ length: 200 }, (_, n) => `--flag-${n} v`);

		expect(cloudReadings(["kubectl", ...flags])).toEqual({ tooMany: true });
	});
});

describe("whether a reading says where it goes more than once", () => {
	const twice = (reading: string) => namesTwice(reading.split(" "));

	it("is so wherever the flag is said twice, whichever holds a name", () => {
		for (const reading of [
			"kubectl --context=dev --context= delete ns x",
			"kubectl --context= --context=dev delete ns x",
			"gcloud x delete y --project=a --project=b",
			"bq --project_id=a -project_id= rm t",
		]) {
			expect(twice(reading), reading).toBe(true);
		}
	});

	it("isn't for a flag said once, past a `--`, or another program's", () => {
		for (const reading of [
			"gcloud compute instances list --project=p",
			"kubectl --context=dev exec pod -- --context=dev",
			"kubectl get pods --project=p --project=q",
			"gsutil ls -p=p -p=q",
		]) {
			expect(twice(reading), reading).toBe(false);
		}
	});

	it("is said once by one flag, and by none past a `--`", () => {
		for (const reading of [
			"kubectl --context=dev delete ns x",
			"kubectl --context=dev exec p -- kubectl --context=x get pods",
			"gsutil -p=a -p=b ls",
		]) {
			expect(namesTwice(reading.split(" ")), reading).toBe(false);
		}
	});
});

describe("the one place a reading names", () => {
	const named = (reading: string) => namedOnce(reading.split(" "));

	it("is what its naming flag holds, bq's with one dash or two", () => {
		expect(named("gcloud x delete y --project=a")).toBe("a");
		expect(named("kubectl --context=dev delete ns x")).toBe("dev");
		expect(named("bq -project_id=a rm t")).toBe("a");
		expect(named("bq --project_id=a rm t")).toBe("a");
	});

	it("is none where the flag is said twice, holds nothing, stands past a `--` or isn't the program's", () => {
		for (const reading of [
			"gcloud x delete y --project=a --project=a",
			"gcloud x delete y --project=a --project=",
			"gcloud x delete y --project=",
			"gcloud x delete y --project",
			"gcloud x delete y -- --project=a",
			"gcloud x delete y --labels=a",
			"kubectl --project=a delete ns x",
			"gsutil -p=a rm gs://b/x",
		]) {
			expect(named(reading), reading).toBeUndefined();
		}
	});
});

describe("a reading's parts", () => {
	it("are its flags, its command, and the words past a `--`, which the command reads on into", () => {
		expect(
			readingParts("kubectl exec -it pod --x=1 -- ls -l".split(" ")),
		).toEqual({
			program: "kubectl",
			flags: ["-it", "--x=1"],
			path: ["exec", "pod", "ls", "-l"],
			after: ["ls", "-l"],
		});
	});
});

describe("a reading that acts on more than its words", () => {
	/** Why any reading of `call` does, the first found. */
	const more = (call: string) =>
		read(call)
			.map((reading) => actsOnMoreThanItsWords(reading, call.split(" ")))
			.find((why) => why !== undefined);

	it("is none of the usual calls", () => {
		for (const call of [
			"gcloud compute instances list --project=p",
			"kubectl get pods --context=dev",
			"kubectl get pods -ojson",
			"kubectl -nstaging get pods -lservice=web",
			"kubectl logs -f pod",
			"bq ls --project_id=p",
			"bq --project_id=p --location=US --format=json --quiet query x",
			"bq --dataset_id=d --job_id=j1 --headless --sync query x",
			"bq query --apilog_off x",
			"gsutil -m cp a b",
			"gsutil -mq cp a b",
			"gsutil ls -l gs://b",
			"gsutil cp -D a b",
			"gsutil logging set on -b gs://l -o prefix gs://b",
		]) {
			expect(more(call), call).toBeUndefined();
		}
	});

	it("is not found in a word that only names such a flag, or past kubectl's `--`", () => {
		expect(
			more("gcloud compute instances describe --flags-file-vm"),
		).toBeUndefined();
		expect(more("kubectl exec pod -- --kubeconfig=k")).toBeUndefined();
	});

	it.each([
		"gcloud compute ssh vm -- ls --configuration=prod",
		"gcloud compute ssh vm -- ls --flags-file=f.yaml",
		"gcloud compute instances list --filter --configuration=prod",
		"gcloud compute instances list --zone -- --filter --flags-file=f.yaml",
	])(
		"is found past a `--` or as a flag's value, where gcloud finds it: %s",
		(call) => {
			expect(more(call)).toContain("for its own wherever it stands");
		},
	);

	it("says what the flag does where the reading holds it among gcloud's flags", () => {
		expect(
			more("gcloud compute instances list --configuration=prod"),
		).toContain("points the call by settings");
		expect(
			more("gcloud compute instances list --zone=z --flags-file=f.yaml"),
		).toContain("reads more flags from a file");
	});

	it("is found in the middle of a word of kubectl's before its `--`, and not past it", () => {
		expect(more("kubectl get pods -l a--kuberc=x")).toContain(
			"holds `--kuberc=`",
		);
		expect(more("kubectl exec pod -- cat a--kuberc=x")).toBeUndefined();
	});

	it.each([
		"gcloud compute instances list --flags-file=f.yaml",
		"gcloud compute instances list --configuration=other",
		"kubectl get pods --kubeconfig=k",
		"kubectl get pods --kuberc=rc",
		"kubectl logs -fs https://example.com pod",
		"kubectl exec -its https://example.com pod",
		"bq --flagfile=f ls",
		"bq --apilog=- ls",
		"bq -apilog - ls",
		"bq --httplib2_debuglevel=1 ls",
		"bq --run_with_pdb ls",
		"bq ls --run_with_pdb",
		"bq --disable_ssl_validation ls",
		"bq --max_rows_per_request=5 ls",
		"gsutil -o Boto:proxy=h ls gs://b",
		"gsutil -D ls gs://b",
		"gsutil -d ls gs://b",
		"gsutil -md ls gs://b",
		"gsutil --debug ls gs://b",
		"gsutil --detailedDebug ls gs://b",
		"gsutil -h x-goog-meta:a cp a gs://b",
		"gsutil -i sa@p.iam.gserviceaccount.com ls",
		"gsutil config -a",
	])("is %s", (call) => {
		expect(more(call)).toBeDefined();
	});
});
