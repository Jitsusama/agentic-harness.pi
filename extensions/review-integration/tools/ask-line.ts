/**
 * What `runs` says of a change's rounds whose start failed before they
 * opened, as the record of starts keeps them.
 *
 * Apart from `start-spacing.ts`, which keeps that record for any
 * machine, because how a failed start is worded for a person is this
 * tool's.
 */

import { failedInLine } from "../../../lib/core/review/ask/start-spacing.ts";

/**
 * Each round on `change` whose start failed before it opened, as the
 * record kept beside `path` holds it, said one a line with why; nothing
 * when none failed.
 */
export async function lineSaid(
	path: string,
	change: string,
): Promise<string[]> {
	const failed = await failedInLine(path, change);
	return failed.map(
		(start) =>
			`- its start failed at ${start.failedAt}, asked ${start.askedAt} by ${start.by}: ${start.said}`,
	);
}
