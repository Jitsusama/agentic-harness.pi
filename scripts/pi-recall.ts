/**
 * Answer a recall of what sessions on this machine wrote, as a node
 * runs it: the ask, one JSON object, on stdin; the answer, one JSON
 * object on one line, on stdout.
 *
 * The person's portal looks a word up in what a session's person typed
 * and its model wrote. A node reads no log, so for the sessions of its
 * machine it runs this program and passes back the line it prints
 * (lib/internal/logs/recall-lines.ts says what is read, and wrote.ts
 * what a line is). It answers for a parked or ended session as for a
 * live one, costs no session a turn and leaves nothing behind.
 *
 * A node's configuration names it as the words of one command, with
 * no argument of an ask's:
 *
 *     node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON \
 *         <install>/scripts/pi-recall.ts
 *
 * Without that option node says a warning of its own on stderr at
 * every ask.
 *
 * It ends 0 with an answer, which names in `unread` each session it
 * read nothing of: one with no log here, one whose log can't be read,
 * one the time ran out before, and each after the text one machine
 * may say was reached. It ends 2 and prints nothing where the ask is
 * no recall within what one may hold, and 1 where it could not run at
 * all: nothing names pi's sessions folder, or the folder can't be
 * listed. What it says on stderr is for a journal: why it answered
 * nothing, and never a word asked for, a session named or a line
 * found. It writes no file, and reads only the logs in pi's sessions
 * folder of the account and realm it is run in.
 *
 * The ask says how long its asker waits, and the asker ends this
 * program at that time with nothing answered: it must have ended by
 * then, not only answered. So the read stops a little before it,
 * counted from when this process began on a clock nothing sets back
 * or forward, and the sessions not reached by then are answered as
 * unread rather than not at all.
 */

import { recallAsk } from "../lib/internal/logs/recall-ask.ts";
import { recalled, sessionsFolder } from "../lib/internal/logs/recall-lines.ts";

/** How it ends where the ask is none it answers. */
const ASKED_WRONGLY = 2;

/** The most of stdin read as an ask: 64 sessions of 8 words fit in a fifth of it. */
const LONGEST_ASK_BYTES = 256 * 1024;

/**
 * How long before its asker stops waiting the read ends, in ms, so the
 * answer is written and read in time: a quarter of the wait, and a
 * second and a half at most.
 */
function spare(within: number): number {
	return Math.min(1_500, within / 4);
}

/** Stdin's text, or nothing where it runs past what an ask may be. */
async function askSaid(): Promise<string | undefined> {
	const parts: Buffer[] = [];
	let size = 0;
	for await (const part of process.stdin) {
		const bytes = typeof part === "string" ? Buffer.from(part) : part;
		size += bytes.length;
		if (size > LONGEST_ASK_BYTES) return undefined;
		parts.push(bytes);
	}
	return Buffer.concat(parts).toString("utf8");
}

/** Says why nothing is answered, and ends as `code`. */
function refuse(why: string, code: number): never {
	process.stderr.write(`pi-recall: ${why}\n`);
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
const ask = recallAsk(said);
if ("refused" in ask) refuse(ask.refused, ASKED_WRONGLY);
const folder = sessionsFolder(process.env);
if (folder === undefined)
	refuse("nothing names the folder pi keeps its sessions' logs in", 1);
// Milliseconds since this process began, since its asker's wait began
// before any line here was reached.
const answer = recalled(ask, {
	folder,
	until: ask.within - spare(ask.within),
	now: () => performance.now(),
});
if (answer === undefined)
	refuse("the folder pi keeps its sessions' logs in can't be listed", 1);
// One line: JSON as it is written here holds no line break, and no
// line found holds a separator of lines.
process.stdout.write(`${JSON.stringify(answer)}\n`);
