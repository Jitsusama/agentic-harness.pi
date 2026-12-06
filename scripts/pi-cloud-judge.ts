/**
 * pi-cloud-judge: the production cloud guard's judgement of one cloud
 * call, for a wrapper that stands where the program runs and asks with
 * the arguments the program is about to get
 * (extensions/production-cloud-guardian/door.ts says the whole of it):
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON \
 *     scripts/pi-cloud-judge.ts --list FILE --record FILE [--granted FILE]
 *     [--caller NAME] -- PROGRAM [ARGUMENT...]
 *
 * It exits 0 when the program may run, 1 when the call deletes, or
 * changes access or keys, in a production project, or would replace
 * the sign-in, send it elsewhere or start a program as its keeper, and
 * 2 when it can't judge. A caller
 * runs the program only on 0: node's own failure to start the script
 * is none of these and is no leave to run either. One line on stderr
 * says why not, or that a production change was recorded; stdout stays
 * empty but for `--help`.
 *
 * The record is the one thing the person it is for sees, since the
 * line on stderr goes to the caller. So a call that is refused, can't
 * be judged or prints a token to its caller is recorded too, the last
 * without a word on stderr, since a program reads what it prints. And
 * while the record can't be
 * written no call is run, a read included: a record that had failed
 * quietly would be found out only by the callers it is there to watch. The record's folder is never made here: a folder
 * made wherever a word points never returns under /proc, where node's
 * recursive mkdir retries without end.
 */

import {
	DOOR_HELP,
	doorAsked,
	doorFailureLine,
	doorRecordLine,
	doorVerdict,
	keepInRecord,
	recordedLine,
	recordRefuses,
} from "../extensions/production-cloud-guardian/door.ts";
import { readCloudAmbient } from "../lib/core/internal/guardian/cloud-ambient.ts";

/** The status of a call that mustn't run for what it does. */
const REFUSED = 1;

/** The status of a call that couldn't be judged. */
const UNJUDGED = 2;

/** The judge's answer: its status, and what it says on each stream. */
interface Answer {
	readonly status: number;
	readonly stdout?: string;
	readonly stderr?: string;
}

function judged(words: readonly string[]): Answer {
	const asked = doorAsked(words);
	if ("help" in asked) return { status: 0, stdout: DOOR_HELP };
	if ("wrong" in asked) {
		return { status: UNJUDGED, stderr: `pi-cloud-judge: ${asked.wrong}` };
	}
	const closed = recordRefuses(asked.record);
	if (closed !== undefined) {
		return {
			status: UNJUDGED,
			stderr: `Not run: the record at ${asked.record} can't be opened to read its end and add a line (${closed}), so no cloud call passes here.`,
		};
	}
	const now = new Date();
	const verdict = doorVerdict(
		asked.argv,
		asked.list,
		readCloudAmbient(),
		asked.granted === undefined ? undefined : { granted: asked.granted, now },
	);
	const line = doorRecordLine(verdict, asked.argv, now, asked.caller);
	const kept = line === undefined || keepInRecord(asked.record, line);
	if (!verdict.run) {
		return {
			status: verdict.refused ? REFUSED : UNJUDGED,
			stderr: `${verdict.why}${kept ? "" : " It couldn't be recorded."}`,
		};
	}
	if (verdict.handed === true) {
		return kept
			? { status: 0 }
			: {
					status: UNJUDGED,
					stderr: `Not run: this prints a token of the sign-in's, and the record of it at ${asked.record} can't be written.`,
				};
	}
	if (verdict.recorded === undefined) return { status: 0 };
	return kept
		? {
				status: 0,
				stderr: recordedLine(
					verdict.recorded,
					verdict.call ?? "",
					verdict.granted,
				),
			}
		: {
				status: UNJUDGED,
				stderr: `Not run: this changes production cloud project ${verdict.recorded.projects.join(", ")}, and the record of it at ${asked.record} can't be written.`,
			};
}

/**
 * The answer where judging broke: the call wasn't judged, and a caller
 * is told the error's name alone, since its words may hold the call's.
 * The record keeps as much where it can, so a judge that breaks on
 * every call is found there as well as by its callers.
 */
function failed(words: readonly string[], error: unknown): Answer {
	let kept = false;
	try {
		const asked = doorAsked(words);
		kept =
			"record" in asked &&
			keepInRecord(
				asked.record,
				doorFailureLine(error, new Date(), asked.caller),
			);
	} catch {
		// Said below either way.
	}
	const name = error instanceof Error ? error.name : typeof error;
	return {
		status: UNJUDGED,
		stderr: `pi-cloud-judge: it failed to judge (${name})${kept ? "" : ", and that couldn't be recorded"}`,
	};
}

let answer: Answer;
try {
	answer = judged(process.argv.slice(2));
} catch (error) {
	answer = failed(process.argv.slice(2), error);
}
if (answer.stdout !== undefined) process.stdout.write(answer.stdout);
if (answer.stderr !== undefined) process.stderr.write(`${answer.stderr}\n`);
process.exit(answer.status);
