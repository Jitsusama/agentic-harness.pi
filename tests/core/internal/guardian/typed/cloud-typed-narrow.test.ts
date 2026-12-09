import { describe, expect, it } from "vitest";
import {
	TYPED_BREATH_MS,
	type TypedLine,
	typedYes,
} from "../../../../../lib/core/internal/guardian/cloud-typed.ts";

const NOW = 1_800_000_000_000;
const DELETE = "gcloud compute instances delete cp-1 --project acme-prod";
const BOTH = "gcloud compute instances delete cp-1 cp-2";
const PROD = "--context gke_acme-prod_us-east1_main";
const BREATH = {
	lacking:
		"a line typed in the same breath as the order is no order to delete these things",
};

/** Lines typed `apart` ms from one another, the last a minute ago. */
function typed(apart: number, ...texts: string[]): TypedLine[] {
	return texts.map((text, at) => ({
		text,
		at: NOW - 60_000 - (texts.length - 1 - at) * apart,
	}));
}

/** What lines typed a minute apart are read as for `command`. */
function yes(command: string, ...texts: string[]) {
	return typedYes(command, [command], typed(60_000, ...texts), NOW);
}

/** What lines typed ten seconds apart are read as for `command`. */
function breath(command: string, ...texts: string[]) {
	return typedYes(command, [command], typed(10_000, ...texts), NOW);
}

