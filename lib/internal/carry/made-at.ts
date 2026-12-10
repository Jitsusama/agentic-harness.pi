/**
 * When a file was made, as far as the machine says.
 *
 * A session's log an arrival placed is a new file, and one a pi here
 * added to is the file that stood, so when the log was made tells the
 * two apart (went.ts). A filesystem that keeps no such time reads as
 * the epoch. A machine given none, as on a kernel without statx or
 * one whose sandbox refuses it, says the time of the last change in
 * its place (stands-as.ts), which every write to the file moves: a
 * log a pi here added to would then read as made since. So a time of
 * making equal to the time of the last change is believed only where
 * the file's folder shows the two apart, as a folder that files were
 * since put in does where the machine says both; elsewhere it counts
 * as not said.
 *
 * What it gives: on such a machine the log is read instead, where a
 * time of last change read as the time of making let a second start
 * open the old log beside the copy about to land. Its cost: one more
 * stat, of the folder, for a file not changed since it was made.
 */

import { lstatSync } from "node:fs";
import { dirname } from "node:path";

/** The two times that tell when what stands at a path was made. */
export interface MadeTimes {
	/** When it was made, as the machine says, in nanoseconds. */
	readonly birthtimeNs: bigint;
	/** When it last changed, in nanoseconds. */
	readonly ctimeNs: bigint;
}

/** The times of what stands at `path`, or nothing where nothing does. */
function timesAt(path: string): MadeTimes | undefined {
	try {
		return lstatSync(path, { bigint: true });
	} catch {
		// Nothing there.
		return undefined;
	}
}

/**
 * When the file at `path` was made, in epoch milliseconds, or nothing
 * where there is none or the machine doesn't say.
 */
export function bornAt(
	path: string,
	timesOf: (path: string) => MadeTimes | undefined = timesAt,
): number | undefined {
	const says = (times: MadeTimes | undefined) =>
		times !== undefined &&
		times.birthtimeNs > 0n &&
		times.birthtimeNs !== times.ctimeNs;
	const file = timesOf(path);
	if (file === undefined || file.birthtimeNs <= 0n) return undefined;
	if (!says(file) && !says(timesOf(dirname(path)))) return undefined;
	return Number(file.birthtimeNs) / 1_000_000;
}
