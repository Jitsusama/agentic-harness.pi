/**
 * pi-cloud-judge as a wrapper runs it: node running the script as it
 * stands, with a list and a record of the test's own, and nothing of
 * the caller's environment but a PATH and a home.
 */

import { spawnSync } from "node:child_process";
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DOOR_HELP } from "../../extensions/production-cloud-guardian/door.ts";

const SCRIPT = join(
	import.meta.dirname,
	"..",
	"..",
	"scripts",
	"pi-cloud-judge.ts",
);

/** How long a run may take on a busy machine before it is given up on. */
const RUN_WITHIN_MS = 60_000;

let home = "";
let list = "";
let record = "";

beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), "pi-cloud-judge-"));
	list = join(home, "projects.json");
	record = join(home, "record.jsonl");
	// A made-up project: which are production is the person's to say.
	writeFileSync(
		list,
		JSON.stringify({
			sections: { "production-cloud": { projects: [{ id: "acme-prod" }] } },
		}),
	);
});

afterEach(() => {
	rmSync(home, { recursive: true, force: true });
});

/** A run of pi-cloud-judge with `args`, and `env` laid on a bare one. */
function judge(args: readonly string[], env: Record<string, string> = {}) {
	const ran = spawnSync(
		"node",
		["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", SCRIPT, ...args],
		{
			env: { PATH: process.env.PATH, HOME: home, ...env },
			encoding: "utf8",
			timeout: RUN_WITHIN_MS,
		},
	);
	return { code: ran.status, stdout: ran.stdout, stderr: ran.stderr };
}

/** The record's lines so far, none where it was never written. */
function recorded(): unknown[] {
	if (!existsSync(record)) return [];
	return readFileSync(record, "utf8")
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line));
}

/** A run judged by the test's list and kept in its record. */
const judged = (call: string, env: Record<string, string> = {}) =>
	judge(["--list", list, "--record", record, "--", ...call.split(" ")], env);

describe("pi-cloud-judge", { timeout: RUN_WITHIN_MS }, () => {
	it("exits 0 and says nothing for a read", () => {
		expect(judged("gcloud compute instances list --project acme-prod")).toEqual(
			{ code: 0, stdout: "", stderr: "" },
		);
		expect(recorded()).toEqual([]);
	});

	it("exits 0 for a production change that isn't grave, records it and says so", () => {
		const ran = judged("gcloud compute ssh h --project acme-prod");
		expect(ran.code).toBe(0);
		expect(ran.stdout).toBe("");
		expect(ran.stderr).toBe(
			"Recorded: a change in production cloud project acme-prod (gcloud compute ssh h).\n",
		);
		expect(recorded()).toMatchObject([
			{ projects: ["acme-prod"], changes: ["gcloud compute ssh h"] },
		]);
	});

	it("exits 1 for a delete in production, with one line saying why", () => {
		const ran = judged("gcloud compute instances delete x --project acme-prod");
		expect(ran.code).toBe(1);
		expect(ran.stdout).toBe("");
		expect(ran.stderr).toMatch(/^Not run: this deletes.*\n$/);
		expect(ran.stderr.trim().split("\n")).toHaveLength(1);
		expect(recorded()).toEqual([]);
	});

	it("exits 1 for a call that hands the sign-in over", () => {
		const ran = judged("gcloud auth print-access-token");
		expect(ran.code).toBe(1);
		expect(ran.stderr).toMatch(/^Not run: `gcloud auth`/);
	});

	it("reads where gcloud points from the environment it is run in", () => {
		expect(
			judged("gcloud compute instances delete x", {
				CLOUDSDK_CORE_PROJECT: "acme-prod",
			}).code,
		).toBe(1);
		expect(judged("gcloud compute instances delete x").code).toBe(0);
	});

	it("exits 2 when the list can't be read whole, even for a read", () => {
		rmSync(list);
		const ran = judged("gcloud version");
		expect(ran.code).toBe(2);
		expect(ran.stderr).toContain("can't be judged by");
	});

	it("exits 2 with no list named and none in the caller's own settings", () => {
		expect(judge(["--", "gcloud", "version"]).code).toBe(2);
	});

	it("exits 2 when asked wrongly, saying how", () => {
		const ran = judge(["--list", list, "gcloud", "version"]);
		expect(ran.code).toBe(2);
		expect(ran.stderr).toBe(
			"pi-cloud-judge: the program and its arguments go after a `--`\n",
		);
	});

	it("still runs a change whose record can't be written, and says the record is short", () => {
		// Under /proc a folder can never be made, and node's recursive
		// mkdir there never returns: the named record's folder isn't made.
		const ran = judge([
			"--list",
			list,
			"--record",
			"/proc/absent/record.jsonl",
			"--",
			..."gcloud compute ssh h --project acme-prod".split(" "),
		]);
		expect(ran.code).toBe(0);
		expect(ran.stderr).toContain(
			"It couldn't be written to /proc/absent/record.jsonl.",
		);
	});

	it("keeps the guard's own record, under pi's state, when none is named", () => {
		const ran = judge(
			[
				"--list",
				list,
				"--",
				..."gcloud compute ssh h --project acme-prod".split(" "),
			],
			{ XDG_STATE_HOME: join(home, "state") },
		);
		expect(ran.code).toBe(0);
		expect(ran.stderr).not.toContain("couldn't be written");
	});

	it("says how it is asked on --help, and leaves the program's own --help to the program", () => {
		expect(judge(["--help"])).toEqual({
			code: 0,
			stdout: DOOR_HELP,
			stderr: "",
		});
		expect(judged("gcloud --help").stdout).toBe("");
	});
});
