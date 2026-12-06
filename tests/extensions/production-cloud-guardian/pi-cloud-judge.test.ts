/**
 * pi-cloud-judge as a wrapper runs it: node running the script as its
 * help says to, with a list and a record of the test's own, and
 * nothing of the caller's environment but a PATH and a home.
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
		.split("\n")
		.filter((line) => line !== "")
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

	it("exits 0 for a delete in production the person granted ahead, says why, and records it", () => {
		const call = "gcloud compute instances delete x --project=acme-prod";
		const [program, ...words] = call.split(" ");
		const granted = join(home, "granted.json");
		const grant = {
			program,
			words,
			project: "acme-prod",
			said: new Date(Date.now() - 60_000).toISOString(),
			until: new Date(Date.now() + 3_600_000).toISOString(),
			why: "retiring x",
		};
		writeFileSync(granted, JSON.stringify({ granted: [grant] }));
		const own = ["--list", list, "--record", record, "--granted", granted];

		const ran = judge([...own, "--", program ?? "", ...words]);
		expect(ran).toEqual({
			code: 0,
			stdout: "",
			stderr:
				"Recorded: a change in production cloud project acme-prod (gcloud compute instances delete x), granted ahead: retiring x.\n",
		});
		expect(judge([...own, "--", program ?? "", ...words, "y"]).code).toBe(1);
		expect(recorded()).toMatchObject([
			{ changes: ["gcloud compute instances delete x"], granted: "retiring x" },
			{ refused: "grave" },
		]);
	});

	it("exits 0 for a call that prints a token to its caller, says nothing, and records who asked", () => {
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
		expect(ran).toEqual({ code: 0, stdout: "", stderr: "" });
		expect(recorded()).toMatchObject([
			{
				caller: "lane-1",
				handed: "token",
				call: "gcloud auth print-access-token",
			},
		]);
	});

	it("exits 1 for a call that replaces the sign-in, and records who asked", () => {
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
			"login",
		]);
		expect(ran.code).toBe(1);
		expect(ran.stderr).toMatch(/^Not run: `gcloud auth`/);
		expect(recorded()).toMatchObject([
			{
				caller: "lane-1",
				refused: "sign-in",
				call: "gcloud auth login",
			},
		]);
	});

	it("exits 1 for a delete that names nothing while gcloud points at production, and 0 while it doesn't", () => {
		expect(
			judged("gcloud compute instances delete x", {
				CLOUDSDK_CORE_PROJECT: "acme-prod",
			}).code,
		).toBe(1);
		expect(judged("gcloud compute instances delete x")).toMatchObject({
			code: 0,
			stderr: "",
		});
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

	it("runs nothing while its record can't be opened, a read included, and makes no folder for it", () => {
		const absent = join(home, "absent", "record.jsonl");
		const into = ["--list", list, "--record", absent, "--"];

		const read = judge([
			...into,
			..."gcloud compute instances list --project acme-prod".split(" "),
		]);
		const refusal = judge([...into, "gcloud", "auth", "login"]);

		const stderr = `Not run: the record at ${absent} can't be opened to read its end and add a line (ENOENT), so no cloud call passes here.\n`;
		expect(read).toEqual({ code: 2, stdout: "", stderr });
		expect(refusal).toEqual({ code: 2, stdout: "", stderr });
		expect(existsSync(join(home, "absent")), "the folder was made").toBe(false);
	});

	it("says it failed, runs nothing and keeps as much, where judging breaks", () => {
		// Nothing a caller says is known to break it, so node is made to:
		// a word is read by patterns, and this one's reading throws.
		const hook = join(home, "break.cjs");
		writeFileSync(
			hook,
			[
				"const test = RegExp.prototype.test;",
				"RegExp.prototype.test = function (text) {",
				'	if (text === "break-here") throw new TypeError("gcloud break-here");',
				"	return test.call(this, text);",
				"};",
			].join("\n"),
		);

		const ran = judged("gcloud break-here", {
			NODE_OPTIONS: `--require ${hook}`,
		});

		expect(ran).toEqual({
			code: 2,
			stdout: "",
			stderr: "pi-cloud-judge: it failed to judge (TypeError)\n",
		});
		expect(recorded()).toEqual([
			{ at: expect.any(String), unjudged: "failed", error: "TypeError" },
		]);
	});

	// /dev/full opens and then takes no line, as a full disk does.
	const full = existsSync("/dev/full");

	it.skipIf(!full)(
		"doesn't run a change whose line the record won't take",
		() => {
			const ran = judge([
				"--list",
				list,
				"--record",
				"/dev/full",
				"--",
				..."gcloud compute ssh h --project acme-prod".split(" "),
			]);
			expect(ran.code).toBe(2);
			expect(ran.stderr).toBe(
				"Not run: this changes production cloud project acme-prod, and the record of it at /dev/full can't be written.\n",
			);
		},
	);

	it.skipIf(!full)(
		"doesn't run a call that prints a token whose line the record won't take",
		() => {
			const ran = judge([
				"--list",
				list,
				"--record",
				"/dev/full",
				"--",
				..."gcloud auth print-access-token".split(" "),
			]);
			expect(ran.code).toBe(2);
			expect(ran.stderr).toBe(
				"Not run: this prints a token of the sign-in's, and the record of it at /dev/full can't be written.\n",
			);
		},
	);

	it.skipIf(!full)(
		"keeps a refusal's status when the record won't take its line, and says so",
		() => {
			const ran = judge([
				"--list",
				list,
				"--record",
				"/dev/full",
				"--",
				"gcloud",
				"auth",
				"login",
			]);
			expect(ran.code).toBe(1);
			expect(ran.stderr).toMatch(/It couldn't be recorded\.\n$/);
		},
	);

	it("keeps each call's line after the last, a second try that couldn't be judged left out", () => {
		judged("gcloud auth login");
		judged("gcloud auth print-access-token");
		judged("gcloud auth print-access-token");
		judged("gcloud compute ssh h --project acme-prod");
		judged("kubectl --context=a --context=b delete ns x");
		judged("kubectl --context=a --context=b delete ns x");

		expect(recorded()).toMatchObject([
			{ refused: "sign-in", call: "gcloud auth login" },
			{ handed: "token", call: "gcloud auth print-access-token" },
			{ handed: "token", call: "gcloud auth print-access-token" },
			{ projects: ["acme-prod"], changes: ["gcloud compute ssh h"] },
			{ unjudged: "words", call: "kubectl delete ns x" },
		]);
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
