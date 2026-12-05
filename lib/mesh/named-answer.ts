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
 * question that peer asked of the message's sender, counts as that
 * question's answer, for the asker's turn and what it awaits, and for
 * what the sender owes. As in the unanswered view (unanswered.ts):
 * only what the message itself names counts; only a message put to the
 * asker; and only from a peer the question was asked of, so a relay
 * or a list of open questions answers nothing.
 */

import { isPutTo, type Message } from "./message.ts";
import { askedOf, idNamed, type Reader } from "./thread.ts";

/** A short id as a message's text names one: eight hex digits alone. */
const NAMED_ID = /\b[0-9a-f]{8}\b/g;

/** What tells whose a named question is, and who answers it. */
export interface Naming {
	/** The ids a short id is looked for among, read only when one is named. */
	readonly ids: () => readonly string[];
	readonly read: Reader;
	/** Every address the question's asker goes by, to match what it was put to. */
	readonly asker: (question: Message) => readonly string[];
	/** Every address the naming message's sender goes by. */
	readonly sender: () => readonly string[];
}

/**
 * The questions `message` answers by naming them: each question its
 * text names by a short id exactly one message has, that it is put to
 * the asker of, and that was asked of its sender. One it answers by
 * `re` is left to that.
 */
export function answeredByName(message: Message, naming: Naming): Message[] {
	const shorts = new Set(
		[...message.text.matchAll(NAMED_ID)].map(([short]) => short),
	);
	if (shorts.size === 0) return [];
	const ids = naming.ids();
	const answered: Message[] = [];
	for (const short of shorts) {
		const id = idNamed(short, ids);
		if (id === undefined || id === message.re || id === message.id) continue;
		const question = naming.read(id);
		if (question?.intent !== "question") continue;
		if (!isPutTo(message, naming.asker(question))) continue;
		if (!askedOf(question, naming.sender)) continue;
		answered.push(question);
	}
	return answered;
}
