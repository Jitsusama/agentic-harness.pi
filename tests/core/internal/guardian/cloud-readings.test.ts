import { describe, expect, it } from "vitest";
import {
	actsOnMoreThanItsWords,
	cloudReadings,
	MOST_UNSURE_FLAGS,
	namedTarget,
	readingParts,
} from "../../../../lib/core/internal/guardian/cloud-readings.ts";

/** The readings of `call`, each as one line. */
function readings(call: string): string[] {
	const read = cloudReadings(call.split(" "));
	if ("unsure" in read) throw new Error(`${call} is past reading`);
	return read.readings.map((reading) => reading.join(" "));
}

describe("a call with no flag of unknown arity", () => {
	it("reads one way, as written", () => {
		expect(readings("gcloud compute instances list")).toEqual([
			"gcloud compute instances list",
		]);
		expect(readings("gcloud compute instances list --quiet --uri")).toEqual([
			"gcloud compute instances list --quiet --uri",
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

	it("gives such a flag the word after it whatever the word is", () => {
		expect(readings("kubectl --context --namespace get pods")).toEqual([
			"kubectl --context=--namespace get pods",
		]);
		expect(readings("kubectl get pods --context")).toEqual([
			"kubectl get pods --context",
		]);
	});

	it("leaves a flag the gate knows to stand alone where it is", () => {
		expect(readings("gcloud --quiet projects delete p")).toEqual([
			"gcloud --quiet projects delete p",
		]);
		expect(readings("kubectl exec -it pod -- sh")).toEqual([
			"kubectl exec -it pod -- sh",
		]);
	});
});

describe("a flag of unknown arity with a word after it", () => {
	it("is read both ways: holding the word, and standing alone at the end", () => {
		expect(readings("kubectl --match-server-version delete ns x")).toEqual([
			"kubectl --match-server-version=delete ns x",
			"kubectl delete ns x --match-server-version",
		]);
	});

	it("doubles the readings with each one", () => {
		expect(readings("gcloud --a 1 compute --b 2 list")).toEqual([
			"gcloud --a=1 compute --b=2 list",
			"gcloud 1 compute --b=2 list --a",
			"gcloud --a=1 compute 2 list --b",
			"gcloud 1 compute 2 list --a --b",
		]);
	});

	it("is read one way with a flag after it, or nothing", () => {
		expect(readings("kubectl get pods --some-flag --watch")).toEqual([
			"kubectl get pods --watch --some-flag",
		]);
		expect(readings("kubectl get pods --some-flag")).toEqual([
			"kubectl get pods --some-flag",
		]);
	});

	it("is read both ways before the flag that names where the call goes", () => {
		expect(readings("kubectl delete ns x --cache-dir --context=dev")).toEqual([
			"kubectl delete ns x --cache-dir=--context=dev",
			"kubectl delete ns x --context=dev --cache-dir",
		]);
		expect(readings("kubectl delete ns x --cache-dir --context dev")).toEqual([
			"kubectl delete ns x --cache-dir=--context dev",
			"kubectl delete ns x --context=dev --cache-dir",
		]);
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

describe("a call past reading", () => {
	it("is one with more unsure flags than are read", () => {
		const flags = (count: number) =>
			Array.from({ length: count }, (_, n) => `--flag-${n} v`).join(" ");
		expect(
			cloudReadings(`gcloud x ${flags(MOST_UNSURE_FLAGS + 1)}`.split(" ")),
		).toEqual({ unsure: MOST_UNSURE_FLAGS + 1 });
		expect(readings(`gcloud x ${flags(MOST_UNSURE_FLAGS)}`)).toHaveLength(
			2 ** MOST_UNSURE_FLAGS,
		);
	});
});

describe("what a reading names as where it goes", () => {
	const named = (reading: string) => namedTarget(reading.split(" "));

	it("is the value of its program's naming flag", () => {
		expect(named("gcloud compute instances list --project=p")).toBe("p");
		expect(named("kubectl --context=dev get pods")).toBe("dev");
		expect(named("bq --project_id=p ls")).toBe("p");
	});

	it("is nothing for a flag that holds nothing, stands past a `--`, or is another program's", () => {
		expect(named("gcloud compute instances list --project=")).toBeUndefined();
		expect(named("gcloud compute instances list --project")).toBeUndefined();
		expect(named("kubectl exec pod -- --context=dev")).toBeUndefined();
		expect(named("kubectl get pods --project=p")).toBeUndefined();
		expect(named("gsutil ls -p=p")).toBeUndefined();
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
	const more = (reading: string) => actsOnMoreThanItsWords(reading.split(" "));

	it("is none of the usual calls", () => {
		for (const reading of [
			"gcloud compute instances list --project=p",
			"kubectl get pods --context=dev",
			"bq ls --project_id=p",
			"bq query --apilog_off x",
			"gsutil -m cp a b",
			"gsutil ls -l gs://b",
		]) {
			expect(more(reading), reading).toBeUndefined();
		}
	});

	it("is not found in a word that only names such a flag", () => {
		expect(
			more("gcloud compute instances describe --flags-file-vm"),
		).toBeUndefined();
		expect(more("kubectl exec pod -- --kubeconfig=k")).toBeUndefined();
	});
});
