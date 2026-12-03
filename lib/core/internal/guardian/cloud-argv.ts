/**
 * The production cloud gate's judgement of a program's own argument
 * list, for a door that stands where the program runs: a wrapper on the
 * far side of `sudo`, which sees the words as the program will get
 * them, whatever started it.
 *
 * The gate reads shell text, and a command a script, an interpreter or
 * a second pi runs never passes a shell the guard reads. At the door
 * there is no shell left to read: the arguments are what runs. They are
 * written back as the shell text that hands over exactly those words,
 * and judged as that, so the door and the guard answer alike for the
 * same call, the scripts a call carries (`gcloud compute ssh
 * --command`) included.
 */

import {
	type CloudJudgement,
	judgeProductionCloud,
	type ProductionFindings,
} from "./production-cloud-gate.ts";

/** A word a shell hands over as written, with no quoting. */
const PLAIN_WORD = /^[A-Za-z0-9_@%+=:,./-]+$/;

/**
 * `argv` as one line of shell text that hands over the same words: a
 * word of plain characters as it is, any other inside single quotes,
 * where nothing is special but the quote itself.
 */
export function shellTextOf(argv: readonly string[]): string {
	return argv
		.map((word) =>
			PLAIN_WORD.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`,
		)
		.join(" ");
}

/**
 * What a program run with `argv`, its own name first, does to
 * production: null when it reaches no production project or only
 * reads, as `judgeProductionCloud` says of the same call typed at a
 * shell.
 */
export function judgeCloudArgv(
	argv: readonly string[],
	judgement: CloudJudgement,
): ProductionFindings | null {
	if (argv.length === 0) return null;
	return judgeProductionCloud(shellTextOf(argv), judgement);
}
