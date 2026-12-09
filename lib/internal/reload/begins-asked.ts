/**
 * A room's launcher's own question, put by a seat before it quits for
 * a start made again: where does the session of this id begin?
 *
 * The launcher asks `pi-carry begins` by name, and on a room that name
 * is the room's own harness, which need not be the one this seat runs:
 * a seat follows the harness its node lays, and quits for one exactly
 * when the two differ. A seat that read its own code's answer would
 * quit for a start whose launcher is answered by an older program
 * that knows no `begins`, and nothing would come back. So it asks the
 * program the launcher will ask, by the same name, and takes an answer
 * by a rule no looser than a launcher's: it ended well and printed one
 * line that is a whole path.
 */

import { spawnSync } from "node:child_process";

/** The program a room's launcher asks, as its PATH names it. */
const PROGRAM = "pi-carry";

/** How long the program gets to answer before no answer is taken. */
const ANSWERS_WITHIN_MS = 10_000;

/** One line that is a whole path, and nothing more. */
const ONE_FOLDER = /^(\/[^\n]*)\n$/;

/** How a program ended, and what it printed. */
export interface Ran {
	readonly status: number | null;
	readonly stdout: string;
}

/** Runs a program by name with its words, waiting for its end. */
export type Runs = (program: string, words: readonly string[]) => Ran;

/** As this process would: by its own PATH, in its own environment. */
const byName: Runs = (program, words) => {
	const ran = spawnSync(program, [...words], {
		encoding: "utf8",
		stdio: ["ignore", "pipe", "ignore"],
		timeout: ANSWERS_WITHIN_MS,
	});
	return { status: ran.status, stdout: ran.stdout ?? "" };
};

/**
 * The folder the launcher's program says a start made again begins
 * `session` in, or nothing where it names none a launcher would take:
 * no such program, one that knows no such question, one that ran out
 * of time, or any answer but one whole path on one line.
 */
export function askBegins(
	session: string,
	runs: Runs = byName,
): string | undefined {
	let ran: Ran;
	try {
		ran = runs(PROGRAM, ["begins", "--session", session]);
	} catch {
		// It couldn't be run at all: no answer.
		return undefined;
	}
	return ran.status === 0 ? ONE_FOLDER.exec(ran.stdout)?.[1] : undefined;
}

/**
 * `asks`, asked again only once `forMs` have passed since its last
 * answer for the same session: a seat looks on a clock, and each ask
 * starts a program.
 */
export function askedWithin(
	asks: (session: string) => string | undefined,
	forMs: number,
	now: () => number = Date.now,
): (session: string) => string | undefined {
	let last:
		| { session: string; at: number; answer: string | undefined }
		| undefined;
	return (session) => {
		if (
			last === undefined ||
			last.session !== session ||
			now() - last.at >= forMs
		) {
			last = { session, at: now(), answer: asks(session) };
		}
		return last.answer;
	};
}
