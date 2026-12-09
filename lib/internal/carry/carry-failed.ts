/**
 * The word that a session's carry from this machine failed before
 * anything started on the machine it was for.
 *
 * A carry writes a session's done file and closes it; its node pushes
 * what the carry wrote and shares it only after. On 8 December a push
 * failed there: nothing had started anywhere, yet the done file stood,
 * so every start of the session here was turned away as one that runs
 * elsewhere (went.ts), and a session that ran nowhere could be opened
 * only by hand. The carry itself can't say it: it is over before the
 * push begins, and a push isn't told which sessions its carry closed.
 *
 * So the node says it. Where a carry it ordered fails at its push or
 * its share, it writes `<session>.carry-failed.json` beside each done
 * file that carry pushed, in this machine's own handover folder
 * (handover.ts): one JSON object naming the `session`, the `step`,
 * `push` or `share`, and as `done` the stamp that done file holds as
 * when it was written (its `at`), with the `carry`, the machine it was
 * `to` and the time `at` for whoever reads it; the window that waits on
 * the carry reads that time, to promise no start its node no longer
 * makes (carried-join.ts). The node takes every
 * such word in the folder away before it pushes that folder again.
 *
 * It is believed where it names the session, its step is one of those
 * two, after which nothing was started, and its `done` is the stamp of
 * the done file it lies beside, letter for letter. File times tie no
 * word to a carry: a push that times out says so late, after a later
 * carry of the session wrote its own done file and went; a clock set
 * back, or a done file put back by copy, turns the two round. A done
 * file with no stamp, as an older harness wrote one, is answered by no
 * word.
 *
 * The folder takes files from commands run under a fence, as the
 * arrival record that also says a session is back does, so the word
 * adds no trust that wasn't there: only a plain file is read, never
 * what a link leads to. It lets a start in (went.ts), and lets a
 * session its close left open here take prompts again, which lets go
 * its hold on its doors and sets its done file aside (mesh-workflow's
 * carrying.ts), as removing the done file never did. No command, path
 * or flag is taken from it, and nothing is started on its say-so
 * here.
 */

import { join } from "node:path";
import { readPlain } from "../../core/work/plain-file.ts";
import { isRecord } from "../record.ts";

/** What the word's file is named after its session's id. */
const CARRY_FAILED = ".carry-failed.json";

/** The steps of a carry after which nothing was started anywhere. */
const STEPS = ["push", "share"] as const;

/** The step a carry failed at, before anything started. */
export type FailedStep = (typeof STEPS)[number];

/** The most of a word read: far past any a node writes. */
const WORD_LIMIT = 64 * 1024;

/** The word for `session` in the handover folder `dir`. */
export function carryFailedFileOf(dir: string, session: string): string {
	return join(dir, `${session}${CARRY_FAILED}`);
}

/**
 * The step the word in `dir` says the carry of `session` failed at,
 * where it is believed of the done file beside it, whose stamp is
 * `done`; nothing where none lies there, the done file holds no stamp,
 * or the word answers another done file, another session or a step a
 * start may have followed.
 */
export function carryFailedOf(
	dir: string,
	session: string,
	done: unknown,
): FailedStep | undefined {
	return carryFailedWordOf(dir, session, done)?.step;
}

/** A word that is believed: the step, and when its node said so. */
export interface FailedWord {
	readonly step: FailedStep;
	/** Its `at`, in epoch milliseconds, where that reads as a time. */
	readonly said?: number;
}

/**
 * What {@link carryFailedOf} answers, with when the word was said
 * where it holds that: its node acts on a word only for so long, so
 * what is promised of one depends on its age.
 */
export function carryFailedWordOf(
	dir: string,
	session: string,
	done: unknown,
): FailedWord | undefined {
	if (typeof done !== "string" || done === "") return undefined;
	let word: unknown;
	try {
		word = JSON.parse(
			readPlain(carryFailedFileOf(dir, session), WORD_LIMIT) ?? "",
		);
	} catch {
		// No word that can be read.
		return undefined;
	}
	if (!isRecord(word)) return undefined;
	if (word.session !== session || word.done !== done) return undefined;
	const step = STEPS.find((one) => one === word.step);
	if (step === undefined) return undefined;
	const said = typeof word.at === "string" ? Date.parse(word.at) : Number.NaN;
	return Number.isNaN(said) ? { step } : { step, said };
}
