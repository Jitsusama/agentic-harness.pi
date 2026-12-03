/**
 * pi-cloud-judge as a wrapper runs it: node running the script as its
 * help says to, with a list and a record of the test's own, and
 * nothing of the caller's environment but a PATH and a home.
 */

import { spawnSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DOOR_HELP } from "../../../extensions/production-cloud-guardian/door.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");

/** The words that run it, as its help gives them, from the package's root. */
const RUN = /^ {2}(node .*pi-cloud-judge\.ts) \\$/m.exec(DOOR_HELP)?.[1] ?? "";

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
			sections: {
				"production-cloud": {
					projects: [{ id: "acme-prod", number: "111122223333" }],
				},
			},
		}),
	);
});

afterEach(() => {
	chmodSync(home, 0o700);
	rmSync(home, { recursive: true, force: true });
});

/** A run of pi-cloud-judge with `args`, and `env` laid on a bare one. */
function judge(args: readonly string[], env: Record<string, string> = {}) {
	const [node = "", ...words] = RUN.split(" ");
	const ran = spawnSync(node, [...words, ...args], {
		cwd: ROOT,
		env: { PATH: process.env.PATH, HOME: home, ...env },
		encoding: "utf8",
		timeout: RUN_WITHIN_MS,
	});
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
	it("is run by the words its help gives", () => {
		expect(RUN).toBe(
			"node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/pi-cloud-judge.ts",
		);
	});

	it("exits 0 and says nothing for a read, node's own warnings included", () => {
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

	it("exits 1 for a delete in production, with one line saying why, and records the refusal", () => {
		const ran = judged("gcloud compute instances delete x --project acme-prod");
		expect(ran.code).toBe(1);
		expect(ran.stdout).toBe("");
		expect(ran.stderr).toMatch(/^Not run: this deletes.*\n$/);
		expect(ran.stderr.trim().split("\n")).toHaveLength(1);
		expect(recorded()).toMatchObject([
			{ refused: "grave", call: "gcloud compute instances delete x" },
		]);
	});

	it("exits 1 for a call that hands the sign-in over, and records who asked", () => {
		const ran = judge([
			"--list",
			list,
			"--record",
			record,
			"--caller",
			"lane-1",
			"--",
			"gcloud",
			"auth",
			"print-access-token",
		]);
		expect(ran.code).toBe(1);
		expect(ran.stderr).toMatch(/^Not run: `gcloud auth`/);
		expect(recorded()).toMatchObject([
			{
				caller: "lane-1",
				refused: "sign-in",
				call: "gcloud auth print-access-token",
			},
		]);
	});

	it("exits 1 for a delete that names nothing while gcloud points at production, and 2 while it doesn't", () => {
		expect(
			judged("gcloud compute instances delete x", {
				CLOUDSDK_CORE_PROJECT: "acme-prod",
			}).code,
		).toBe(1);
		const unnamed = judged("gcloud compute instances delete x");
		expect(unnamed.code).toBe(2);
		expect(unnamed.stderr).toContain("add --project=... to it");
	});

	it("exits 2 when the list can't be read whole, even for a read, and records that", () => {
		rmSync(list);
		const ran = judged("gcloud version");
		expect(ran.code).toBe(2);
		expect(ran.stderr).toContain("can't be judged by");
		expect(ran.stderr).toContain("ENOENT");
		expect(recorded()).toMatchObject([{ unjudged: "list" }]);
	});

	it("exits 2 for a program it doesn't judge", () => {
		expect(judged("python3 tidy.py").code).toBe(2);
	});

	it("exits 2 with no list or no record named, whatever the caller's own settings hold", () => {
		expect(judge(["--record", record, "--", "gcloud", "version"]).code).toBe(2);
		expect(judge(["--list", list, "--", "gcloud", "version"]).code).toBe(2);
	});

	it("exits 2 when asked wrongly, saying how", () => {
		const ran = judge(["--list", list, "gcloud", "version"]);
		expect(ran.code).toBe(2);
		expect(ran.stderr).toBe(
			"pi-cloud-judge: the program and its arguments go after a `--`\n",
		);
	});

	it("doesn't run a change whose record can't be written, and makes no folder for it", () => {
		const absent = join(home, "absent", "record.jsonl");
		const ran = judge([
			"--list",
			list,
			"--record",
			absent,
			"--",
			..."gcloud compute ssh h --project acme-prod".split(" "),
		]);
		expect(ran.code).toBe(2);
		expect(ran.stderr).toBe(
			`Not run: this changes production cloud project acme-prod, and the record of it at ${absent} can't be written.\n`,
		);
		expect(existsSync(join(home, "absent")), "the folder was made").toBe(false);
	});

	it("still runs a read whose record couldn't be written, having nothing to record", () => {
		const ran = judge([
			"--list",
			list,
			"--record",
			join(home, "absent", "record.jsonl"),
			"--",
			..."gcloud compute instances list --project acme-prod".split(" "),
		]);
		expect(ran).toEqual({ code: 0, stdout: "", stderr: "" });
	});

	it("keeps a refusal's status when its record can't be written, and says so", () => {
		const ran = judge([
			"--list",
			list,
			"--record",
			join(home, "absent", "record.jsonl"),
			"--",
			"gcloud",
			"auth",
			"login",
		]);
		expect(ran.code).toBe(1);
		expect(ran.stderr).toMatch(/It couldn't be recorded\.\n$/);
	});

	it("says how it is asked on --help alone, and judges a program named beside it", () => {
		expect(judge(["--help"])).toEqual({
			code: 0,
			stdout: DOOR_HELP,
			stderr: "",
		});
		expect(judge(["--help", "--", "gcloud", "auth", "login"]).code).toBe(2);
		expect(judged("gcloud --help")).toEqual({
			code: 0,
			stdout: "",
			stderr: "",
		});
	});
});