describe("a typed line read narrowly, where a wide reading was a wrong yes", () => {
	it("reads no line for two things of one name", () => {
		for (const command of [
			`kubectl delete deployment/api configmap/api -n web ${PROD}`,
			`kubectl delete pod/web svc/web ${PROD}`,
		])
			expect(
				yes(command, "delete the api deployment", "delete the k8s pod web"),
				command,
			).toEqual({ lacking: "it deletes two things of one name" });
	});

	it("reads no line for a place given twice", () => {
		const twice: [string, string, string][] = [
			[
				"gcloud compute instances delete cp-1 --project acme-dev --project acme-prod",
				"delete instance cp-1 in acme-dev",
				"the option --project gives a second project",
			],
			[
				`${DELETE} --zone us-east1-b --zone us-west1-a`,
				"delete instance cp-1 in zone us-east1-b",
				"the option --zone gives a second zone",
			],
			[
				`kubectl delete pod web ${PROD} -n a --namespace b`,
				"delete pod web in namespace a",
				"the option --namespace gives a second namespace",
			],
		];
		for (const [command, line, lacking] of twice)
			expect(yes(command, line), command).toEqual({ lacking });
	});

	it("takes no word that clears a thing out as a word to delete it", () => {
		for (const verb of ["purge", "prune", "wipe"])
			expect(yes(DELETE, `${verb} the cp-1 instance`), verb).toHaveProperty(
				"lacking",
			);
		expect(yes(DELETE, "nuke the cp-1 instance")).toHaveProperty("line");
	});

	it("takes a product's word only before the thing it is of", () => {
		const after: [string, string][] = [
			[
				"gcloud tasks queues delete q1 --location us-east1",
				"delete the q1 queue tasks",
			],
			[
				"gcloud artifacts repositories delete repo1 --location us-east1",
				"delete the repo1 repository artifacts",
			],
			["gcloud builds triggers delete t1", "delete the t1 trigger builds"],
			["gcloud run jobs delete j1 --region us-east1", "delete the j1 job run"],
		];
		for (const [command, line] of after)
			expect(yes(command, line), line).toHaveProperty("lacking");
		expect(
			yes("gcloud tasks queues delete q1", "delete the tasks queue q1"),
		).toHaveProperty("line");
		expect(
			yes("gcloud run jobs delete j1", "delete the j1 run job"),
		).toHaveProperty("line");
	});

	it("takes a release track for no product", () => {
		const beta = "gcloud beta sql instances delete db-1 --project acme-prod";
		expect(yes(beta, "delete the beta instance db-1")).toHaveProperty(
			"lacking",
		);
		expect(yes(beta, "delete the sql instance db-1")).toHaveProperty("line");
		expect(yes("gcloud beta delete db-1", "delete db-1")).toEqual({
			lacking: "it isn't a delete a typed line is read for",
		});
	});

	it("takes the person's no for no node", () => {
		const node = `kubectl delete node n1 ${PROD}`;
		for (const line of ["delete the node n1 no", "delete node n1, no"])
			expect(yes(node, line), line).toHaveProperty("lacking");
		expect(
			yes(`kubectl delete no n1 ${PROD}`, "delete node n1"),
		).toHaveProperty("line");
		expect(
			yes(`kubectl delete pod no ${PROD}`, "delete pod no"),
		).toHaveProperty("lacking");
	});

	it("reads no order in a sentence left hanging", () => {
		for (const line of [
			"delete instance cp-1 and",
			"delete instance cp-1 plus",
			"delete instance cp-1 and the",
		])
			expect(yes(DELETE, line), line).toHaveProperty("lacking");
	});

	it("takes a chart for no release", () => {
		const helm = `helm uninstall api ${PROD}`;
		expect(yes(helm, "delete the api chart")).toHaveProperty("lacking");
		expect(yes(helm, "delete the api release")).toHaveProperty("line");
	});

	it("reads an older line on only where the newer says it adds", () => {
		expect(
			yes(BOTH, "delete instance cp-1", "delete instance cp-2"),
			"the second may be a change of mind",
		).toHaveProperty("lacking");
		for (const newer of [
			"delete instance cp-2 too",
			"and delete instance cp-2",
			"also delete instance cp-2",
			"ok and please delete the cp-2 instance",
		])
			expect(yes(BOTH, "delete instance cp-1", newer), newer).toHaveProperty(
				"line",
			);
		for (const newer of [
			"go ahead and delete instance cp-2",
			"ok go and delete instance cp-2",
		])
			expect(
				yes(BOTH, "delete instance cp-1", newer),
				`${newer}: its "and" joins the opener, and adds nothing`,
			).toHaveProperty("lacking");
		expect(
			yes(
				BOTH,
				"delete instance cp-1",
				"and go ahead and delete instance cp-2",
			),
			"the first word says it adds",
		).toHaveProperty("line");
	});

	it("reads a line typed in one breath with the order as part of it", () => {
		expect(
			breath(DELETE, "if the tests pass", "then delete instance cp-1"),
		).toEqual(BREATH);
		expect(
			breath(DELETE, "once the backup is done", "ok", "delete instance cp-1"),
			"a courtesy between carries the breath on",
		).toEqual(BREATH);
		expect(
			yes(DELETE, "if the tests pass", "then delete instance cp-1"),
			"a minute apart, the agent's answer may stand between",
		).toHaveProperty("line");
		expect(
			breath(DELETE, "delete instance cp-1", "delete the cp-1 instance now"),
			"an order for the same thing takes nothing back",
		).toHaveProperty("line");
		const edge: TypedLine[] = [
			{ text: "if the tests pass", at: NOW - 60_000 - TYPED_BREATH_MS },
			{ text: "then delete instance cp-1", at: NOW - 60_000 },
		];
		expect(typedYes(DELETE, [DELETE], edge, NOW)).toEqual(BREATH);
		const past = [{ ...edge[0], at: NOW - 60_001 - TYPED_BREATH_MS }, edge[1]];
		expect(typedYes(DELETE, [DELETE], past as TypedLine[], NOW)).toHaveProperty(
			"line",
		);
	});

	it("takes a product's word before another's, or before a kind and name", () => {
		const sql = "gcloud sql instances delete db-1";
		expect(yes(sql, "delete the cloudsql sql instance db-1")).toHaveProperty(
			"line",
		);
		expect(yes(sql, "delete the sql instance/db-1")).toHaveProperty("line");
		expect(yes("gcloud beta delete cp-1", "delete cp-1")).not.toHaveProperty(
			"line",
		);
	});

	it("reads no line again for the command a panel answered over it", () => {
		const answered: TypedLine[] = [
			{
				text: "delete instance cp-1",
				at: NOW - 60_000,
				ran: DELETE,
				answered: true,
			},
		];
		expect(typedYes(DELETE, [DELETE], answered, NOW)).not.toHaveProperty(
			"line",
		);
		const ran: TypedLine[] = [{ ...answered[0], answered: false } as TypedLine];
		expect(typedYes(DELETE, [DELETE], ran, NOW)).toHaveProperty("line");
	});

	it("ends a breath at a line an order was read in, not one a panel spent", () => {
		const [before, order] = typed(
			10_000,
			"delete instance cp-0",
			"delete instance cp-1",
		) as [TypedLine, TypedLine];
		const other = "gcloud compute instances delete cp-0 --project acme-prod";
		expect(
			typedYes(DELETE, [DELETE], [{ ...before, ran: other }, order], NOW),
			"the line before ran its own delete",
		).toHaveProperty("line");
		expect(
			typedYes(
				DELETE,
				[DELETE],
				[{ ...before, ran: other, answered: true }, order],
				NOW,
			),
			"a panel's answer says nothing of what the line was",
		).toEqual(BREATH);
		expect(typedYes(DELETE, [DELETE], [before, order], NOW)).toEqual(BREATH);
	});
});
