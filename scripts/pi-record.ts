/**
 * Say a session's record as data, as a node or a window's program runs
 * it: the ask, one JSON object on one line, on stdin; the answer, a
 * line of JSON each, on stdout.
 *
 * The person's portal shows a session's history as a page he moves
 * through. A window on a session is given a painted screen only, so
 * the history is read from the session's log on the machine it runs
 * on, by this program run there (lib/internal/logs/record.ts says
 * what a line is). It reads the log and asks nothing of the session,
 * so it answers for a parked or ended session as for a running one,
 * for a plain pi as for one a host holds, costs no session a turn and
 * writes no file.
 *
 * It is named as the words of one command, with no argument of an
 * ask's:
 *
 *     node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON \
 *         <install>/scripts/pi-record.ts
 *
 * The ask names the session by its id, and may name the entry its
 * asker holds the record up to (`after`) and that it follows
 * (`follow`):
 *
 *     {"session":"<id>","after":"<entry id>","follow":true}
 *
 * A long record is asked for from its newest, a page at a time:
 *
 *     {"session":"<id>","lean":true,"last":300}
 *     {"session":"<id>","lean":true,"last":2000,"before":"<entry id>"}
 *
 * `last` is how many of the newest entries are said, from 1 to 2000,
 * read back from the log's end; with `before`, how many of those
 * written before that entry, after which nothing follows. The
 * `caught-up` line then names the earliest entry said as `first`
 * and says as `earlier` whether the log holds one before it. `lean`
 * says each entry as the little a page shows of it
 * (lib/internal/logs/record-lean.ts lists what is kept), however the
 * entries were asked for. A reader that doesn't know these words
 * ends 2 at the first of them, which is how an asker tells one. An
 * answer to `after` with `last` that did not reach the entry asked
 * after says `gap`: what was said does not join what the asker holds.
 *
 * The ask ends at its line's end, so stdin may stay open after it.
 * An answer to `last` opens with a `page` line that says the count
 * asked for and, only where asked, `before` and `lean`, so its asker
 * knows a page follows and not the whole log. An answer that opens
 * with anything else is the whole log where the count was dropped on
 * the way, and a page all the same from a reader before this line,
 * which paged and did not say so: its `caught-up` says `first` or
 * `earlier`, and the whole log's says neither. The line is printed
 * with the first of what the log says, so where a log found can't be
 * read nothing is printed, as before. An asker is to pass over a line
 * of a type it doesn't know.
 * The answer is the log's header, each entry unchanged in the order
 * written, and one `caught-up` line once everything written so far is
 * said. Without `follow` it ends there, 0. With it, each entry that
 * lands is said within about a quarter of a second, until its asker
 * closes stdin or stops reading stdout, and it ends 0. A session with
 * no log here is caught up with nothing, and is said once its log is
 * written, from its first line or from its newest where `last` was
 * asked; a `before` asked of it names its entry `unheld`.
 *
 * It ends 2 and prints nothing where the ask is none it answers. It
 * ends 1 where it can't answer truly: nothing names pi's sessions
 * folder or the folder can't be listed (nothing printed), or a log it
 * found can't be opened or read, or its output fails other than by
 * its asker leaving (what was printed before stands, and no
 * `caught-up` follows). What it says on stderr is for a journal: why
 * it stopped, and never a session or an entry named. It reads only the logs in pi's sessions folder of
 * the account and realm it is run in, found by the session a log's
 * name ends in and never by a path an ask names.
 *
 * The log is read again on a clock rather than watched: a watch on a
 * file says nothing on some filesystems, and a read that finds
 * nothing new is one open and one stat.
 */

import { once } from "node:events";
import { readdirSync } from "node:fs";
import { setTimeout as later } from "node:timers/promises";
import { logOf, sessionsFolder } from "../lib/internal/logs/recall-lines.ts";
import { following, pageLine, recordAsk } from "../lib/internal/logs/record.ts";

/** How it ends where the ask is none it answers. */
const ASKED_WRONGLY = 2;

/** The most of stdin read as an ask. */
const LONGEST_ASK_BYTES = 64 * 1024;

/** How often a followed log is read again, in ms. */
const READ_EVERY_MS = 250;

/** How often a log not yet written is looked for, in ms: a listing of every log. */
const LOOK_EVERY_MS = 2_000;

const NEWLINE = 0x0a;

/** Whether stdin ended, which is how the asker of a followed record leaves. */
let left = false;
let leftNow: () => void = () => {};
/** Settles once stdin ended. */
const gone = new Promise<void>((resolve) => {
	leftNow = resolve;
});
const leave = (): void => {
	left = true;
	leftNow();
};

