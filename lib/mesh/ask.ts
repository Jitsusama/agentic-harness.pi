/**
 * An ask of the person, written once: the `omni.ask/1` record.
 *
 * What needs the person was kept in a dozen lists, each its own shape
 * (PLAN-20261128-IIMUVI, item 6). The record is the one shape every
 * face reads, and it rides on the message that opens the ask as
 * `omni: {"ask": RECORD}` (omni.ts), never a field of its own at the
 * message's top, since `omni` is the one harness field a room's node
 * carries (KP0L6A da609449, 20B05EFF 503c6729). The message's text
 * says the same in words, so a seat on an older harness, which sees
 * only the text, reads the ask all the same.
 *
 * The record is written from what the tool that opens the ask was
 * given, and nothing is made up for it: a question to the person has
 * only its words, so it carries `words` and no title or act (20B05EFF
 * a5e22e77: a made-up title would be a program's guess shown as an
 * agent's word). What a reader needs to draw a row is held here, as
 * the launcher's For You asked it (Y2YBTS 459e4bab): an id, the asker's
 * address, when it opened, and a title or the words.
 */

import { randomBytes } from "node:crypto";
import { isAddress } from "./address.ts";
import { type Omni, omniRefusal } from "./omni.ts";

/** The record's version, as every reader tells it. */
export const ASK_SCHEMA = "omni.ask/1";

/** What an ask wants of the person. */
export type AskKind =
	| "answer"
	| "yes"
	| "look"
	| "try"
	| "read"
	| "unblock"
	| "secret";

/** Who asks: the cell's address, and what a face shows beside it. */
export interface AskFrom {
	readonly cell: string;
	/** Its quest's title, so no face shows an address alone. */
	readonly name?: string;
	/** Its quest's id. */
	readonly hypha?: string;
	readonly machine?: string;
}

/** An ask as it opens. */
export interface AskRecord {
	readonly schema: typeof ASK_SCHEMA;
	readonly id: string;
	readonly kind: AskKind;
	readonly from: AskFrom;
	readonly title?: string;
	/** The asker's own words, where the tool was given no title. */
	readonly words?: string;
	readonly happened?: string;
	readonly matters?: string;
	readonly act?: string;
	readonly choices?: readonly string[];
	readonly follows?: readonly string[];
	readonly target?: { readonly kind: string; readonly url: string };
	readonly thread: string;
	readonly state: "open";
	readonly at: { readonly opened: string };
}

/** What a tool gives of an ask; the rest is stamped here. */
export type AskSaid = Omit<
	AskRecord,
	"schema" | "id" | "state" | "at" | "thread"
> & {
	/** A label of the asker's that names its conversation, when it has one. */
	readonly thread?: string;
};

/** The most choices an ask offers. */
export const ASK_CHOICES_MOST = 4;

/**
 * The most bytes of an asker's words a record carries: half of what
 * an `omni` may take, so the record fits with its other fields. The
 * message's text holds them whole.
 */
export const ASK_WORDS_MOST_BYTES = 4096;

/** `words` cut to at most `most` bytes of UTF-8, never inside a character. */
export function wordsWithin(
	words: string,
	most = ASK_WORDS_MOST_BYTES,
): string {
	if (Buffer.byteLength(words, "utf8") <= most) return words;
	let kept = "";
	let bytes = 0;
	for (const one of words) {
		const more = Buffer.byteLength(one, "utf8");
		if (bytes + more > most) break;
		kept += one;
		bytes += more;
	}
	return kept;
}

/** An ask's id: when it opened, to the minute, and four letters of chance. */
function askId(opened: Date, chance: string): string {
	const stamp = opened.toISOString().replace(/[-:]/g, "").slice(0, 13);
	return `ask-${stamp}-${chance}`;
}

/**
 * The record of an ask opening at `opened`, from what its tool `said`.
 * Its thread is the asker's own label under its address, else the
 * ask's id, so every later line of the ask names the same one.
 */
export function askOpened(
	said: AskSaid,
	opened: Date = new Date(),
	chance: string = randomBytes(2).toString("hex"),
): AskRecord {
	const { thread, words, ...rest } = said;
	const id = askId(opened, chance);
	return {
		schema: ASK_SCHEMA,
		id,
		...rest,
		...(words !== undefined ? { words: wordsWithin(words) } : {}),
		thread:
			thread !== undefined && thread.trim() !== ""
				? `thread-${said.from.cell}-${thread.trim()}`
				: `thread-${id}`,
		state: "open",
		at: { opened: opened.toISOString() },
	};
}

/** Whether `value` is text that says something. */
const says = (value: string | undefined): boolean =>
	value !== undefined && value.trim() !== "";

/**
 * Why `record` isn't sent, or nothing when it may be: what a face
 * needs to draw its row, its choices as a face offers them, and the
 * bounds a node holds the `omni` it rides in to.
 */
export function askRefusal(record: AskRecord): string | undefined {
	if (!says(record.id)) return "the ask has no id";
	if (!isAddress(record.from.cell)) {
		return "the ask doesn't say which cell asks, by its address";
	}
	if (Number.isNaN(Date.parse(record.at.opened))) {
		return "the ask doesn't say when it opened";
	}
	if (!(says(record.title) || says(record.words))) {
		return "the ask has neither a title nor the asker's words";
	}
	const choices = record.choices ?? [];
	if (choices.length > ASK_CHOICES_MOST) {
		return `the ask offers ${choices.length} choices, and a face offers at most ${ASK_CHOICES_MOST}`;
	}
	if (!choices.every(says)) return "one of the ask's choices says nothing";
	return omniRefusal(asOmni(record));
}

/** `record` as the `omni` its opening message carries. */
export function asOmni(record: AskRecord): Omni {
	return { ask: record };
}
