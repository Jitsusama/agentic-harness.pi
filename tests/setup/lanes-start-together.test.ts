// What the process lane's group is for, end to end: vitest itself
// starts the unit and process lanes in one run while the process lane
// is given files to run at once, which it refuses, running no test,
// where the two lanes differ in workers and share a group. A lent
// check starts its first run so. It runs vitest itself, on this
// repo's own config, so it sits in the process lane.
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { isRecord } from "../../lib/internal/record.ts";

const run = promisify(execFile);
const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const VITEST = join(ROOT, "node_modules", ".bin", "vitest");
/** A quick test of the unit lane, and one of the process lane. */
const UNIT = "tests/package/suites/host-suites-run-alone.test.ts";
const PROCESS = "tests/lib/internal/files/remove-tree.test.ts";
/**
 * How long one vitest run of two quick files may take, a few seconds
 * alone, before it is killed, so a starved run says so.
 */
const RUN_MS = 60_000;
/** How much of the end of what vitest printed a failure shows. */
const OUTPUT_SHOWN = 800;

const folders: string[] = [];
afterEach(() => {
	for (const folder of folders.splice(0)) {
		rmSync(folder, { recursive: true, force: true });
	}
});

/**
 * The test files vitest's own report names as passed after one run of
 * both lanes on `files`, the process lane given eight files at once.
 */
async function passedIn(files: readonly string[]): Promise<string[]> {
	// The vitest running this test says so in its environment; the one
	// it starts reads the config afresh, with the count named here.
	const env = Object.fromEntries(
		Object.entries(process.env).filter(
			([name]) => !(name.startsWith("VITEST") || name.startsWith("VITE_")),
		),
	);
	const folder = mkdtempSync(join(tmpdir(), "lanes-start-"));
	folders.push(folder);
	const report = join(folder, "report.json");
	const words = [
		"run",
		"--project",
		"unit",
		"--project",
		"process",
		"--reporter=json",
		`--outputFile.json=${report}`,
		...files,
	];
	await run(VITEST, words, {
		cwd: ROOT,
		env: { ...env, PI_HOST_WORKERS: "8" },
		timeout: RUN_MS,
		killSignal: "SIGKILL",
	}).catch((error: unknown) => {
		const printed =
			isRecord(error) && typeof error.stderr === "string" ? error.stderr : "";
		throw new Error(
			`vitest ${words.join(" ")} failed: ${printed.slice(-OUTPUT_SHOWN)}`,
			{ cause: error },
		);
	});
	const read: unknown = JSON.parse(readFileSync(report, "utf8"));
	const results =
		isRecord(read) && Array.isArray(read.testResults) ? read.testResults : [];
	return results
		.flatMap((one: unknown) =>
			isRecord(one) && one.status === "passed" && typeof one.name === "string"
				? [one.name.slice(ROOT.length + 1)]
				: [],
		)
		.sort();
}

describe("the unit and process lanes, started by vitest in one run with process files to run at once", () => {
	it(
		"both run their tests",
		async () => {
			expect(await passedIn([UNIT, PROCESS])).toEqual([PROCESS, UNIT].sort());
		},
		RUN_MS + 10_000,
	);

	// The unit lane's group is then empty, as when a change reaches
	// process tests alone.
	it(
		"run the process lane's tests where the unit lane has none",
		async () => {
			expect(await passedIn([PROCESS])).toEqual([PROCESS]);
		},
		RUN_MS + 10_000,
	);
});