/**
 * The three line breaks JSON leaves as they are, which end a line
 * for some readers; escaped, the JSON reads the same.
 */
const BREAKS = /[\u2028\u2029\u0085]/g;

/** `line` as it is printed: JSON that holds no line break of any kind. */
function printed(line: unknown): string {
	return JSON.stringify(line).replace(
		BREAKS,
		(one) => `\\u${one.charCodeAt(0).toString(16).padStart(4, "0")}`,
	);
}

/**
 * Stdin's first line, or nothing where it runs past what an ask may
 * be. Stdin is left open, since its end is how an asker says it left.
 */
function askSaid(): Promise<string | undefined> {
	return new Promise((resolve) => {
		const parts: Buffer[] = [];
		let size = 0;
		const done = (ask: string | undefined): void => {
			process.stdin.off("data", read).off("end", ended);
			resolve(ask);
		};
		const whole = (): string => Buffer.concat(parts).toString("utf8");
		function ended(): void {
			leave();
			done(whole());
		}
		function read(part: Buffer | string): void {
			const bytes = typeof part === "string" ? Buffer.from(part) : part;
			const end = bytes.indexOf(NEWLINE);
			const kept = end === -1 ? bytes : bytes.subarray(0, end);
			size += kept.length;
			parts.push(kept);
			if (size > LONGEST_ASK_BYTES) done(undefined);
			else if (end !== -1) done(whole());
		}
		process.stdin.on("data", read).on("end", ended);
	});
}

/** Says why nothing is answered, and ends as `code`. */
function refuse(why: string, code: number): never {
	process.stderr.write(`pi-record: ${why}\n`);
	process.exit(code);
}

const body = await askSaid();
if (body === undefined)
	refuse(
		`the ask on stdin runs past ${LONGEST_ASK_BYTES} bytes`,
		ASKED_WRONGLY,
	);
let said: unknown;
try {
	said = JSON.parse(body);
} catch {
	refuse("the ask on stdin is no JSON", ASKED_WRONGLY);
}
const ask = recordAsk(said);
if ("refused" in ask) refuse(ask.refused, ASKED_WRONGLY);
const folder = sessionsFolder(process.env);
if (folder === undefined)
	refuse("nothing names the folder pi keeps its sessions' logs in", 1);
try {
	readdirSync(folder);
} catch {
	// Answered as caught up, an asker would take a fault for an empty record.
	refuse("the folder pi keeps its sessions' logs in can't be listed", 1);
}

// Its asker's leaving ends it: stdin ended, or stdout no longer read.
process.stdin.on("end", leave).on("close", leave).on("error", leave);
process.stdout.on("error", (error: NodeJS.ErrnoException) => {
	if (error.code === "EPIPE" || error.code === "ERR_STREAM_DESTROYED")
		process.exit(0);
	refuse("what it says can't be written", 1);
});
process.stdin.resume();

let looked = Number.NEGATIVE_INFINITY;
const record = following(
	() => {
		const now = performance.now();
		if (now - looked < LOOK_EVERY_MS) return undefined;
		looked = now;
		return logOf(folder, ask.session);
	},
	ask.after,
	{},
	ask,
);

const follows = ask.follow;

/** The line said first where a count was asked for, until it is said. */
let opening = pageLine(ask);

/** Whether the asker of a followed record left, so nothing more is owed it. */
const leftFollowing = (): boolean => follows && left;

/**
 * Prints what the record has to say now, a part of a long log at a
 * time, waiting on its reader between parts; a followed record's
 * asker leaving ends the wait, since it may have stopped reading.
 */
async function sayMore(): Promise<void> {
	for (let unread = true; unread && !leftFollowing(); ) {
		const lines: string[] = opening === undefined ? [] : [printed(opening)];
		opening = undefined;
		try {
			unread = record.more((line) => lines.push(printed(line)));
		} catch {
			refuse("a log found for the session can't be opened or read", 1);
		}
		if (lines.length === 0 || process.stdout.write(`${lines.join("\n")}\n`))
			continue;
		const drained = once(process.stdout, "drain");
		await (follows ? Promise.race([drained, gone]) : drained);
	}
}

await sayMore();
while (follows && !left) {
	await later(READ_EVERY_MS);
	await sayMore();
}
// What is printed and not yet taken is lost at an exit, so it waits
// on its reader, but never on one that left.
if (!leftFollowing())
	await new Promise<void>((resolve) => {
		process.stdout.write("", () => resolve());
	});
process.exit(0);
