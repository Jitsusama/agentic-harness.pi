/**
 * An answer that names its question instead of replying to it.
 *
 * A send answers one message (`re`), and peers often answer in a line
 * of their own: a lane on a room that heard a question only as a
 * relay's copy, a peer answering two questions at once, one whose
 * reply went `re` its own earlier line. Such a line reads as an fyi,
 * which starts no turn for an idle asker, and the asked peer goes on
 * being reminded of a question it has answered. On 5 December a seat
 * waited on a go that had been sent to it, by address, naming the
 * question's short id, for as long as nothing else started its turn
 * (WCJQSG [4d3658d3]).
 *
 * So a message put to a peer, whose text names by its short id a
 * question that peer put to the message's sender by address, counts as
 * that question's answer, for the asker's turn and what it awaits, and
 * for what the sender owes. It is narrower than the unanswered view
 * (unanswered.ts), since it starts turns and ends reminders:
 *
 * - only what the message itself names, standing alone: eight hex
 *   digits inside a longer id, as a quest's date is, name nothing;
 * - only a message put to the asker, from a peer the question named by
 *   address, so a relay or a list of open questions answers nothing,
 *   and neither does anyone's line about a question asked of a group;
 * - never a proposal or a line the mesh sent in a peer's name, which
 *   answer nothing anywhere, nor a question or a hold, which ask
 *   something of their own and leave the first one open;
 * - only a question still among the recent messages, where a short id
 *   is looked for: one that has moved to its day's folder is answered
 *   by `re` alone.
 */

import { isPutTo, type Message } from "./message.ts";
import type { Reader } from "./thread.ts";
import { SAID_BY_THE_MESH } from "./unanswered.ts";

/**
 * A short id as a line names one: eight hex digits standing alone, not
 * part of a longer word or id.
 */
const NAMED_ID = /(?<![\w-])[0-9a-f]{8}(?![\w-])/g;

/** The most short ids one line is read for; a longer list is no answer. */
export const MOST_NAMED = 16;

/** How long a listing of the recent ids answers for, in milliseconds. */
export const LISTED_FOR_MS = 1000;

/** What tells whose a named question is, and who answers it. */
export interface Naming {
	/** The one recent message a short id names, if exactly one has it. */
	readonly find: (short: string) => string | undefined;
	readonly read: Reader;
	/** Every address the question's asker goes by, to match what it was put to. */
	readonly asker: (question: Message) => readonly string[];
	/** Every address the naming message's sender goes by. */
	readonly sender: () => readonly string[];
}

/**
 * Finds the one recent message a short id names. The recent ids are
 * listed only when a short id is asked for, and one listing answers
 * for {@link LISTED_FOR_MS}: listing reads a folder on the session's
 * own thread, and a catch-up hands over many messages at once.
 */
export function namedAmong(
	list: () => readonly string[],
	clock: () => number = Date.now,
): Naming["find"] {
	let listed: ReadonlyMap<string, string | undefined> | undefined;
	let at = Number.NEGATIVE_INFINITY;
	return (short) => {
		const now = clock();
		if (listed === undefined || now - at >= LISTED_FOR_MS || now < at) {
			const byShort = new Map<string, string | undefined>();
			for (const id of list()) {
				const tail = id.slice(id.lastIndexOf("-") + 1);
				// A short id two messages share names neither.
				byShort.set(tail, byShort.has(tail) ? undefined : id);
			}
			listed = byShort;
			at = now;
		}
		return listed.get(short);
	};
}

/** Whether a question named one of these addresses, not a group alone. */
function putByAddress(
	question: Message,
	addresses: readonly string[],
): boolean {
	return question.to.some(
		(group) => group.startsWith("@") && addresses.includes(group.slice(1)),
	);
}

/**
 * The questions `message` answers by naming them: each question its
 * text names by a short id exactly one recent message has, that it is
 * put to the asker of, and that was put by address to its sender. One
 * it answers by `re` is left to that.
 */
export function answeredByName(message: Message, naming: Naming): Message[] {
	if (
		message.proposes ||
		message.intent === "question" ||
		message.intent === "hold" ||
		message.text.includes(SAID_BY_THE_MESH)
	) {
		return [];
	}
	const shorts = new Set(
		[...message.text.matchAll(NAMED_ID)].map(([short]) => short),
	);
	if (shorts.size > MOST_NAMED) return [];
	const answered: Message[] = [];
	for (const short of shorts) {
		const id = naming.find(short);
		if (id === undefined || id === message.re) continue;
		const question = naming.read(id);
		if (question?.intent !== "question") continue;
		if (!isPutTo(message, naming.asker(question))) continue;
		if (!putByAddress(question, naming.sender())) continue;
		answered.push(question);
	}
	return answered;
}
