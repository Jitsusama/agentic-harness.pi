/**
 * One record of the lines the person said to sessions on this machine,
 * written as each is read.
 *
 * A person's line was kept only in the log of the session it was said
 * to: thousands of files, each in pi's own shape, so "what did I ask
 * for yesterday, and where" meant reading every one. Here each line is
 * appended as pi reads it to one file a day:
 * `<state>/own-lines/<local date>-from-<machine>.jsonl`, a JSON line
 * holding when, the session's id and the address it always has, the
 * quest it had loaded or `null`, the machine, and the words whole.
 *
 * The words may hold a secret, as a session's log may, so the folder is
 * the account's alone (0700, each file 0600), it is one of a realm's own
 * folders, and nothing sends it anywhere. It is no proof of who wrote a
 * line: any process of the account can append to it, as it can to a
 * session's log. A line that can't be written is dropped, and never
 * fails the prompt it was said in.
 */

import { closeSync, constants, mkdirSync, openSync, writeSync } from "node:fs";
import { join } from "node:path";
import { sessionAddress } from "../../mesh/address.ts";

/** One line the person said, as the record keeps it. */
export interface OwnLine {
	/** When pi read it, in milliseconds since the epoch. */
	readonly at: number;
	/** The id of the session it was said to. */
	readonly session: string;
	/** The id of the quest that session had loaded, when it had one. */
	readonly quest?: string;
	/** This machine, as its realm names it. */
	readonly machine: string;
	/** What was said, as {@link ownLineOf} keeps it. */
	readonly words: string;
	/** How it came. */
	readonly how: OwnLineHow;
}

/**
 * How a line came to its session: `typed` at its window or sent by a
 * client as a plain line; `outside`, from the launcher, in the frame
 * the harness puts round it; `look`, an answer picked from the look
 * list, in the harness's sentence about it; `skill`, a skill asked for
 * by name; `start`, handed to pi on its command line.
 */
export type OwnLineHow = "typed" | "outside" | "look" | "skill" | "start";

/**
 * How `words`, a line a session read as the person's, came, and the
 * words to keep of it, for a pi started with the command line `args`.
 */
export function ownLineOf(
	words: string,
	_args: readonly string[] = process.argv.slice(2),
): { how: OwnLineHow; words: string } {
	return { how: "typed", words };
}

/** Two digits of `part`, for a date. */
const two = (part: number) => String(part).padStart(2, "0");

/** The file of `folder` that keeps `machine`'s lines of the day of `at`. */
export function ownLinesFile(
	folder: string,
	machine: string,
	at: number,
	_zone?: string,
): string {
	// The day as the machine's own clock reads it, since "yesterday" is
	// the person's and not UTC's.
	const day = new Date(at);
	const date = `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
	// A name is one path segment whatever the machine is called.
	const name = machine.replace(/[^A-Za-z0-9.-]/g, "-") || "machine";
	return join(folder, `${date}-from-${name}.jsonl`);
}

/**
 * Append `line` to its day's file in `folder`, making both where they
 * are missing. Whether it was written whole.
 */
export function keepOwnLine(
	folder: string,
	line: OwnLine,
	zone?: string,
): string | undefined {
	return keptOld(folder, line, zone) ? undefined : "not written";
}

/** The write as it was before its council. */
function keptOld(folder: string, line: OwnLine, _zone?: string): boolean {
	let opened: number | undefined;
	try {
		mkdirSync(folder, { recursive: true, mode: 0o700 });
		// One write of one line to a file opened to append, so lines said
		// to two sessions at once never land inside one another, and
		// through no link, so the words go nowhere a link names.
		opened = openSync(
			ownLinesFile(folder, line.machine, line.at),
			constants.O_WRONLY |
				constants.O_APPEND |
				constants.O_CREAT |
				constants.O_NOFOLLOW |
				// Never waiting, so a case with a pipe here fails or passes
				// rather than holding its run for good.
				constants.O_NONBLOCK,
			0o600,
		);
		const kept = `${JSON.stringify({
			at: new Date(line.at).toISOString(),
			session: line.session,
			address: sessionAddress(line.session),
			quest: line.quest ?? null,
			machine: line.machine,
			words: line.words,
		})}\n`;
		const bytes = Buffer.from(kept, "utf8");
		return writeSync(opened, bytes) === bytes.length;
	} catch {
		return false;
	} finally {
		if (opened !== undefined) {
			try {
				closeSync(opened);
			} catch {
				// Nothing to do for a file that won't close.
			}
		}
	}
}
