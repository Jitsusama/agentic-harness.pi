/**
 * A vitest reporter for scripts/lent-check-run.sh that writes how many
 * errors a run raised outside any test, as an unhandled rejection or a
 * teardown's throw is, to the file LENT_CHECK_ERRORS names. vitest's JSON
 * report holds only the tests, so once a file failed, the check ran again
 * only the files that failed, and an error from any other was never
 * judged again (1OGSE7's council on #2718, D).
 *
 *   vitest run --reporter=./scripts/lent-check-errors.ts
 *
 * With LENT_CHECK_ERRORS unset it writes nothing, as a run outside the
 * check wants.
 */

import { writeFileSync } from "node:fs";

/** The reporter vitest loads by this file's path. */
export default class UnhandledErrors {
	/** Writes the count of the run's errors outside its tests. */
	onTestRunEnd(_modules: readonly unknown[], errors: readonly unknown[]): void {
		const path = process.env.LENT_CHECK_ERRORS;
		if (path) writeFileSync(path, `${errors.length}\n`);
	}
}
