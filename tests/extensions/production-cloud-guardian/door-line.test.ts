import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	doorFailureLine,
	doorRecordLine,
	doorVerdict,
} from "../../../extensions/production-cloud-guardian/door.ts";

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

describe("the one line a refusal is", () => {
	it("holds no line break, whatever a word of the call holds", () => {
		for (const argv of [
			["gcloud", "auth", "login\nx"],
			["gcloud\nx", "version"],
			["gcloud", "projects", "delete", "x\ny"],
			["kubectl", "delete", "ns", "x\ny"],
		]) {
			const answer = doorVerdict(argv, list, {
				gcloudProject: "acme-prod",
				kubeContext: PROD_CONTEXT,
			});
			if (answer.run) throw new Error("run");
			expect(answer.why).not.toMatch(/[\n\r]/);
		}
	});

	it("holds none where the list's own path does", () => {
		const answer = doorVerdict(["gcloud", "version"], "/no\nsuch/list", {});
		if (answer.run) throw new Error("run");
		expect(answer.why).toContain("/no such/list");
	});
});

describe("the record's line", () => {
	const AT = new Date("2026-12-03T23:00:00Z");
	const line = (call: string, caller?: string) => {
		const argv = call.split(" ");
		const text = doorRecordLine(doorVerdict(argv, list, {}), argv, AT, caller);
		return text === undefined ? undefined : JSON.parse(text);
	};

	it("is none for a call that runs and changes nothing in production", () => {
		expect(line("gcloud compute instances list")).toBeUndefined();
		expect(
			line("gcloud compute instances delete x --project other"),
		).toBeUndefined();
	});

	it("keeps a production change that runs as the guard's record does, with who asked", () => {
		expect(line("gcloud compute ssh h --project acme-prod", "lane-1")).toEqual({
			at: "2026-12-03T23:00:00.000Z",
			caller: "lane-1",
			projects: ["acme-prod"],
			pointed: [],
			changes: ["gcloud compute ssh h"],
		});
	});

	it("keeps a token printed by who asked for it, its call by name alone", () => {
		expect(
			line("gcloud auth print-access-token --format json", "lane-1"),
		).toEqual({
			at: "2026-12-03T23:00:00.000Z",
			caller: "lane-1",
			handed: "token",
			call: "gcloud auth print-access-token",
		});
		expect(line("docker-credential-gcloud get", "lane-1")).toMatchObject({
			handed: "token",
			call: "gcloud auth docker-helper get",
		});
	});

	it("keeps a refusal by why, its call by name alone", () => {
		expect(line("gcloud auth login --no-browser", "lane-1")).toEqual({
			at: "2026-12-03T23:00:00.000Z",
			caller: "lane-1",
			refused: "sign-in",
			call: "gcloud auth login",
		});
		expect(
			line("gcloud compute instances delete x --project acme-prod"),
		).toEqual({
			at: "2026-12-03T23:00:00.000Z",
			refused: "grave",
			call: "gcloud compute instances delete x",
			projects: ["acme-prod"],
		});
	});

	it("keeps a call it couldn't judge, a list that stopped every call among them", () => {
		expect(line("kubectl --context=a --context=b delete ns x")).toMatchObject({
			unjudged: "words",
			call: "kubectl delete ns x",
		});
		writeFileSync(list, settings([]));
		expect(line("gcloud compute instances list")).toMatchObject({
			unjudged: "list",
		});
	});

	it("keeps a call by its command, whatever flags a caller puts first", () => {
		expect(
			line("gcloud --project=acme-prod compute instances create x"),
		).toMatchObject({ changes: ["gcloud compute instances create x"] });
		expect(line("gcloud --quiet auth login")).toMatchObject({
			refused: "sign-in",
			call: "gcloud auth login",
		});
		expect(
			line(`kubectl --context=${PROD_CONTEXT} -n kube-system delete pod p`),
		).toMatchObject({ refused: "grave", call: "kubectl delete pod p" });
	});

	it("keeps a call that reached no reading by its leading words", () => {
		expect(line("python3 tidy.py --x")).toMatchObject({
			unjudged: "program",
			call: "python3",
		});
	});

	it("keeps a program's name only where it is a plain one, and says as much", () => {
		const strange = "x".repeat(70);
		const answer = doorVerdict([strange, "list"], list, {});

		expect(line(`${strange} list`)).toMatchObject({ call: "unnamed list" });
		expect(line("ter\u0007raform list")).toMatchObject({
			call: "unnamed list",
		});
		if (answer.run) throw new Error("run");
		expect(answer.why).toBe(
			`Not run: a program with no plain name is none of the programs judged here (${[
				"gcloud",
				"gsutil",
				"bq",
				"kubectl",
			].join(", ")}).`,
		);
	});

	it("keeps no word longer than a name is", () => {
		expect(line(`gcloud compute instances list ${"x".repeat(40_000)}`)).toEqual(
			{
				at: "2026-12-03T23:00:00.000Z",
				unjudged: "words",
				call: "gcloud compute instances list",
			},
		);
	});

	it("keeps a judge that broke by the error's name, never its words", () => {
		const broke = new RangeError("gcloud secrets create s3cr3t=hunter2");
		expect(JSON.parse(doorFailureLine(broke, AT, "lane-1"))).toEqual({
			at: "2026-12-03T23:00:00.000Z",
			caller: "lane-1",
			unjudged: "failed",
			error: "RangeError",
		});
		expect(JSON.parse(doorFailureLine("words", AT))).toEqual({
			at: "2026-12-03T23:00:00.000Z",
			unjudged: "failed",
			error: "string",
		});
	});

	it("never keeps a word that could hold more than a name", () => {
		const kept = line(
			"/opt/sdk/bin/gcloud secrets create s3cr3t=hunter2 --project acme-prod",
		);
		expect(JSON.stringify(kept)).not.toContain("hunter2");
		expect(kept.call).toBe("gcloud secrets create");
	});
});
