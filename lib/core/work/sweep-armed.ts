/**
 * Whether the machine has armed an act a sweep must not slow.
 *
 * A sweep reads the disk hard for most of an hour, and a switch of the
 * machine to a new build, or a node's take of one, waits for a quiet
 * disk before it starts. On 6 December a switch carrying a day's fixes
 * waited on a pass twice in one evening. Whoever arms such an act lays
 * a file, and a sweep that finds it takes nothing more: the next run
 * goes on from what is left.
 *
 * The file is `integration/armed` under the user's runtime folder, or
 * the one {@link ARMED_FILE} names. It counts while it stands and was
 * written within {@link ARMED_FOR_MS}, so one a crash left can't stop
 * the sweep for good. Its first line, `switch|take EPOCH WHY`, is read
 * only to say in the sweep's log what it stood down for.
 */

import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** The environment variable naming the armed file, over the default. */
export const ARMED_FILE = "PI_SWEEP_ARMED";

/** How long after it was written an armed file counts. */
export const ARMED_FOR_MS = 2 * 60 * 60 * 1000;

/** How much of the file's why a log line carries. */
const WHY_CHARS = 80;

/** The file's first line: the act, when it was armed, and why. */
const ARMED_LINE = /^(switch|take)\s+\d+\s*(.*)$/;

/** Where the armed file is, or nothing where no place is known. */
function armedPath(env: NodeJS.ProcessEnv): string | undefined {
	const named = env[ARMED_FILE];
	if (named) return named;
	const runtime = env.XDG_RUNTIME_DIR;
	return runtime ? join(runtime, "integration", "armed") : undefined;
}

/**
 * The act the machine has armed at `now`, in words for a log line, as
 * `an armed switch (WHY)`; nothing where none is. The file standing is
 * the sign, so one whose line can't be read or isn't in its form still
 * counts, as `an armed act`.
 */
export function armedAct(
	env: NodeJS.ProcessEnv,
	now: number,
): string | undefined {
	const path = armedPath(env);
	if (path === undefined) return undefined;
	try {
		if (now - statSync(path).mtimeMs >= ARMED_FOR_MS) return undefined;
	} catch {
		// No file there, or a folder above it that can't be searched:
		// nothing is armed that this sweep can know of.
		return undefined;
	}
	const said = ARMED_LINE.exec(firstLine(path));
	if (said === null) return "an armed act";
	const why = (said[2] ?? "").replace(/[^ -~]/g, "").trim();
	return why === ""
		? `an armed ${said[1]}`
		: `an armed ${said[1]} (${why.slice(0, WHY_CHARS)})`;
}

/** The first line of the file at `path`, or nothing where it can't be read. */
function firstLine(path: string): string {
	try {
		return readFileSync(path, "utf8").split("\n", 1)[0] ?? "";
	} catch {
		// It stands, which is the sign; what it holds is only for the log.
		return "";
	}
}
