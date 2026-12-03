/**
 * pi-cloud-judge: the production cloud guard's judgement of one cloud
 * call, for a wrapper that stands where the program runs and asks with
 * the arguments the program is about to get
 * (extensions/production-cloud-guardian/door.ts says the whole of it):
 *
 *   node scripts/pi-cloud-judge.ts [--list FILE] [--record FILE]
 *     -- PROGRAM [ARGUMENT...]
 *
 * It exits 0 when the program may run, 1 when the call deletes, or
 * changes access or keys, in a production project, or would hand the
 * sign-in itself to its caller, and 2 when it can't judge: asked wrongly, or a list of production projects it can't read
 * whole. A caller runs the program only on 0. One line on stderr says
 * why not, or that a production change was recorded; stdout stays
 * empty but for `--help`. A change that can't be recorded still runs,
 * and stderr says the record failed. A record the caller names is
 * written in a folder that is already there; only the guard's own
 * record has its folder made.
 */

import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import {
	DOOR_HELP,
	doorAsked,
	doorVerdict,
	recordedLine,
} from "../extensions/production-cloud-guardian/door.ts";
import {
	recordLine,
	recordPath,
} from "../extensions/production-cloud-guardian/record.ts";
import { readCloudAmbient } from "../lib/core/internal/guardian/cloud-ambient.ts";
import { packageConfigPath } from "../lib/internal/paths.ts";

/** The status of a call that mustn't run for what it does. */
const REFUSED = 1;

/** The status of a call that couldn't be judged. */
const UNJUDGED = 2;

const asked = doorAsked(process.argv.slice(2));
if ("help" in asked) {
	process.stdout.write(DOOR_HELP);
	process.exit(0);
}
if ("wrong" in asked) {
	process.stderr.write(`pi-cloud-judge: ${asked.wrong}\n`);
	process.exit(UNJUDGED);
}
const verdict = doorVerdict(
	asked.argv,
	asked.list ?? packageConfigPath(),
	readCloudAmbient(),
);
if (!verdict.run) {
	process.stderr.write(`${verdict.why}\n`);
	process.exit(verdict.refused ? REFUSED : UNJUDGED);
}
if (verdict.recorded !== undefined) {
	const record = asked.record ?? recordPath();
	let kept = true;
	try {
		// A folder is made only for the guard's own record, under pi's
		// state: making one wherever a caller points never returns under
		// /proc, where node's recursive mkdir retries without end.
		if (asked.record === undefined) {
			mkdirSync(dirname(record), { recursive: true });
		}
		appendFileSync(record, `${recordLine(verdict.recorded, new Date())}\n`);
	} catch {
		// The change still runs, as it does past the guard in a session;
		// the line below says the record is short of it.
		kept = false;
	}
	process.stderr.write(
		`${recordedLine(verdict.recorded)}${kept ? "" : ` It couldn't be written to ${record}.`}\n`,
	);
}
process.exit(0);
