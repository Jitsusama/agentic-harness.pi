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

let folder = "";
let list = "";

/** A settings file whose production-cloud section lists `projects`. */
const settings = (projects: unknown) =>
	JSON.stringify({ sections: { "production-cloud": { projects } } });

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "production-cloud-door-"));
	list = join(folder, "config.json");
	// Made-up projects: which are production is the person's to say.
	writeFileSync(list, settings([{ id: "acme-prod", number: 111122223333 }]));
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

describe("how the door is asked", () => {
	it("takes the program and its arguments after a `--`", () => {
		expect(doorAsked(["--", "gcloud", "version"])).toEqual({
			argv: ["gcloud", "version"],
		});
		expect(
			doorAsked(["--list", "/l", "--record", "/r", "--", "kubectl", "get"]),
		).toEqual({ argv: ["kubectl", "get"], list: "/l", record: "/r" });
	});

	it("leaves every word after the `--` to the program, its own help and a second `--` too", () => {
		expect(doorAsked(["--", "gcloud", "--help"])).toEqual({
			argv: ["gcloud", "--help"],
		});
		expect(doorAsked(["--", "kubectl", "exec", "p", "--", "ls"])).toEqual({
			argv: ["kubectl", "exec", "p", "--", "ls"],
		});
		expect(doorAsked(["--", "gcloud", "--list", "x"])).toEqual({
			argv: ["gcloud", "--list", "x"],
		});
	});

	it("says how it is asked on its own --help", () => {
		expect(doorAsked(["--help"])).toEqual({ help: true });
		expect(doorAsked(["-h", "--", "gcloud"])).toEqual({ help: true });
		expect(DOOR_HELP).toContain("pi-cloud-judge.ts");
	});

	it("is asked wrongly with no `--`, no program, or an option it doesn't take", () => {
		for (const words of [
			["gcloud", "version"],
			["--list", "/l", "gcloud"],
			["--"],
			["--", ""],
			["--list", "--", "gcloud"],
			["--list", "", "--", "gcloud"],
			["--list", "/a", "--list", "/b", "--", "gcloud"],
			["--keeps", "/x", "--", "gcloud"],
		]) {
			expect(doorAsked(words), words.join(" ")).toHaveProperty("wrong");
		}
	});
});

describe("the list the door judges by", () => {
	it("is the settings' projects when the file reads whole", () => {
		expect(listedProjects(list)).toEqual({
			projects: [{ id: "acme-prod", number: "111122223333" }],
		});
	});

	it.each([
		["a file that isn't there", undefined],
		["a half-saved file", '{"sections":'],
		["a file that isn't a record", "[]"],
		["no section", JSON.stringify({ sections: {} })],
		["a list that isn't one", settings("acme-prod")],
		["an entry with no id", settings([{ id: "acme-prod" }, { number: "1" }])],
		[
			"a number that isn't one",
			settings([{ id: "acme-prod", number: { a: 1 } }]),
		],
		["an empty list", settings([])],
	])("can't be judged by with %s", (_what, text) => {
		if (text === undefined) rmSync(list);
		else writeFileSync(list, text);
		expect(listedProjects(list)).toHaveProperty("unread");
	});
});

describe("the door's answer", () => {
	const verdict = (call: string, ambient = {}) =>
		doorVerdict(call.split(" "), list, ambient);

	it("runs a read, a call outside production and a program it doesn't know", () => {
		expect(
			verdict("gcloud compute instances list --project acme-prod"),
		).toEqual({ run: true });
		expect(
			verdict("gcloud compute instances delete x --project other"),
		).toEqual({ run: true });
		expect(verdict("python3 tidy.py")).toEqual({ run: true });
	});

	it("runs a production change that isn't grave, with what to record", () => {
		const answer = verdict("gcloud compute ssh h --project acme-prod");
		expect(answer).toMatchObject({ run: true });
		if (!answer.run || answer.recorded === undefined) throw new Error("unrun");
		expect(recordedLine(answer.recorded)).toBe(
			"Recorded: a change in production cloud project acme-prod (gcloud compute ssh h).",
		);
	});

	it("refuses a delete, or a change to access or keys, in production", () => {
		for (const call of [
			"gcloud compute instances delete x --project acme-prod",
			"gcloud projects add-iam-policy-binding acme-prod --member user:a@b.c --role roles/owner",
			"kubectl --context gke_acme-prod_us-east1_main delete ns x",
			"gcloud compute instances delete x --project 111122223333",
		]) {
			const answer = verdict(call);
			expect(answer, call).toMatchObject({ run: false, refused: true });
			if (answer.run) throw new Error("run");
			expect(answer.why).toMatch(/^Not run: this deletes/);
			expect(answer.why).toContain("acme-prod");
			expect(answer.why).toContain("nobody can approve it here");
		}
	});

	it("refuses a delete that reaches production only through where gcloud points", () => {
		expect(
			verdict("gcloud compute instances delete x", {
				gcloudProject: "acme-prod",
			}),
		).toMatchObject({ run: false, refused: true });
	});

	it("refuses a call that hands the sign-in over, whatever project it names", () => {
		const answer = verdict("gcloud auth print-access-token");
		expect(answer).toMatchObject({ run: false, refused: true });
		if (answer.run) throw new Error("run");
		expect(answer.why).toContain("the sign-in is kept from the callers");
	});

	it("passes nothing when the list can't be read whole, a read included", () => {
		writeFileSync(list, settings([]));
		const answer = verdict("gcloud compute instances list --project other");
		expect(answer).toMatchObject({ run: false, refused: false });
		if (answer.run) throw new Error("run");
		expect(answer.why).toContain(list);
		expect(answer.why).toContain("it names no project");
	});

	it("never says a flag's value in what it recorded", () => {
		const answer = verdict(
			"gcloud run services update svc --project acme-prod --set-env-vars TOKEN=hunter2",
		);
		if (!answer.run || answer.recorded === undefined) throw new Error("unrun");
		expect(recordedLine(answer.recorded)).not.toContain("hunter2");
	});
});
