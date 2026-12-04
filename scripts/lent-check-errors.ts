/**
 * A vitest reporter for scripts/lent-check-run.sh that writes how many
 * errors a run raised outside any test, as an unhandled rejection or a
 * teardown's throw is, to the file LENT_CHECK_ERRORS names. vitest's JSON
 * report holds only the tests, so once a file failed, the check ran again
 * only the files that failed, and an error from any other was never
 * judged again (1OGSE7's council on #2718, D).
 *
 * Beside it, in that name with `.from` added, go the test files the
 * errors came from, as vitest names each while it runs, a line each,
 * relative to the run's folder so the base's checkout reads them alike;
 * an error vitest names no file for is a `?` line. The check runs only
 * those files again, since running every test again took a lent run past
 * its 2400 s wall (lent-c18, 3 December).
 *
 *   vitest run --reporter=./scripts/lent-check-errors.ts
 *
 * With LENT_CHECK_ERRORS unset it writes nothing, as a run outside the
 * check wants.
 */

import { writeFileSync } from "node:fs";
import { relative } from "node:path";
import { isRecord } from "../lib/internal/record.ts";

/** The line for an error that vitest names no test file for. */
const FROM_NO_FILE = "?";

/** The reporter vitest loads by this file's path. */
export default class UnhandledErrors {
	/** Writes the count of the run's errors outside its tests, and where each came from. */
	onTestRunEnd(_modules: readonly unknown[], errors: readonly unknown[]): void {
		const path = process.env.LENT_CHECK_ERRORS;
		if (!path) return;
		const from = errors.map(fileOf);
		writeFileSync(`${path}.from`, from.map((file) => `${file}\n`).join(""));
		writeFileSync(path, `${errors.length}\n`);
	}
}

/** The test file vitest was running when `error` came, or `?`. */
function fileOf(error: unknown): string {
	const file = isRecord(error) ? error.VITEST_TEST_PATH : undefined;
	return typeof file === "string" && file !== ""
		? relative(process.cwd(), file)
		: FROM_NO_FILE;
}
