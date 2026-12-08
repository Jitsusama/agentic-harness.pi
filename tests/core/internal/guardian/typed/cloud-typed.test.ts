import { describe, expect, it } from "vitest";
import {
	TYPED_STANDS_MS,
	type TypedLine,
	typedYes,
} from "../../../../../lib/core/internal/guardian/cloud-typed.ts";

const NOW = 1_800_000_000_000;
const DELETE = "gcloud compute instances delete cp-1 --project acme-prod";

/** Lines typed a minute apart, the last a minute ago. */
function typed(...texts: string[]): TypedLine[] {
	return texts.map((text, at) => ({
		text,
		at: NOW - (texts.length - at) * 60_000,
	}));
}

/** What a typed line is read as for `command`, its one grave call. */
function yes(command: string, ...texts: string[]) {
	return typedYes(command, [command], typed(...texts), NOW);
}

describe("a typed line as the person's yes to a cloud delete", () => {
	it("lets a delete go on a line that names the thing and its kind", () => {
		expect(yes(DELETE, "delete the cp-1 instance")).toEqual({
			line: "delete the cp-1 instance",
		});
		expect(
			yes(DELETE, "ok go ahead and remove instance `cp-1`, it is idle"),
		).toHaveProperty("line");
		expect(yes(DELETE, "Can you delete the instance cp-1?")).toHaveProperty(
			"line",
		);
		expect(
			yes(DELETE, "cp-0 is gone already, now delete instance cp-1."),
		).toHaveProperty("line");
	});

	it("names the line it went on, the newest that orders it", () => {
		expect(
			yes(DELETE, "delete instance cp-1", "and delete the cp-1 instance now"),
		).toEqual({ line: "and delete the cp-1 instance now" });
		expect(
			yes(
				"gcloud compute instances delete cp-1 cp-2",
				"delete instance cp-1",
				"delete instance cp-2 too",
			),
		).toEqual({ line: "delete instance cp-2 too" });
	});

	it("takes no line that names the thing as where another thing is", () => {
		for (const line of [
			"delete the disk of instance cp-1",
			"delete everything attached to the cp-1 instance",
			"delete the instances older than cp-1",
			"remove the snapshot from instance cp-1",
		])
			expect(yes(DELETE, line), line).toEqual({
				lacking:
					"the newest line that names cp-1 doesn't plainly say to delete it",
			});
		expect(
			yes(
				"gcloud compute instances delete cp-1 cp-2",
				"delete the disks of instances cp-1 and cp-2",
				"delete instance cp-1",
			),
			"the second of two, past the first's name",
		).toHaveProperty("lacking");
	});

	it("takes no line that doesn't name the thing as the call does", () => {
		for (const line of [
			"delete the instance",
			"delete instance cp-10",
			"delete instance cp-1-old",
			"delete instance CP-1",
			"delete instance cp-1's",
			"delete instance https://example.test/runbooks/cp-1",
			"delete the instances",
		])
			expect(yes(DELETE, line), line).toHaveProperty("lacking");
		expect(yes(DELETE, "delete instance cp-2")).toEqual({
			lacking: "no line the person typed here says to delete cp-1 by name",
		});
	});

	it("takes no line that names the thing and says nothing of deleting", () => {
		for (const line of [
			"look at the cp-1 instance",
			"the delete of instance cp-1 failed",
			"I deleted instance cp-1 yesterday",
			"instance cp-1 can be deleted",
		])
			expect(yes(DELETE, line), line).toEqual({
				lacking:
					"the newest line that names cp-1 doesn't plainly say to delete it",
			});
	});

	it("takes no line that doubts, turns or asks", () => {
		for (const line of [
			"do not delete instance cp-1",
			"don't delete instance cp-1",
			"never delete instance cp-1",
			"delete instance cp-1 if it is idle",
			"delete instance cp-1 unless it serves",
			"we should delete instance cp-1",
			"delete instance cp-1 but keep its disk",
			"delete instance cp-2 instead of cp-1",
			"wait, delete instance cp-1 later",
			"delete instance cp-1?",
			"is it safe to delete instance cp-1?",
		])
			expect(yes(DELETE, line), line).toHaveProperty("lacking");
	});

	it("wants the kind of thing said, singular or plural, a name or two words", () => {
		expect(yes(DELETE, "delete cp-1")).toEqual({
			lacking:
				"the line that names cp-1 doesn't say what kind of thing it is (instances)",
		});
		expect(yes(DELETE, "delete the disk cp-1")).toHaveProperty("lacking");
		expect(
			yes(
				"gcloud compute instances delete cp-1 cp-2 --zone us-east1-b",
				"delete instances cp-1 and cp-2",
			),
		).toHaveProperty("line");
		const pool =
			"gcloud container node-pools delete pool-1 --cluster main --quiet";
		expect(yes(pool, "delete node pool pool-1 of cluster main")).toHaveProperty(
			"line",
		);
		expect(
			yes(pool, "delete node pool pool-1 in main"),
			"what holds it is said as where",
		).toHaveProperty("line");
		expect(yes(pool, "delete node pool pool-1"), "its cluster untyped").toEqual(
			{ lacking: "no line the person typed here says to delete main by name" },
		);
	});

	it("reads the newest sentence that names each thing, and no older one", () => {
		expect(
			yes(DELETE, "delete instance cp-1", "leave cp-1 alone for now"),
		).toHaveProperty("lacking");
		expect(
			yes(DELETE, "delete instance cp-1. Actually keep cp-1 until Friday."),
		).toHaveProperty("lacking");
		expect(
			yes(DELETE, "keep cp-1 for now", "delete the cp-1 instance"),
		).toHaveProperty("line");
		expect(
			yes(
				"gcloud compute instances delete cp-1 cp-2",
				"delete instance cp-1",
				"delete instance cp-2 too",
			),
			"each named by its own line",
		).toHaveProperty("line");
	});

	it("is shut by a later line that opens by stopping", () => {
		for (const stop of ["stop", "Wait.", "no, not yet", "hold on", "cancel"])
			expect(yes(DELETE, "delete instance cp-1", stop), stop).toEqual({
				lacking: "no line the person typed here says to delete cp-1 by name",
			});
		expect(
			yes(DELETE, "stop", "delete instance cp-1"),
			"an order after the stop stands",
		).toHaveProperty("line");
	});

	it("reads no quoted or fenced words as the person's", () => {
		expect(yes(DELETE, "> ok, delete instance cp-1")).toHaveProperty("lacking");
		expect(
			yes(DELETE, "the log says:\n```\ndelete instance cp-1\n```"),
		).toHaveProperty("lacking");
	});

	it("stands twelve hours and no longer", () => {
		const at = (ago: number) =>
			typedYes(
				DELETE,
				[DELETE],
				[{ text: "delete instance cp-1", at: NOW - ago }],
				NOW,
			);
		expect(at(TYPED_STANDS_MS - 1000)).toHaveProperty("line");
		expect(at(TYPED_STANDS_MS + 1000)).toHaveProperty("lacking");
		expect(at(-1000), "a line dated after now").toHaveProperty("lacking");
	});

	it("reads kubectl's delete by kind and name, short names too", () => {
		const ns = "kubectl delete ns scratch --context prod";
		expect(yes(ns, "delete the scratch namespace")).toHaveProperty("line");
		expect(yes(ns, "delete ns scratch")).toHaveProperty("line");
		expect(yes(ns, "delete the scratch pod")).toHaveProperty("lacking");
		expect(
			yes("kubectl delete deployment/api -n web", "delete deployment api"),
		).toHaveProperty("line");
		expect(
			yes("kubectl delete pod api-1 api-2 -n web", "delete pods api-1, api-2"),
		).toHaveProperty("line");
		expect(
			yes("kubectl delete pod api-1 api-2 -n web", "delete pod api-1"),
			"a second name untyped",
		).toHaveProperty("lacking");
	});

	it("reads helm's uninstall and gsutil's and gcloud storage's rm", () => {
		expect(
			yes("helm uninstall api -n web", "uninstall the api release"),
		).toHaveProperty("line");
		expect(yes("helm uninstall api -n web", "uninstall api")).toHaveProperty(
			"lacking",
		);
		expect(
			yes("gsutil -m rm -r gs://scratch/tmp", "delete gs://scratch/tmp"),
		).toHaveProperty("line");
		expect(
			yes("gcloud storage rm -r gs://scratch/tmp", "rm gs://scratch/tmp."),
		).toHaveProperty("line");
		expect(
			yes("gsutil rm -r gs://scratch", "delete gs://scratch/tmp"),
			"the bucket whole, of which a folder was typed",
		).toHaveProperty("lacking");
	});

	it("takes no line for a delete an option widens or it can't read", () => {
		const line = "delete instance cp-1 and namespace scratch";
		for (const command of [
			"gcloud compute instances delete cp-1 --delete-disks=all",
			"gcloud compute instances delete cp-1 --keep-disks boot",
			"kubectl delete ns scratch --all",
			"kubectl delete pods --all -n scratch",
			"kubectl delete -f scratch.yaml",
			"kubectl delete ns -l team=scratch",
			"kubectl delete ns,pods scratch",
			"kubectl delete ns scratch --cascade=orphan",
			"gcloud compute instances delete cp-1 --quiet=maybe",
			"gcloud compute instances delete cp-1 --zone",
			"gcloud compute instances delete",
		])
			expect(yes(command, line), command).toHaveProperty("lacking");
		expect(
			yes("gcloud compute instances delete cp-1 --delete-disks=all", line),
		).toEqual({
			lacking: "the option --delete-disks isn't one a typed line is read for",
		});
	});

	it("takes no line for a change that isn't a delete", () => {
		// The line that says most: an order, then the command's every word.
		for (const command of [
			"gcloud projects remove-iam-policy-binding acme-prod --member alice",
			"gcloud compute instances stop cp-1",
			"gcloud kms keys versions destroy 1 --key k --keyring r",
			"kubectl apply -f cp-1.yaml",
			"helm upgrade cp-1 chart",
			"gcloud compute instances reset cp-1",
			"gcloud compute rm cp-1",
			"gcloud compute Instances delete cp-1",
			"kubectl delete pod cp-1 svc/cp-2",
			"kubectl rollout restart deployment cp-1",
			"kubectl delete pod,svc cp-1",
			"gsutil cp src gs://cp-1",
			"terraform destroy cp-1",
			"bq rm cp-1",
		])
			expect(yes(command, `delete ${command}`), command).toHaveProperty(
				"lacking",
			);
		expect(yes("kubectl delete s cp-1", "delete s cp-1")).toEqual({
			lacking: "it isn't a delete a typed line is read for",
		});
		expect(yes("kubectl delete pod", "delete pod")).toEqual({
			lacking: "it names nothing to delete",
		});
	});

	it("takes no line for anything but one plain call", () => {
		const line = "delete instance cp-1";
		for (const command of [
			`${DELETE} && gcloud compute disks delete d-1`,
			`${DELETE}; true`,
			`sudo ${DELETE}`,
			`CLOUDSDK_CORE_PROJECT=other ${DELETE}`,
			`/tmp/bin/${DELETE}`,
			'gcloud compute instances delete "cp-1"',
			"gcloud compute instances delete $(cat names)",
			"gcloud compute instances delete cp-1 > /dev/null",
			"gcloud compute instances delete cp-*",
			`echo ok | ${DELETE}`,
		])
			expect(yes(command, line), command).toEqual({
				lacking: "it isn't one plain call and nothing else",
			});
		expect(
			typedYes(DELETE, [DELETE, DELETE], typed(line), NOW),
			"two grave calls found",
		).toHaveProperty("lacking");
		expect(
			typedYes(DELETE, ["(not read whole)"], typed(line), NOW),
			"a call not read whole",
		).toHaveProperty("lacking");
	});

	it("takes no common word as a thing's name", () => {
		expect(
			yes(
				"gcloud container clusters delete old --region us-east1",
				"delete the old cluster",
			),
		).toEqual({ lacking: '"old" is no name a typed line is read for' });
		expect(yes("kubectl delete ns the", "delete the namespace")).toHaveProperty(
			"lacking",
		);
	});
});
