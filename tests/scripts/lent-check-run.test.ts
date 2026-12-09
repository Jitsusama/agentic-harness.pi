/**
 * lent-check-run.sh's judging as a lent builder runs it: bash running the
 * script as it stands, in a clone holding two commits, the base and a
 * change, with a stand-in pnpm (lent-check-run-pnpm.sh) whose vitest
 * fails what each case's scenario names for each run. A test file that
 * fails runs again, then at the base, then alone at both, twice, and a
 * run with errors outside any test runs again the files they came from,
 * or every test where vitest names none; nothing drove
 * that flow before (1OGSE7's councils on #2718, F, and #2728, E).
 */

import { execFile } from "node:child_process";
import {
	chmodSync,
	copyFileSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { isRecord } from "../../lib/internal/record.ts";
import {
	bareOrigin,
	cloneAt,
	folder,
	removeAll,
} from "../lib/internal/carry/support/machines.ts";
import { git } from "../support/git-fixture.ts";
// Imported only to be named, so `--changed` runs this file when one of
// them changes alone; the clone runs copies of them.
import "../../scripts/lent-check-failed.ts";
import "../../scripts/lent-check-run.sh";
import "./lent-check-run-pnpm.sh";

const run = promisify(execFile);
const ROOT = join(import.meta.dirname, "..", "..");
const STAND_IN = join(import.meta.dirname, "lent-check-run-pnpm.sh");
/** What the run script reads, copied into the clone at its base. */
const COPIED = [
	"scripts/lent-check-run.sh",
	"scripts/lent-check-failed.ts",
	"lib/internal/record.ts",
];
/** The cores the clone's stand-in `nproc` says the machine has. */
const CORES = 12;
/** A case that fails, as a scenario names it. */
const FAILS = "tests/a.test.ts|a case|expected 1 to be 2\n";

const made: string[] = [];
afterEach(() => {
	removeAll(made);
});

/**
 * A clone at a change on its base, and a stand-in pnpm and nproc before
 * all else.
 */
async function repository() {
	const origin = await bareOrigin(made);
	const checkout = await cloneAt(origin, join(folder(made, "clone"), "h"));
	for (const file of COPIED) {
		mkdirSync(dirname(join(checkout, file)), { recursive: true });
		copyFileSync(join(ROOT, file), join(checkout, file));
	}
	await git(checkout, "add", ...COPIED);
	await git(checkout, "commit", "-q", "-m", "base");
	const base = await git(checkout, "rev-parse", "HEAD");
	writeFileSync(join(checkout, "change.txt"), "change\n");
	await git(checkout, "add", "change.txt");
	await git(checkout, "commit", "-q", "-m", "change");
	const bin = folder(made, "bin");
	writeFileSync(
		join(bin, "pnpm"),
		`#!/usr/bin/env bash\nexec bash ${STAND_IN} "$@"\n`,
	);
	chmodSync(join(bin, "pnpm"), 0o755);
	writeFileSync(join(bin, "nproc"), `#!/usr/bin/env bash\necho ${CORES}\n`);
	chmodSync(join(bin, "nproc"), 0o755);
	return { checkout, base, bin, scenario: folder(made, "scenario") };
}

/**
 * What the run script answers where each run `stages` names fails what
 * its text says: its exit, what it said, and the stages that ran.
 */
async function judged(
	stages: Record<string, string>,
	given: NodeJS.ProcessEnv = {},
): Promise<{
	code: number;
	said: string;
	ran: string[];
	asked: (stage: string) => string;
	workers: (stage: string) => string;
}> {
	const on = await repository();
	for (const [stage, text] of Object.entries(stages))
		writeFileSync(join(on.scenario, stage), text);
	const env: NodeJS.ProcessEnv = {
		PATH: `${on.bin}:${process.env.PATH ?? ""}`,
		LENT_CHECK_INSIDE: "1",
		SCEN: on.scenario,
		GIT_CONFIG_GLOBAL: "/dev/null",
		GIT_CONFIG_NOSYSTEM: "1",
		...given,
	};
	let code = 0;
	let said: string;
	try {
		const { stdout, stderr } = await run(
			"bash",
			["scripts/lent-check-run.sh", on.base],
			{ cwd: on.checkout, env },
		);
		said = stdout + stderr;
	} catch (error) {
		if (!isRecord(error)) throw error;
		code = typeof error.code === "number" ? error.code : -1;
		said = `${String(error.stdout ?? "")}${String(error.stderr ?? "")}`;
	}
	const ran = readFileSync(join(on.scenario, "log"), "utf8")
		.split("\n")
		.filter(Boolean);
	const asked = (stage: string) =>
		readFileSync(join(on.scenario, `asked-${stage}`), "utf8").trim();
	const workers = (stage: string) =>
		readFileSync(join(on.scenario, `workers-${stage}`), "utf8").trim();
	return { code, said, ran, asked, workers };
}

describe("lent-check-run.sh", () => {
	it("passes where nothing fails, running the changed tests and the package rules once", async () => {
		const answered = await judged({});

		expect(answered.code, answered.said).toBe(0);
		expect(answered.ran).toEqual(["head", "package"]);
		expect(answered.said).toContain("lent-check-run: passed");
	});

	it("passes a file that fails once and passes when it runs again", async () => {
		const answered = await judged({ head: FAILS });

		expect(answered.code, answered.said).toBe(0);
		expect(answered.ran).toEqual(["head", "head-again", "package"]);
	});

	it("passes a failure the base shares", async () => {
		const answered = await judged({
			head: FAILS,
			"head-again": FAILS,
			base: FAILS,
		});

		expect(answered.code, answered.said).toBe(0);
		expect(answered.ran).toEqual(["head", "head-again", "base", "package"]);
		expect(answered.said).toContain("nothing fails here that passes at");
	});

	it("fails what fails alone at the head twice and not at the base", async () => {
		const answered = await judged({
			head: FAILS,
			"head-again": FAILS,
			"head-alone": FAILS,
			"head-alone-again": FAILS,
		});

		expect(answered.code, answered.said).toBe(1);
		expect(answered.ran).toEqual([
			"head",
			"head-again",
			"base",
			"head-alone",
			"base-alone",
			"head-alone-again",
			"base-alone",
		]);
		expect(answered.said).toContain("tests/a.test.ts > a case");
		expect(answered.said).toContain("those fail here alone, twice");
	});

	it("passes what fails alone at the head only once", async () => {
		const answered = await judged({
			head: FAILS,
			"head-again": FAILS,
			"head-alone": FAILS,
		});

		expect(answered.code, answered.said).toBe(0);
		expect(answered.ran).toContain("head-alone-again");
	});

	it("runs again alone only the files errors outside any test came from, and passes when none come again", async () => {
		const answered = await judged({
			"head.errors": "2\n",
			"head.from": "tests/b.test.ts\ntests/b.test.ts\n",
		});

		expect(answered.code, answered.said).toBe(0);
		expect(answered.ran).toEqual(["head", "head-errors", "package"]);
		expect(answered.said).toContain(
			"2 errors came outside any test, from 1 test files, which run again alone",
		);
		expect(answered.asked("head-errors")).toMatch(
			/--no-file-parallelism tests\/b\.test\.ts$/,
		);
	});

	it("runs every test again after errors outside any test that vitest names no file for", async () => {
		const answered = await judged({
			"head.errors": "2\n",
			"head.from": "tests/b.test.ts\n?\n",
		});

		expect(answered.code, answered.said).toBe(0);
		expect(answered.ran).toEqual(["head", "head-errors", "package"]);
		expect(answered.said).toContain(
			"from no file vitest names, so every test runs again",
		);
		expect(answered.asked("head-errors")).toMatch(/--changed [0-9a-f]{40}$/);
	});

	it("fails errors outside any test that come again, beside a file that only lost a race", async () => {
		const answered = await judged({
			head: FAILS,
			"head.errors": "1\n",
			"head-errors.errors": "1\n",
		});

		expect(answered.code, answered.said).toBe(1);
		expect(answered.ran).toEqual([
			"head",
			"head-again",
			"head-errors",
			"base-errors",
		]);
		expect(answered.said).toContain("1 errors came outside any test again");
		expect(answered.said).toContain("raises none of them");
	});

	// 5 December: a shell that set PI_HOST_WORKERS had vitest refuse to
	// run its two lanes together, at the head and the base alike, and five
	// gate runs read that as errors the base shares.
	it("fails a vitest that failed before it ran any test, whatever the base does", async () => {
		const answered = await judged({
			"head.none": "",
			"head.errors": "1\n",
			"head-errors.none": "",
			"head-errors.errors": "1\n",
			"base-errors.errors": "1\n",
		});

		expect(answered.code, answered.said).toBe(1);
		expect(answered.ran, "judged at once, never beside the base").toEqual([
			"head",
		]);
		expect(answered.said).toContain(
			"vitest failed before it ran any test, so nothing was checked",
		);
	});

	// Until 9 December every run went without the count, so a change that
	// reached every test ran the process lane a file at a time: about 52
	// minutes, against under 12 for the two lanes run apart.
	it("gives each judging's first run a process file for each two cores to run at once", async () => {
		const answered = await judged({});

		expect(answered.code, answered.said).toBe(0);
		expect(answered.workers("head")).toBe(String(CORES / 2));
		expect(answered.workers("package")).toBe(String(CORES / 2));
		expect(answered.said).toContain(
			`lent-check-run: a first run's process files run ${CORES / 2} at once, one for each two of ${CORES} cores, which vitest.config.ts caps`,
		);
	});

	it("gives them the count its shell names instead, where it names one", async () => {
		const answered = await judged({}, { PI_HOST_WORKERS: "3" });

		expect(answered.code, answered.said).toBe(0);
		expect(answered.workers("head")).toBe("3");
		expect(answered.workers("package")).toBe("3");
		expect(answered.said).toContain(
			"lent-check-run: a first run's process files run 3 at once, as its shell names, which vitest.config.ts caps",
		);
	});

	// Spliced into the words that start vitest, a count of two words
	// would have `env` run the second in vitest's place.
	it("counts the cores instead where its shell names what is no count", async () => {
		const counts: string[] = [];
		for (const named of ["2 true", "0", "many", "-4", ""]) {
			const answered = await judged({}, { PI_HOST_WORKERS: named });
			expect(answered.code, answered.said).toBe(0);
			counts.push(answered.workers("head"));
		}

		expect(counts).toEqual(new Array(5).fill(String(CORES / 2)));
	});

	// What failed is judged as it always ran, the process lane a file at
	// a time, and the base's own config may not let the two lanes run
	// together with a count at all.
	it("gives no count to a run of what failed, at the head or the base", async () => {
		const answered = await judged(
			{
				head: FAILS,
				"head-again": FAILS,
				"head-alone": FAILS,
				"head-alone-again": FAILS,
			},
			// A count of the script's own name, as a shell might hold.
			{ PI_HOST_WORKERS: "3", at_once: "9" },
		);

		expect(answered.code, answered.said).toBe(1);
		expect(
			["head", "head-again", "base", "head-alone", "base-alone"].map(
				answered.workers,
			),
		).toEqual(["3", "unset", "unset", "unset", "unset"]);
		expect(answered.workers("head-alone-again")).toBe("unset");
	});

	// Errors that come again are looked for at the base, which runs
	// without a count, so the head's run of them goes without one too:
	// errors that only a loaded lender raises would otherwise count
	// against the head alone.
	it("gives no count to every test run again after errors vitest names no file for, at the head or the base", async () => {
		const answered = await judged({
			"head.errors": "2\n",
			"head.from": "?\n",
			"head-errors.errors": "2\n",
			"base-errors.errors": "2\n",
		});

		expect(answered.code, answered.said).toBe(0);
		expect(answered.workers("head")).toBe(String(CORES / 2));
		expect(answered.workers("head-errors")).toBe("unset");
		expect(answered.workers("base-errors")).toBe("unset");
	});

	it("gives no count to the files errors came from, which run again alone", async () => {
		const answered = await judged({
			"head.errors": "2\n",
			"head.from": "tests/b.test.ts\n",
		});

		expect(answered.code, answered.said).toBe(0);
		expect(answered.workers("head-errors")).toBe("unset");
	});

	it("lets errors outside any test that the base raises as well count against neither", async () => {
		const answered = await judged({
			"head.errors": "1\n",
			"head.from": "tests/b.test.ts\n",
			"head-errors.errors": "1\n",
			"base-errors.errors": "3\n",
		});

		expect(answered.code, answered.said).toBe(0);
		expect(answered.ran).toEqual([
			"head",
			"head-errors",
			"base-errors",
			"package",
		]);
		expect(answered.said).toContain("raises errors outside any test as well");
		expect(
			answered.asked("base-errors"),
			"the base runs the same files",
		).toMatch(/--no-file-parallelism tests\/b\.test\.ts$/);
	});
});
