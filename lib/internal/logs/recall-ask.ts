/**
 * A recall as a reader is handed it, read within what one ask may
 * hold.
 *
 * A node hands its machine's reader the ask it read, already bounded.
 * The reader holds it to the same bounds itself, since it is a program
 * anything of the account may run, and each bound is what keeps one
 * ask's work and answer small: the lines a session answers with, the
 * sessions read, the time. An ask with no word, or with a blank one,
 * is no search and is refused as the node refuses the first; a word
 * of one letter is a search, and what it reads out is held by the
 * lines asked for, not by the word. An ask past a bound is refused
 * whole, in words that name no session and no word it asked for, so
 * a refusal written to a journal holds nothing of a search.
 */

import { isRecord } from "../record.ts";

/** The most sessions one ask names. */
const SESSIONS_MOST = 64;

/** The most words one session is searched for, of both kinds together. */
const WORDS_MOST = 8;

/** The most characters of one word. */
const WORD_LONGEST = 64;

/** The most lines an ask may ask of a session, and how many where it says none. */
const LINES_MOST = 20;

/** The longest an asker waits, in milliseconds. */
const WAITS_LONGEST = 30_000;

/** How long an asker that says no time waits, in milliseconds. */
const WAITS_UNSAID = 10_000;

/** A session's id: letters, digits, `-` and `_`, so it is no path. */
const PLAIN_ID = /^[A-Za-z0-9_-]{1,96}$/;

/** What makes a word more than one printable line. */
const NOT_ONE_LINE = /[\p{Cc}\u2028\u2029]/u;

/** One session an ask names, and the words it is searched for. */
export interface Sought {
	readonly id: string;
	/** The words a line found holds every one of, in lower case. */
	readonly all: readonly string[];
	/** The words a line found holds one of, in lower case. */
	readonly any: readonly string[];
}

/** A recall within what one ask may hold. */
export interface RecallAsk {
	readonly sessions: readonly Sought[];
	/** The most lines it asks of each session. */
	readonly most: number;
	/** How long its asker waits for the answer, in milliseconds. */
	readonly within: number;
}

/** Why an ask is none. */
interface Refused {
	readonly refused: string;
}

/** The words `said` lists, in lower case, or why they are none. */
function words(said: unknown, nth: number): string[] | Refused {
	if (said === undefined) return [];
	if (!Array.isArray(said))
		return { refused: `session ${nth}'s words are no list` };
	const read: string[] = [];
	for (const word of said) {
		if (typeof word !== "string" || word === "" || NOT_ONE_LINE.test(word))
			return { refused: `a word of session ${nth} is no printable line` };
		// The node takes a blank word; every line holds a space, so it
		// is no search, and the portal sends none.
		if (word.trim() === "")
			return { refused: `a word of session ${nth} is blank` };
		if (Array.from(word).length > WORD_LONGEST)
			return {
				refused: `a word of session ${nth} is longer than ${WORD_LONGEST} characters`,
			};
		read.push(word.toLowerCase());
	}
	return read;
}

/** The `nth` session an ask names, counted from one, or why it is none. */
function sought(said: unknown, nth: number): Sought | Refused {
	if (!isRecord(said) || typeof said.id !== "string" || !PLAIN_ID.test(said.id))
		return { refused: `session ${nth} goes by no plain id` };
	const all = words(said.all, nth);
	if ("refused" in all) return all;
	const any = words(said.any, nth);
	if ("refused" in any) return any;
	const count = all.length + any.length;
	if (count === 0) return { refused: `session ${nth} names no word to find` };
	if (count > WORDS_MOST)
		return {
			refused: `session ${nth} names ${count} words, and may name ${WORDS_MOST}`,
		};
	return { id: said.id, all, any };
}

/** A whole number from 1 to `most`, `unsaid` where none is given. */
function counted(
	said: unknown,
	unsaid: number,
	most: number,
): number | undefined {
	if (said === undefined) return unsaid;
	return typeof said === "number" &&
		Number.isInteger(said) &&
		said >= 1 &&
		said <= most
		? said
		: undefined;
}

/** The recall `said` asks, or why it is none. */
export function recallAsk(said: unknown): RecallAsk | Refused {
	if (!isRecord(said) || said.ask !== "recall")
		return { refused: "the ask is no recall" };
	const named = said.sessions;
	if (!Array.isArray(named) || named.length === 0)
		return { refused: "the ask names no session" };
	if (named.length > SESSIONS_MOST)
		return {
			refused: `the ask names ${named.length} sessions, and may name ${SESSIONS_MOST}`,
		};
	const sessions: Sought[] = [];
	for (const [at, one] of named.entries()) {
		const read = sought(one, at + 1);
		if ("refused" in read) return read;
		if (sessions.some((other) => other.id === read.id))
			return { refused: `session ${at + 1} is named twice` };
		sessions.push(read);
	}
	const most = counted(said.most, LINES_MOST, LINES_MOST);
	if (most === undefined)
		return {
			refused: `the ask may ask for 1 to ${LINES_MOST} lines a session`,
		};
	const within = counted(said.within, WAITS_UNSAID, WAITS_LONGEST);
	if (within === undefined)
		return { refused: `the ask may wait 1 to ${WAITS_LONGEST} milliseconds` };
	return { sessions, most, within };
}
