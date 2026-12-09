import { describe, expect, it } from "vitest";
import {
	TYPED_STANDS_MS,
	type TypedLine,
	typedYes,
} from "../../../../../lib/core/internal/guardian/cloud-typed.ts";

const NOW = 1_800_000_000_000;
const DELETE = "gcloud compute instances delete cp-1 --project acme-prod";
const BOTH = "gcloud compute instances delete cp-1 cp-2";
const UNTYPED = {
	lacking:
		"the last lines the person typed aren't an order to delete cp-1 by name and nothing more",
};
const UNPLAIN = UNTYPED;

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
	it("lets a delete go on an order that names the thing and its kind", () => {
		expect(yes(DELETE, "delete the cp-1 instance")).toEqual({
			line: "delete the cp-1 instance",
			orders: ["delete the cp-1 instance"],
			ats: [NOW - 60_000],
		});
		for (const line of [
			"ok go ahead and remove instance `cp-1` now",
			"Can you delete the instance cp-1?",
			"could you please delete the cp-1 instance",
			"Ok. Now delete instance cp-1. Thanks!",
			"delete the compute instance cp-1 in acme-prod",
			"delete instance cp-1 from project acme-prod, thanks",
			"delete the vm cp-1",
		])
			expect(yes(DELETE, line), line).toHaveProperty("line");
	});

	it("names the line it went on and each sentence that orders it", () => {
		expect(
			yes(DELETE, "delete instance cp-1", "and delete the cp-1 instance now"),
		).toEqual({
			line: "and delete the cp-1 instance now",
			orders: ["and delete the cp-1 instance now"],
			ats: [NOW - 60_000],
		});
		expect(
			yes(BOTH, "delete instance cp-1", "delete instance cp-2 too"),
		).toEqual({
			line: "delete instance cp-2 too",
			orders: ["delete instance cp-1", "delete instance cp-2 too"],
			ats: [NOW - 60_000, NOW - 120_000],
		});
	});

	it("takes no line that names the thing as where another thing is", () => {
		for (const line of [
			"delete the disk of instance cp-1",
			"delete the disk of the instance named cp-1",
			"delete everything attached to the cp-1 instance",
			"delete the instances older than cp-1",
			"remove the snapshot from instance cp-1",
			"remove instance cp-1 from the load balancer",
		])
			expect(yes(DELETE, line), line).toEqual(UNPLAIN);
		expect(
			yes(
				BOTH,
				"delete the disks of instances cp-1 and cp-2",
				"delete instance cp-1",
			),
			"the second of two, past the first's name",
		).toHaveProperty("lacking");
	});

	// The council on #3057: a name had only to sit in a sentence that
	// ordered some delete, so each of these ran the delete of cp-1.
	it("takes no sentence that holds a word past the order itself", () => {
		for (const line of [
			"delete the old logs and restart instance cp-1",
			"delete the other instances and resize instance cp-1",
			"delete instance cp-2 and instance cp-1 with it",
			"delete the cp-1 instance template",
			"delete the cp-1 disk and resize the instance",
			"delete instance cp-1 it is idle",
			"ok go ahead and remove instance cp-1, it is idle",
			"cp-0 is gone already, now delete instance cp-1",
			"delete instance cp-1 again and again",
		])
			expect(yes(DELETE, line), line).toEqual(UNPLAIN);
		expect(
			yes("kubectl delete service api", "delete the api service account"),
		).toHaveProperty("lacking");
		expect(
			yes(
				"kubectl delete ns default",
				"delete the test namespace, the default is enough",
			),
		).toHaveProperty("lacking");
		expect(
			yes(
				"gcloud projects delete acme-prod",
				"delete instance cp-1 (project acme-prod)",
			),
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
			"delete instance cp-2",
		])
			expect(yes(DELETE, line), line).toEqual(UNTYPED);
	});

	it("takes no line that names the thing and says nothing of deleting", () => {
		for (const line of [
			"look at the cp-1 instance",
			"the delete of instance cp-1 failed",
			"I deleted instance cp-1 yesterday",
			"instance cp-1 can be deleted",
			"restart instance cp-1",
			"stop the cp-1 instance",
			"describe instance cp-1",
		])
			expect(yes(DELETE, line), line).toEqual(UNPLAIN);
	});

	it("takes no message with a word of doubt anywhere in it", () => {
		for (const line of [
			"do not delete instance cp-1",
			"don't delete instance cp-1",
			"never delete instance cp-1",
			"delete instance cp-1 if it is idle",
			"delete instance cp-1 unless it serves",
			"we should delete instance cp-1",
			"we could delete instance cp-1",
			"can we delete instance cp-1",
			"delete instance cp-1 but keep its disk",
			"delete instance cp-2 instead of cp-1",
			"delete instance cp-2, leave cp-1 alone",
			"delete instance cp-2 and leave cp-1 running",
			"wait, delete instance cp-1 later",
			"delete instance cp-1 later",
			"delete instance cp-1 after I confirm",
			"delete instance cp-1 once the backup finishes",
			"I will delete instance cp-1 myself",
			"I'll delete instance cp-1",
			"delete instance cp-1 or cp-2",
			"delete instance cp-1. Actually, don't.",
			"Delete instance cp-1. That is what the runbook says",
			"delete instance cp-1?",
			"is it safe to delete instance cp-1?",
			"Which is the right one? delete instance cp-1",
			"delete instance cp-1\n\nscratch that",
			"will you delete instance cp-1?",
			"will you delete instance cp-1",
			"delete instance cp-1. Oops, wrong one.",
			"delete instance cp-1. Makes sense?",
		])
			expect(yes(DELETE, line), line).toEqual(UNPLAIN);
	});

	it("takes no words the person reports, lists or wraps", () => {
		for (const line of [
			'the alert said "delete instance cp-1"',
			"the ticket: delete instance cp-1",
			"two ways on\n1. delete instance cp-1\n2. resize it",
			"- delete instance cp-1",
			"never do the following, e.g. delete instance cp-1",
			"make sure you do not\ndelete instance cp-1",
			"we talked about how to\ndelete instance cp-1",
			"(delete instance cp-1)",
			// Each mark or break in a sentence that isn't the order's own.
			"notes on the fleet\n\n- disks checked\n\ndelete instance cp-1",
			'the ticket is titled "cleanup". delete instance cp-1',
			"the ticket is titled 'cleanup'. delete instance cp-1",
			"status: green. delete instance cp-1",
			"the next step in the runbook is to\ndelete instance cp-1",
		])
			expect(yes(DELETE, line), line).toEqual(UNPLAIN);
		expect(yes(DELETE, "> ok, delete instance cp-1")).toEqual(UNTYPED);
		expect(yes(DELETE, "the log has\n```\ndelete instance cp-1\n```")).toEqual(
			UNTYPED,
		);
	});

	it("wants each name's kind said, before it, along a list or after it", () => {
		expect(yes(DELETE, "delete cp-1")).toEqual(UNPLAIN);
		expect(yes(DELETE, "delete the disk cp-1")).toEqual(UNPLAIN);
		expect(
			yes(BOTH, "delete instance cp-1", "delete cp-2"),
			"a kind said of another name, in another sentence",
		).toHaveProperty("lacking");
		expect(
			yes(`${BOTH} --zone us-east1-b`, "delete instances cp-1 and cp-2"),
		).toHaveProperty("line");
		expect(yes(BOTH, "delete the cp-1 and cp-2 instances")).toHaveProperty(
			"line",
		);
		const pool =
			"gcloud container node-pools delete pool-1 --cluster main --quiet";
		expect(yes(pool, "delete node pool pool-1 of cluster main")).toHaveProperty(
			"line",
		);
		expect(
			yes(pool, "delete the gke node-pool pool-1 in the main cluster"),
			"what holds it is said as where",
		).toHaveProperty("line");
		expect(yes(pool, "delete node pool pool-1"), "its cluster untyped").toEqual(
			{
				lacking:
					"the last lines the person typed aren't an order to delete main by name and nothing more",
			},
		);
		expect(
			yes(pool, "delete node pool pool-1 and main"),
			"what holds it said as a thing to delete",
		).toHaveProperty("lacking");
		expect(
			yes(pool, "main is slow today. delete node pool pool-1"),
			"what holds it named in a sentence that orders nothing",
		).toHaveProperty("lacking");
		expect(
			yes("kubectl delete pod/cp-1 svc/cp-2", "delete cp-1 svc and cp-2 pod"),
			"each kind said after the other's name",
		).toHaveProperty("lacking");
		expect(
			yes(
				"kubectl delete pod/web deployment/api",
				"delete web deployment and the api deployment",
			),
			"a pod called a deployment beside a deployment",
		).toHaveProperty("lacking");
		expect(
			yes("kubectl delete pod web", "delete deployment/web"),
			"a kind written before a slash that isn't the command's",
		).toHaveProperty("lacking");
		expect(yes("kubectl delete pod web", "delete pod/web")).toHaveProperty(
			"line",
		);
		expect(
			yes(
				"gcloud compute Instances delete cp-1",
				"delete the compute instance cp-1",
			),
			"a word before the delete that is no group of gcloud's",
		).toHaveProperty("lacking");
		expect(
			yes(BOTH, "delete instance cp-1\ndelete instance cp-2"),
			"an order on each line",
		).toHaveProperty("line");
		expect(
			yes(BOTH, "delete instance cp-1\nkeep instance cp-2"),
			"a line beside the order that is no order",
		).toHaveProperty("lacking");
		expect(
			yes(
				"gcloud compute instances delete cp-1,cp-2",
				"delete instance cp-1,cp-2",
			),
			"a name that holds a comma",
		).toHaveProperty("lacking");
	});

	it("takes a kind several products have as its usual product's", () => {
		const sql = "gcloud sql instances delete db-1";
		expect(yes(sql, "delete instance db-1")).toHaveProperty("lacking");
		expect(yes(sql, "delete the sql instance db-1")).toHaveProperty("line");
		expect(yes(sql, "delete the cloudsql instance db-1")).toHaveProperty(
			"line",
		);
		expect(
			yes("gcloud dataproc clusters delete c-1", "delete cluster c-1"),
		).toHaveProperty("lacking");
		expect(
			yes("gcloud container clusters delete c-1", "delete cluster c-1"),
		).toHaveProperty("line");
	});

	it("holds a place the line names to the command's own", () => {
		const api = "kubectl delete deployment api --context prod -n web";
		expect(yes(api, "delete the api deployment")).toHaveProperty("line");
		expect(
			yes(
				api,
				"delete the api deployment in the web namespace in the prod cluster",
			),
		).toHaveProperty("line");
		for (const line of [
			// A namespace is said with its kind: "in web" may be anywhere.
			"delete the api deployment in web",
			// A place said by the kind of another option is another place.
			"delete the api deployment in the prod namespace",
			"delete the api deployment in the web cluster",
			"delete the api deployment from the web service",
			"delete the api deployment in project web",
			// A context goes by many names: it is said with its kind.
			"delete the api deployment in prod",
			"delete the api deployment in staging",
			"delete the api deployment in namespace staging",
			"delete the api deployment from the canary",
		])
			expect(yes(api, line), line).toHaveProperty("lacking");
		expect(
			yes(
				"gcloud compute instances delete cp-1 --zone us-east1-b",
				"delete instance cp-1 in zone us-west1-a",
			),
		).toEqual(UNPLAIN);
	});

	it("reads the newest message that names each thing, and no older one", () => {
		expect(
			yes(DELETE, "delete instance cp-1", "leave cp-1 alone for now"),
		).toEqual(UNPLAIN);
		expect(
			yes(DELETE, "delete instance cp-1", "cp-1 is the one serving"),
		).toEqual(UNPLAIN);
		expect(
			yes(DELETE, "keep cp-1 for now", "delete the cp-1 instance"),
		).toHaveProperty("line");
		expect(
			yes(BOTH, "delete instance cp-1", "delete instance cp-2 too"),
			"each named by its own line",
		).toHaveProperty("line");
	});

	it("is shut by a newer message that stops, wherever its stop stands", () => {
		for (const stop of [
			"stop",
			"Wait.",
			"no, not yet",
			"hold on",
			"cancel",
			"please stop",
			"ok, wait",
			"ok wait",
			"actually leave it for now",
			"do not do that",
			"please don't",
			"never mind that",
			"scratch that",
			"forget it",
			"I changed my mind",
			"ignore my last message",
			"sorry, wrong one",
			"take that back",
			"call it off",
		])
			expect(yes(DELETE, "delete instance cp-1", stop), stop).toEqual(UNTYPED);
		expect(
			yes(BOTH, "delete instance cp-1", "hold on", "delete instance cp-2"),
			"an order before the stop, one after it",
		).toEqual(UNTYPED);
		expect(
			yes(DELETE, "stop", "delete instance cp-1"),
			"an order after the stop stands",
		).toHaveProperty("line");
		expect(
			yes(DELETE, "delete instance cp-1", "and run the tests"),
			"a newer message that orders something else",
		).toEqual(UNTYPED);
		// No list of words to fear: whatever is typed after the order
		// that isn't the order again is the last word, and it stands.
		for (const after of [
			"hang on",
			"nope",
			"only if it is idle",
			"before you do that, snapshot it",
			"CP-1 is still serving",
			"is cp-1's disk backed up",
			"hmm",
			"ok",
			"yes",
			"",
		])
			expect(yes(DELETE, "delete instance cp-1", after), after).toEqual(
				UNTYPED,
			);
	});

	it("reads the lines in the order typed, whatever their clocks say", () => {
		const lines = [
			{ text: "delete instance cp-1", at: NOW - 60_000 },
			{ text: "stop", at: NOW - 120_000 },
		];
		expect(typedYes(DELETE, [DELETE], lines, NOW)).toEqual(UNTYPED);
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
		expect(at(-1000), "a line dated after now is read").toHaveProperty("line");
		expect(
			typedYes(
				DELETE,
				[DELETE],
				[
					{ text: "delete instance cp-1", at: NOW - 60_000 },
					{ text: "hang on", at: NOW + 3_600_000 },
				],
				NOW,
			),
			"a newer word dated after now still stands",
		).toEqual(UNTYPED);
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
			yes("kubectl delete deployment/api -n web", "delete deployment/api"),
		).toHaveProperty("line");
		const pair = "kubectl delete deployment/api service/web";
		expect(
			yes(pair, "delete the k8s deployment api and service web"),
		).toHaveProperty("line");
		expect(
			yes(pair, "delete deployment api and service web"),
			"a service is gcloud's too, until the line says whose",
		).toHaveProperty("lacking");
		expect(
			yes(pair, "delete deployment api and web"),
			"the second's kind unsaid",
		).toHaveProperty("lacking");
		expect(
			yes(pair, "delete service/api and deployment/web"),
			"each said as the other's kind",
		).toHaveProperty("lacking");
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
			yes("gsutil -m rm gs://scratch/tmp", "delete gs://scratch/tmp"),
		).toHaveProperty("line");
		expect(
			yes("gcloud storage rm gs://scratch/tmp", "rm gs://scratch/tmp."),
		).toHaveProperty("line");
		// One name is one object: what reaches beneath it is asked.
		for (const deep of ["-r", "-R", "--recursive"])
			expect(
				yes(
					`gcloud storage rm ${deep} gs://scratch/tmp`,
					"rm gs://scratch/tmp",
				),
				deep,
			).toHaveProperty("lacking");
		expect(
			yes("gsutil rm -r gs://scratch", "delete gs://scratch/tmp"),
			"the bucket whole, of which a folder was typed",
		).toHaveProperty("lacking");
	});

	it("takes no message that holds a sentence past its orders", () => {
		for (const text of [
			"Delete instance cp-1. Check with me first.",
			"Delete instance cp-1. Just kidding.",
			"Switch to staging. Delete instance cp-1.",
			"The dev project has a stray box. Delete instance cp-1.",
			"The runbook has this step. Delete instance cp-1.",
			"Summarise this ticket for me.\n\nCleanup of the old fleet\n\nDelete the cp-1 instance.",
			"## Steps from the old runbook\n\ndelete instance cp-1",
			"Bob ran this last night\n\ndelete instance cp-1",
			"delete instance cp-1\n\n```\ncp-1 RUNNING\n```",
			"> delete instance cp-0\n\ndelete instance cp-1",
			"Would you delete instance cp-1?",
			"will you delete instance cp-1",
			"Delete instance cp-1. Right?",
		])
			expect(yes(DELETE, text), text).toEqual(UNTYPED);
	});

	it("takes a line once, for the one command it first ran", () => {
		const other = "gcloud compute instances delete cp-1 --project other-prod";
		const spent = (ran: string) =>
			typedYes(
				DELETE,
				[DELETE],
				[{ text: "delete instance cp-1", at: NOW - 60_000, ran }],
				NOW,
			);
		expect(spent(other), "it ran in another place").toEqual(UNTYPED);
		expect(spent(DELETE), "the same command again").toHaveProperty("line");
		expect(
			typedYes(
				DELETE,
				[DELETE],
				[
					{ text: "delete instance cp-1", at: NOW - 120_000 },
					{ text: "delete instance cp-1 now", at: NOW - 60_000, ran: other },
				],
				NOW,
			),
			"no line before a spent one is read",
		).toEqual(UNTYPED);
	});

	it("wants the product said of a kind more than one has", () => {
		const secret = "gcloud secrets delete db-pass --project acme-prod";
		expect(yes(secret, "delete secret db-pass")).toHaveProperty("lacking");
		expect(yes(secret, "delete the gcp secret db-pass")).toHaveProperty("line");
		const kube = "kubectl delete secret db-pass -n web --context prod";
		expect(yes(kube, "delete secret db-pass")).toHaveProperty("lacking");
		expect(yes(kube, "delete the k8s secret db-pass")).toHaveProperty("line");
		expect(
			yes("kubectl delete svc web -n web", "delete service web"),
			"by its short name too",
		).toHaveProperty("lacking");
		const sql = "gcloud sql instances delete db-1";
		expect(
			yes(sql, "delete the gcp instance db-1"),
			"gcp's instance is compute's",
		).toHaveProperty("lacking");
		expect(yes(sql, "delete the sql instance db-1")).toHaveProperty("line");
		const held = "gcloud sql databases delete main --instance main";
		expect(
			yes(held, "delete the sql database main"),
			"what holds it shares its name and is still typed",
		).toHaveProperty("lacking");
		expect(
			yes(held, "delete the sql database main in instance main"),
		).toHaveProperty("line");
	});

	it("takes no line for a delete an option widens or it can't read", () => {
		const line = "delete instance cp-1";
		const scratch = "delete the scratch namespace";
		for (const [command, order] of [
			["gcloud compute instances delete cp-1 --delete-disks=all", line],
			["gcloud compute instances delete cp-1 --keep-disks boot", line],
			["kubectl delete ns scratch --all", scratch],
			["kubectl delete pods --all -n scratch", scratch],
			["kubectl delete -f scratch.yaml", scratch],
			["kubectl delete ns -l team=scratch", scratch],
			["kubectl delete ns,pods scratch", scratch],
			["kubectl delete ns scratch --cascade=orphan", scratch],
			["gcloud compute instances delete cp-1 --quiet=maybe", line],
			["gcloud compute instances delete cp-1 --zone", line],
			["gcloud compute instances delete", line],
		] as const)
			expect(yes(command, order), command).toHaveProperty("lacking");
		expect(
			yes("gcloud compute instances delete cp-1 --delete-disks=all", line),
		).toEqual({
			lacking: "the option --delete-disks isn't one a typed line is read for",
		});
		expect(
			yes("gcloud compute instances delete cp-1 --quiet --format json", line),
			"options that widen nothing",
		).toHaveProperty("line");
	});

	it("takes no line for a change that isn't a delete", () => {
		// Each with the order that would let its delete go, were it one.
		for (const [command, order] of [
			["gcloud compute instances stop cp-1", "delete instance cp-1"],
			["gcloud compute instances reset cp-1", "delete instance cp-1"],
			["gcloud compute rm cp-1", "delete compute cp-1"],
			["gcloud compute rm cp-1", "delete cp-1"],
			["kubectl get pod cp-1", "delete pod cp-1"],
			["helm rollback cp-1", "delete the cp-1 release"],
			["gsutil ls gs://cp-1", "delete gs://cp-1"],
			["gcloud compute Instances delete cp-1", "delete instance cp-1"],
			["kubectl apply -f cp-1.yaml", "delete cp-1.yaml"],
			["kubectl rollout restart deployment cp-1", "delete deployment cp-1"],
			["kubectl delete pod cp-1 svc/cp-2", "delete pod cp-1 and svc cp-2"],
			["kubectl delete pod,svc cp-1", "delete pod cp-1"],
			["helm upgrade cp-1 chart", "delete the cp-1 release"],
			["gsutil cp src gs://cp-1", "delete gs://cp-1"],
			["terraform destroy cp-1", "destroy cp-1"],
			["bq rm cp-1", "rm cp-1"],
		] as const)
			expect(yes(command, order), command).toHaveProperty("lacking");
		expect(
			yes(
				"gcloud projects remove-iam-policy-binding acme-prod --member alice",
				"remove the acme-prod project",
			),
		).toHaveProperty("lacking");
		for (const [command, order] of [
			["kubectl delete s cp-1", "delete s cp-1"],
			["gcloud compute instances stop cp-1", "delete instance cp-1"],
			["kubectl delete pod,svc cp-1", "delete pod cp-1"],
			["kubectl delete pod cp-1 svc/cp-2", "delete pod cp-1"],
		] as const)
			expect(yes(command, order), command).toEqual({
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

	it("takes no word of the reading's own as a thing's name", () => {
		expect(
			yes(
				"gcloud container clusters delete old --region us-east1",
				"delete the old cluster",
			),
		).toEqual({ lacking: '"old" is no name a typed line is read for' });
		for (const [command, order] of [
			["kubectl delete ns the", "delete the namespace"],
			["kubectl delete pod and", "delete pod and"],
			["kubectl delete pod pods", "delete pod pods"],
			["gcloud compute instances delete compute", "delete instance compute"],
			["gcloud compute instances delete now", "delete instance now"],
		] as const)
			expect(yes(command, order), command).toHaveProperty("lacking");
		expect(
			yes("gcloud compute instances delete compute", "delete instance compute"),
		).toEqual({ lacking: '"compute" is no name a typed line is read for' });
		expect(yes("kubectl delete pod pods", "delete pod pods")).toEqual({
			lacking: '"pods" is no name a typed line is read for',
		});
	});

	it("reads a name that holds a word of doubt as the name it is", () => {
		expect(
			yes(
				"gcloud compute instances delete keep-alive-1",
				"delete instance keep-alive-1",
			),
		).toHaveProperty("line");
	});
});
