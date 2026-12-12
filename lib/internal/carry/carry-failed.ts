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
 * its share, or at a start it proved never left this machine, it
 * writes `<session>.carry-failed.json` beside each done file that
 * carry pushed, in this machine's own handover folder (handover.ts):
 * one JSON object naming the `session`, the `step`, `push`, `share`
 * or `start-unsent`, and as `done` the stamp that done file holds as
 * when it was written (its `at`), with the `carry`, the machine it was
 * `to` and the time `at` for whoever reads it; the window that waits on
 * the carry reads that time, to promise no start its node no longer
 * makes (carried-join.ts). The node takes every
 * such word in the folder away before it pushes that folder again.
 *
 * It is believed where it names the session, its step is one of those
 * three, after which nothing was started, and its `done` is the stamp of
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
import { unlinked } from "./stage.ts";

/** What the word's file is named after its session's id. */
const CARRY_FAILED = ".carry-failed.json";

/**
 * The steps of a carry after which nothing was started anywhere: its
 * push, its share, and a start its node proved never left this
 * machine. That last is a step of its own and no `start` with a field
 * beside it, so a reader that looks at the step alone can't take a
 * start that may have been asked for one that wasn't.
 */
const STEPS = ["push", "share", "start-unsent"] as const;

/**
 * The steps this harness believes, as its presence says them. A node
 * writes a step only where the session's harness names it, so a word
 * added to the list is never read by a harness that would doubt it.
 */
export const CARRY_FAILED_STEPS: readonly string[] = STEPS;

/** The step a carry failed at, before anything started. */
export type FailedStep = (typeof STEPS)[number];

/** How a line names each step, after "failed at its" or "at the". */
const STEP_SAID: Record<FailedStep, string> = {
	push: "push",
	share: "share",
	"start-unsent": "start, which was never sent",
};

/** What a line calls the `step` a carry failed at. */
export function stepSaid(step: FailedStep): string {
	return STEP_SAID[step];
}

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
 * what is promised of one depends on its age. Throws for an asker
 * that is `sure` where a word is there and can't be read.
 */
export function carryFailedWordOf(
	dir: string,
	session: string,
	done: unknown,
	sure = false,
): FailedWord | undefined {
	const weighed = carryFailedWeighed(dir, session, done, sure);
	return weighed !== undefined && "word" in weighed ? weighed.word : undefined;
}

/**
 * Why a word isn't believed: each one of this file's own, so nothing
 * a word holds can be said as a reason. The one that names what an
 * open or a read threw names the kernel's code for it and no more.
 */
export type Doubt =
	| "it is a link or no plain file"
	| `it couldn't be read (${string}), which says nothing of what it holds`
	| "the done file holds no stamp for a word to answer"
	| "it doesn't read as a word"
	| "it is longer than any word a node writes"
	| "it names another session"
	| "it answers another done file than this one"
	| "it names a step after which something may have started";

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
): Doubt | undefined {
	const weighed = carryFailedWeighed(dir, session, done);
	return weighed !== undefined && "doubted" in weighed
		? weighed.doubted
		: undefined;
}

/**
 * What a line says of a word that isn't believed for why `doubted`
 * ({@link carryFailedDoubtOf}), led by a space; nothing for none.
 */
export function doubtSaid(doubted: Doubt | undefined): string {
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
 * Where a file lies in the handover folder `dir` under the name a
 * node keeps what a failed pi-carry said by; nothing otherwise, as
 * under a node that keeps none. Only its path is ever said, and never
 * as its node's: what it holds is another program's words, and the
 * folder takes files from fenced commands. A link is passed over, a
 * file with a second name on the disk too, and so is the name
 * wherever the folder, or one above it in its quest's scratch, is a
 * link: a path said to a person is one they open, and it should lie
 * where it reads as lying.
 */
export function failedSaidIn(dir: string): string | undefined {
	const path = join(dir, FAILED_SAID);
	try {
		unlinked(dir);
		const found = lstatSync(path);
		return found.isFile() && found.nlink === 1 ? path : undefined;
	} catch {
		// None lies there, or its folder is a link.
		return undefined;
	}
}

/** What an errno's name looks like, as the kernel's codes are named. */
const ERRNO = /^E[A-Z0-9]{1,20}$/;

/** What weighing a word came to: the word believed, or why it isn't. */
export type Weighed =
	| { readonly word: FailedWord }
	| { readonly doubted: Doubt };

/**
 * The word in `dir` for `session` where it is believed of the done
 * file stamped `done`, why it isn't where something lies under its
 * name, or nothing where nothing does: one reading of the file, so
 * what is believed and what is doubted are never two looks at a name
 * a fenced command can write between them. A word that is there and
 * can't be opened or read is doubted, or a throw for an asker that is
 * `sure`: it says nothing of whether the carry failed. Two such
 * failures can't change what a sure asker hears, and throw nothing:
 * a name longer than a disk takes holds no word, and a done file
 * with no stamp is answered by none.
 */
export function carryFailedWeighed(
	dir: string,
	session: string,
	done: unknown,
	sure = false,
): Weighed | undefined {
	// A byte past the most, each as a character of its own, so a file
	// longer than that is known as one and never read as its start.
	const reading = readPlainSaying(
		carryFailedFileOf(dir, session),
		WORD_LIMIT + 1,
		"latin1",
	);
	if (reading.kind === "none") return undefined;
	if (reading.kind === "other") {
		return { doubted: "it is a link or no plain file" };
	}
	const stamped = typeof done === "string" && done !== "";
	if (reading.kind === "unread") {
		// The kernel's name for what it threw, never another's words.
		const code = ERRNO.test(reading.code) ? reading.code : "no error code";
		if (sure && code === "ENAMETOOLONG") return undefined;
		if (sure && stamped) {
			throw new Error(`a carry's failed word can't be read: ${code}`);
		}
		return {
			doubted: `it couldn't be read (${code}), which says nothing of what it holds`,
		};
	}
	if (!stamped) {
		return { doubted: "the done file holds no stamp for a word to answer" };
	}
	// Whatever its start holds: a whole word and then padding past the
	// most would read as that word.
	if (reading.text.length > WORD_LIMIT) {
		return { doubted: "it is longer than any word a node writes" };
	}
	let word: unknown;
	try {
		word = JSON.parse(Buffer.from(reading.text, "latin1").toString("utf8"));
	} catch {
		// Never JSON.
		return { doubted: "it doesn't read as a word" };
	}
	if (!isRecord(word)) return { doubted: "it doesn't read as a word" };
	if (word.session !== session) return { doubted: "it names another session" };
	if (word.done !== done) {
		return { doubted: "it answers another done file than this one" };
	}
	const step = STEPS.find((one) => one === word.step);
	if (step === undefined) {
		return {
			doubted: "it names a step after which something may have started",
		};
	}
	const said = typeof word.at === "string" ? Date.parse(word.at) : Number.NaN;
	return { word: Number.isNaN(said) ? { step } : { step, said } };
}
