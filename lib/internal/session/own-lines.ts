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
 * The day is the person's where a session's start names their zone, as
 * a cloud room's does, and the machine's otherwise. Each line says how
 * it came ({@link OwnLineHow}), since not every word of a line a
 * session reads as the person's is theirs: the launcher's frame, a
 * look's sentence and a prompt a room or a script was started with
 * come the same way.
 *
 * The words may hold a secret, as a session's log may, so the folder is
 * kept from other accounts (0700, each file 0600, narrowed where they
 * stood wider), it is one of a realm's own folders, and nothing sends
 * it anywhere. It is written through no link, to no file that has a
 * second name and to nothing that is no plain file, and never waits on
 * a pipe. It is no proof of who wrote a line: any process of the
 * account that can write the folder can append to it, as it can to a
 * session's log, and a command run inside the fence on Linux can read
 * it, as it can those logs. A line that can't be written is dropped
 * with the reason given back, and never fails the prompt it was said
 * in. Nothing prunes it.
 */

import {
	chmodSync,
	closeSync,
	constants,
	fchmodSync,
	fstatSync,
	lstatSync,
	mkdirSync,
	openSync,
	readSync,
	writeSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { sessionAddress } from "../../mesh/address.ts";
import { ANSWERED_A_LOOK, ASKING_FROM_OUTSIDE } from "../../mesh/steer.ts";
import { isStartPrompt } from "./first-prompt.ts";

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
 * list, in the harness's sentence about it, whose title and ask are
 * the session's own words; `skill`, a skill asked for by name;
 * `start`, handed to pi on its command line, as a room's brief and a
 * script's prompt are, which nobody at the machine typed.
 */
export type OwnLineHow = "typed" | "outside" | "look" | "skill" | "start";

/**
 * What pi puts where a skill was asked for by name: its first group
 * the skill's name. The skill's whole text follows, then what was
 * typed after the name.
 */
const SKILL_OPENS = /^<skill name="([^"\n]+)" location="[^"\n]*">\n/;

/** What ends a skill's text. */
const SKILL_ENDS = "\n</skill>";

/** `words` as typed, where pi put a skill's text in place of its name. */
function skillTyped(words: string): string | undefined {
	const name = SKILL_OPENS.exec(words)?.[1];
	const ends = words.lastIndexOf(SKILL_ENDS);
	if (name === undefined || ends < 0) return undefined;
	const after = words.slice(ends + SKILL_ENDS.length);
	if (after !== "" && !after.startsWith("\n\n")) return undefined;
	return after === "" ? `/skill:${name}` : `/skill:${name} ${after.slice(2)}`;
}

/**
 * How `words`, a line a session read as the person's, came, and the
 * words to keep of it, for a pi started with the command line `args`.
 * The words are kept as read, a frame and all, so nothing of the
 * person's is cut by a guess at where theirs begin; only a skill's
 * text gives way to the name typed for it.
 */
export function ownLineOf(
	words: string,
	args: readonly string[] = process.argv.slice(2),
): { how: OwnLineHow; words: string } {
	const typed = skillTyped(words);
	if (typed !== undefined) return { how: "skill", words: typed };
	if (words.startsWith("[")) {
		// The asker's name alone stands before either, and holds no bracket.
		const closed = words.indexOf("]");
		const opensWith = (mark: string) => {
			const at = words.indexOf(mark);
			return at >= 0 && (closed < 0 || at < closed);
		};
		if (opensWith(ANSWERED_A_LOOK)) return { how: "look", words };
		if (opensWith(ASKING_FROM_OUTSIDE)) return { how: "outside", words };
	}
	return { how: isStartPrompt(words, args) ? "start" : "typed", words };
}

/** The day of `at` as YYYY-MM-DD, in `zone` or on the machine's clock. */
function dayOf(at: number, zone: string | undefined): string {
	if (zone !== undefined) {
		try {
			const parts = Object.fromEntries(
				new Intl.DateTimeFormat("en-CA", {
					timeZone: zone,
					year: "numeric",
					month: "2-digit",
					day: "2-digit",
				})
					.formatToParts(at)
					.map(({ type, value }) => [type, value]),
			);
			return `${parts.year}-${parts.month}-${parts.day}`;
		} catch {
			// No zone the runtime knows: the machine's clock, as with none.
		}
	}
	const day = new Date(at);
	const two = (part: number) => String(part).padStart(2, "0");
	return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
}

/**
 * The file of `folder` that keeps `machine`'s lines of the day of `at`:
 * the day in `zone`, the person's, where one is named, and on the
 * machine's own clock otherwise, since "yesterday" is theirs and not
 * UTC's.
 */
export function ownLinesFile(
	folder: string,
	machine: string,
	at: number,
	zone?: string,
): string {
	// A name is one path segment whatever the machine is called.
	const name = machine.replace(/[^A-Za-z0-9.-]/g, "-") || "machine";
	return join(folder, `${dayOf(at, zone)}-from-${name}.jsonl`);
}

/**
 * How the day's file is opened: appending, made where missing, never
 * through a link, and never waiting, as opening a pipe with no reader
 * would for good, on pi's own thread. It is read too, for whether its
 * last line ended.
 */
const APPENDING =
	constants.O_RDWR |
	constants.O_APPEND |
	constants.O_CREAT |
	constants.O_NOFOLLOW |
	constants.O_NONBLOCK;

/** A line's end. */
const NEWLINE = 0x0a;

/** Whether what `stat` describes is another account's. */
function isAnothers(stat: { uid: number }): boolean {
	return process.getuid !== undefined && stat.uid !== process.getuid();
}

/**
 * Make `folder` where it is missing, for the account alone, and narrow
 * one that stood wider, since a mode given at a making holds only for
 * what is made. Throws where it is a link, no folder or another
 * account's: the words would go somewhere else.
 */
function madeOurs(folder: string): void {
	// The levels above are shared, and made as their other writers make them.
	mkdirSync(dirname(folder), { recursive: true });
	try {
		mkdirSync(folder, { mode: 0o700 });
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
	}
	const stat = lstatSync(folder);
	if (!stat.isDirectory()) throw new Error(`${folder} is a link or no folder`);
	if (isAnothers(stat)) throw new Error(`${folder} is another account's`);
	if ((stat.mode & 0o777) !== 0o700) chmodSync(folder, 0o700);
}

/** Whether `file`, `size` bytes long, ends partway through a line. */
function endsOpen(file: number, size: number): boolean {
	if (size === 0) return false;
	const last = Buffer.alloc(1);
	return readSync(file, last, 0, 1, size - 1) === 1 && last[0] !== NEWLINE;
}

/**
 * Append `line` to its day's file in `folder`, making both where they
 * are missing; the day is read in `zone` where one is named. Answers
 * nothing where the line was written whole, and otherwise why it was
 * not, in words for the person; it never throws.
 *
 * The line is built before anything is made, so a time no date holds
 * leaves no file. Where the file's last line never ended, as a write
 * that stopped part way on a full disk leaves it, a newline goes
 * first, so this line stands alone; where only part of this one went,
 * a newline of its own ends what did.
 */
export function keepOwnLine(
	folder: string,
	line: OwnLine,
	zone?: string,
): string | undefined {
	let opened: number | undefined;
	try {
		const when = new Date(line.at);
		if (Number.isNaN(when.getTime())) return "its time is no date";
		const kept = `${JSON.stringify({
			at: when.toISOString(),
			session: line.session,
			address: sessionAddress(line.session),
			quest: line.quest ?? null,
			machine: line.machine,
			how: line.how,
			words: line.words,
		})}\n`;
		madeOurs(folder);
		const file = ownLinesFile(folder, line.machine, line.at, zone);
		// One write of one line to a file opened to append, so lines said
		// to two sessions at once never land inside one another.
		opened = openSync(file, APPENDING, 0o600);
		const stat = fstatSync(opened);
		if (!stat.isFile()) return `${file} is no plain file`;
		if (stat.nlink !== 1) return `${file} goes by another name too`;
		if (isAnothers(stat)) return `${file} is another account's`;
		if ((stat.mode & 0o777) !== 0o600) fchmodSync(opened, 0o600);
		const bytes = Buffer.from(
			endsOpen(opened, stat.size) ? `\n${kept}` : kept,
			"utf8",
		);
		if (writeSync(opened, bytes) === bytes.length) return undefined;
		writeSync(opened, "\n");
		return `only part of it went to ${file}`;
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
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
