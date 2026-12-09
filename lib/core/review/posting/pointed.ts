/**
 * What a line that points at a link leads to, as far as a program can
 * say it.
 *
 * A line of the person's that points at a message names no change:
 * which change the message means is the session's reading
 * (posting.ts). Two things about it a program can still tell without
 * that reading: which links the line holds, and whether a call the
 * session made was a read of one of them, so that what the call was
 * answered with is what the link leads to. A change such an answer
 * names is one that what the link leads to names, whoever's words the
 * session was following when it read the change: for a chat
 * message's link that is all its reader answered with, the thread or
 * the channel from that time on, and not the one message alone.
 *
 * A read of a link holds the link in what it was given, as itself
 * and not as the opening of a longer one. A chat message's link is
 * seldom given whole: its reader takes the channel and the time the
 * link spells, so a call given both is a read of it too, by the
 * message's own time, as the link spells it or as a reader does, or
 * by its thread's. A channel given by its name is not known for the
 * link's, which spells only its id.
 *
 * The call is the session's, so this holds nothing against a session
 * that sets out to forge an answer: it bounds what another's words
 * can lead one to, not what one can do.
 */

import { namedOn } from "./posting.ts";

/** The most of an answer read for the changes it names. */
const ANSWER_MOST = 256 * 1024;

/** A link, up to the next space. */
const A_LINK = /https?:\/\/\S+/gi;

/** What closes a sentence or a bracket after a link, and is none of it. */
const CLOSES = /[)\]>.,;:!?'"]+$/;

/** A chat message's link: its channel, and its time as seconds and the rest. */
const CHAT_MESSAGE = /\/archives\/([A-Z0-9]+)\/p(\d{10})(\d{6})(?!\d)/;

/** The thread such a link says its message is in, by the thread's time. */
const ITS_THREAD = /[?&]thread_ts=(\d{1,12}\.\d{1,9})/;

/** What may follow a link in a longer one: more of a path or a number. */
const MORE_OF_A_LINK = /^\/?[A-Za-z0-9_%~=+-]/;

/** The first `most` characters of `text`, less a word the cut falls in. */
function wholeWordsOf(text: string, most: number): string {
	if (text.length <= most) return text;
	let end = most;
	// Stepped back by hand: a pattern anchored at the end tries every
	// start of a long word.
	while (end > 0 && !/\s/.test(text[end] ?? " ")) end -= 1;
	return text.slice(0, end);
}

/**
 * The changes `answer` names, by a link or as its host labels one,
 * each by the key a change is kept by; from its first
 * {@link ANSWER_MOST} characters, since a message names what it is
 * about near its top and an answer can run to megabytes. A word the
 * cut falls in is left out, since a number cut short names another
 * change.
 */
export function changesNamedIn(answer: string): string[] {
	const named = namedOn(wholeWordsOf(answer, ANSWER_MOST)).named;
	return [...new Set(named.map((one) => `${one.repo}#${one.number}`))];
}

/** The links `typed` holds that are no change's. */
export function linksPointedAt(typed: string): string[] {
	return (typed.match(A_LINK) ?? [])
		.map((link) => link.replace(CLOSES, ""))
		.filter((link) => namedOn(link).named.length === 0);
}

/** What a call was given, as words, or nothing where it has none. */
function wordsOf(input: unknown): string | undefined {
	if (typeof input === "string") return input;
	try {
		// Nothing for a call given nothing, which has no words.
		return JSON.stringify(input);
	} catch {
		return undefined;
	}
}

/** Whether `given` holds `word` whole, and not as part of a longer one. */
function holds(given: string, word: string): boolean {
	let from = given.indexOf(word);
	while (from >= 0) {
		const before = given[from - 1] ?? " ";
		const after = given[from + word.length] ?? " ";
		if (!/[A-Za-z0-9.]/.test(before) && !/[A-Za-z0-9]/.test(after)) {
			return true;
		}
		from = given.indexOf(word, from + 1);
	}
	return false;
}

/** Whether `given` holds `link` itself, and not as the opening of a longer one. */
function holdsLink(given: string, link: string): boolean {
	let from = given.indexOf(link);
	while (from >= 0) {
		const end = from + link.length;
		if (!MORE_OF_A_LINK.test(given.slice(end, end + 2))) return true;
		from = given.indexOf(link, from + 1);
	}
	return false;
}

/**
 * Whether a call given `input` is a read of one of `links`: it was
 * given the link itself, or, for a chat message's link, its channel
 * and the time of the message, dotted or as the link spells it, or
 * of the thread the link says it is in.
 */
export function readsALink(input: unknown, links: readonly string[]): boolean {
	const given = wordsOf(input);
	if (given === undefined) return false;
	return links.some((link) => {
		if (holdsLink(given, link)) return true;
		const at = CHAT_MESSAGE.exec(link);
		if (at === null) return false;
		const [, channel = "", seconds = "", rest = ""] = at;
		if (!holds(given, channel)) return false;
		const thread = ITS_THREAD.exec(link)?.[1];
		return (
			holds(given, `${seconds}.${rest}`) ||
			holds(given, `p${seconds}${rest}`) ||
			(thread !== undefined && holds(given, thread))
		);
	});
}
