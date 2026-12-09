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

import { lstatSync } from "node:fs";
import { join } from "node:path";
import { readPlainSaying } from "../../core/work/plain-file.ts";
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
	const weighed = weighedWord(dir, session, done);
	return typeof weighed === "string" ? undefined : weighed;
}

/**
 * Why what lies under the word's name in `dir` isn't believed of
 * `session`'s done file stamped `done`; nothing where nothing lies
 * there, or the word there is believed. A session turned away though
 * its node wrote a word is otherwise told nothing of that word, and
 * whoever looks finds a file that reads as if it should have counted.
 *
 * The reason is one of this file's own few, never a letter of the
 * word: a fenced command can write that name, and what it wrote
 * would be said to a person as this machine's.
 */
export function carryFailedDoubtOf(
	dir: string,
	session: string,
	done: unknown,
): string | undefined {
	const weighed = weighedWord(dir, session, done);
	return typeof weighed === "string" ? weighed : undefined;
}

/**
 * What a line says of a word that isn't believed for why `doubted`
 * ({@link carryFailedDoubtOf}), led by a space; nothing for none.
 */
export function doubtSaid(doubted: string | undefined): string {
	if (doubted === undefined) return "";
	return ` A word that this carry failed lies beside its done file and isn't believed: ${doubted}.`;
}

/**
 * What a node names the file it keeps all a failed pi-carry said in,
 * in the handover folder that carry was for: its stdout and stderr,
 * raw and whole, written over at each failure there.
 */
const FAILED_SAID = "pi-carry.failed.txt";

/**
 * Where a node kept what a failed pi-carry said in the handover
 * folder `dir`, where a plain file lies there; nothing otherwise, as
 * under a node that keeps none. Only its path is ever said: what it
 * holds is another program's words, and the folder takes files from
 * fenced commands.
 */
export function failedSaidIn(dir: string): string | undefined {
	const path = join(dir, FAILED_SAID);
	try {
		return lstatSync(path).isFile() ? path : undefined;
	} catch {
		// None lies there.
		return undefined;
	}
}

/**
 * The word in `dir` for `session` where it is believed of the done
 * file stamped `done`, why it isn't where something lies under its
 * name, or nothing where nothing does.
 */
function weighedWord(
	dir: string,
	session: string,
	done: unknown,
): FailedWord | string | undefined {
	const reading = readPlainSaying(carryFailedFileOf(dir, session), WORD_LIMIT);
	if (reading.kind === "none") return undefined;
	if (reading.kind === "other") return "it is a link or no plain file";
	if (reading.kind === "unread") return "it couldn't be read";
	if (typeof done !== "string" || done === "") {
		return "the done file holds no stamp for a word to answer";
	}
	let word: unknown;
	try {
		word = JSON.parse(reading.text);
	} catch {
		// Cut short, past the most that is read, or never JSON.
		return "it doesn't read as a word";
	}
	if (!isRecord(word)) return "it doesn't read as a word";
	if (word.session !== session) return "it names another session";
	if (word.done !== done) return "it answers another done file than this one";
	const step = STEPS.find((one) => one === word.step);
	if (step === undefined) {
		return "it names a step after which something may have started";
	}
	const said = typeof word.at === "string" ? Date.parse(word.at) : Number.NaN;
	return Number.isNaN(said) ? { step } : { step, said };
}
