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
 * file that carry wrote, in this machine's own handover folder
 * (handover.ts): one JSON object naming the `session` and the `step`,
 * `push` or `share`, with the `carry`, the machine it was `to` and the
 * time `at` for whoever reads it. Nothing removes it.
 *
 * It is believed where it names the session, its step is one of those
 * two, after which nothing was started, and the file was written no
 * earlier than the done file it lies beside: a later carry of the
 * session writes a newer done file, which an old word doesn't answer.
 * Both are this machine's own files, so their times are compared as
 * they stand, as the done file's own is read; a word stamped ahead of
 * this clock by more than clocks differ answers nothing, since it
 * would outlast the done file of every carry after it.
 *
 * The folder takes files from commands run under a fence, as the
 * arrival record that also says a session is back does, so the word
 * adds no trust that wasn't there: only a plain file is read, never
 * what a link leads to.
 */

import { lstatSync } from "node:fs";
import { join } from "node:path";
import { readPlain } from "../../core/work/plain-file.ts";
import { CLOCKS_DIFFER_MS } from "./arrival-home.ts";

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

/** When the plain file at `path` was last written, or nothing where none is. */
function writtenAt(path: string): number | undefined {
	try {
		const stats = lstatSync(path);
		return stats.isFile() ? stats.mtimeMs : undefined;
	} catch {
		// No such file.
		return undefined;
	}
}

/**
 * The step the word in `dir` says the carry of `session` whose done
 * file was written at `left` failed at, where it is believed; nothing
 * where none lies there, or it answers another carry, another session
 * or a step a start may have followed.
 */
export function carryFailedSince(
	dir: string,
	session: string,
	left: number,
	now: number,
): FailedStep | undefined {
	const path = carryFailedFileOf(dir, session);
	const at = writtenAt(path);
	if (at === undefined || at < left || at > now + CLOCKS_DIFFER_MS)
		return undefined;
	let word: unknown;
	try {
		word = JSON.parse(readPlain(path, WORD_LIMIT) ?? "");
	} catch {
		// No word that can be read.
		return undefined;
	}
	if (typeof word !== "object" || word === null) return undefined;
	const said = word as { session?: unknown; step?: unknown };
	if (said.session !== session) return undefined;
	return STEPS.find((step) => step === said.step);
}
