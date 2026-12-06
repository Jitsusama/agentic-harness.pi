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
 *
 * A look and a to-do open one too, from what show_person and
 * mesh_wait were given (FZ9MFJ 135c5d5a). A to-do is an `unblock`,
 * which says what the person does: its title, why it is his, and its
 * steps, with how long it takes, when in words, where his hands must
 * be and the time it is due by where it has them.
 *
 * What becomes of an ask afterwards is said by a later message `re`
 * the one that opened it, with one name in its `omni`: `withdraws`
 * where it no longer applies, `settles` where nothing more is wanted.
 */

import { randomBytes } from "node:crypto";
import { isRecord } from "../internal/record.ts";
import { isAddress } from "./address.ts";
import type { Message } from "./message.ts";
import { type Omni, omniRefusal } from "./omni.ts";

/** The record's version, as every reader tells it. */
export const ASK_SCHEMA = "omni.ask/1";

/** What an ask may want of the person. */
const ASK_KINDS = [
	"answer",
	"yes",
	"look",
	"try",
	"read",
	"unblock",
	"secret",
] as const;

/** What an ask wants of the person. */
export type AskKind = (typeof ASK_KINDS)[number];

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
	/** What the person does, step by step: a to-do's. */
	readonly steps?: readonly string[];
	/** How many minutes it takes him. */
	readonly minutes?: number;
	/** When he can do it, in words; a time it is due by is `due`. */
	readonly when?: string;
	/** The machine his hands must be at, where it is one. */
	readonly where?: string;
	/** When it stops being worth doing, as an ISO time. */
	readonly due?: string;
	/**
	 * Said of what already stood on his list when its ask opened, so no
	 * door puts it to him as new; its `at.opened` is when it was first
	 * raised (FZ9MFJ bfa87cf8).
	 */
	readonly restates?: true;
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

/** The most bytes of its quest's title a record names its asker by. */
export const ASK_NAME_MOST_BYTES = 256;

/** The bytes `text` takes as JSON writes it, its quotes left out. */
const writtenBytes = (text: string): number =>
	Buffer.byteLength(JSON.stringify(text), "utf8") - 2;

/**
 * `words` cut to at most `most` bytes as JSON writes them, never
 * inside a character. As written, since that is what a node counts:
 * a quote or a line's end is written as two bytes, and a control
 * character as six.
 */
export function wordsWithin(
	words: string,
	most = ASK_WORDS_MOST_BYTES,
): string {
	if (writtenBytes(words) <= most) return words;
	let kept = "";
	let bytes = 0;
	for (const one of words) {
		const more = writtenBytes(one);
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
 * The thread an asker's own `label` names: under its address, so two
 * cells' labels never meet.
 */
export function askThread(cell: string, label: string): string {
	return `thread-${cell}-${label.trim()}`;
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
	const { thread, words, from, ...rest } = said;
	const id = askId(opened, chance);
	return {
		schema: ASK_SCHEMA,
		id,
		...rest,
		from: {
			...from,
			...(from.name !== undefined
				? { name: wordsWithin(from.name, ASK_NAME_MOST_BYTES) }
				: {}),
		},
		...(words !== undefined ? { words: wordsWithin(words) } : {}),
		thread:
			thread !== undefined && thread.trim() !== ""
				? askThread(said.from.cell, thread)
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
	const steps = record.steps ?? [];
	if (
		record.kind === "unblock" &&
		!(says(record.title) && says(record.matters) && steps.length > 0)
	) {
		return "the ask is a to-do with no title, no word on why it is his, or no steps";
	}
	if (!steps.every(says)) return "one of the ask's steps says nothing";
	if (
		record.minutes !== undefined &&
		!(Number.isInteger(record.minutes) && record.minutes >= 0)
	) {
		return "the ask's minutes aren't a whole number of minutes";
	}
	if (record.due !== undefined && Number.isNaN(Date.parse(record.due))) {
		return "the ask's due isn't a time";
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

/**
 * The `omni` of the message that takes an ask back, sent `re` the one
 * that opened it: why, and the id of the ask said in its place where
 * it was said again, so a reader that folds no thread still counts
 * one (FZ9MFJ 135c5d5a).
 */
export function askWithdrawn(why: string, by?: string): Omni {
	return { withdraws: { why, ...(by !== undefined ? { by } : {}) } };
}

/**
 * The `omni` of the message that settles an ask, sent `re` the one
 * that opened it: said only where the person acted or a to-do's check
 * passed, since every door reads settled as his act. It carries his
 * own `words` where he answered in them.
 */
export function askSettled(words?: string): Omni {
	return {
		settles: true,
		...(words !== undefined ? { words: wordsWithin(words) } : {}),
	};
}

/** The text names of a record a reader takes, each as text or not at all. */
const TEXTS = [
	"title",
	"words",
	"happened",
	"matters",
	"act",
	"when",
	"where",
	"due",
] as const;

/** The names of a record that hold a list of text. */
const LISTS = ["choices", "follows", "steps"] as const;

/** The text names of an asker a reader takes beside its address. */
const FROM_TEXTS = ["name", "hypha", "machine"] as const;

/** `value` where it is a list of text, else nothing. */
const textsIn = (value: unknown): readonly string[] | undefined =>
	Array.isArray(value) &&
	value.every((one): one is string => typeof one === "string")
		? value
		: undefined;

/**
 * The ask `message` opens, as a reader may take it: nothing where it
 * carries none, or one no face should draw.
 *
 * A node vouches for a message's `from` and reads nothing in its
 * `omni`, so a record names its own asker unchecked: taken as said,
 * any sender could show the person an ask as another cell's (#2891's
 * round, F20). So a record counts only where its asker is the
 * message's own sender and each field is the shape the record says,
 * and what a writer holds a record to ({@link askRefusal}) is held
 * here again, since a reader can count on no writer. A name the
 * record doesn't know is left out.
 */
export function askOf(
	message: Pick<Message, "from" | "omni">,
): AskRecord | undefined {
	const said = message.omni?.ask;
	if (!isRecord(said) || said.schema !== ASK_SCHEMA) return undefined;
	const { id, thread, from, at, target } = said;
	const kind = ASK_KINDS.find((one) => one === said.kind);
	if (typeof id !== "string" || typeof thread !== "string") return undefined;
	if (kind === undefined || said.state !== "open") return undefined;
	if (!isRecord(from) || from.cell !== message.from) return undefined;
	if (!isRecord(at) || typeof at.opened !== "string") return undefined;
	const asker: { -readonly [name in keyof AskFrom]: AskFrom[name] } = {
		cell: message.from,
	};
	for (const name of FROM_TEXTS) {
		const value = from[name];
		if (value === undefined) continue;
		if (typeof value !== "string") return undefined;
		asker[name] = value;
	}
	const texts: { [name in (typeof TEXTS)[number]]?: string } = {};
	for (const name of TEXTS) {
		const value = said[name];
		if (value === undefined) continue;
		if (typeof value !== "string") return undefined;
		texts[name] = value;
	}
	const lists: { [name in (typeof LISTS)[number]]?: readonly string[] } = {};
	for (const name of LISTS) {
		if (said[name] === undefined) continue;
		const list = textsIn(said[name]);
		if (list === undefined) return undefined;
		lists[name] = list;
	}
	const { minutes, restates } = said;
	if (minutes !== undefined && typeof minutes !== "number") return undefined;
	if (restates !== undefined && restates !== true) return undefined;
	if (target !== undefined && !isRecord(target)) return undefined;
	const { kind: opens, url } = target ?? {};
	if (
		target !== undefined &&
		!(typeof opens === "string" && typeof url === "string")
	) {
		return undefined;
	}
	const record: AskRecord = {
		schema: ASK_SCHEMA,
		id,
		kind,
		from: asker,
		...texts,
		...lists,
		...(minutes !== undefined ? { minutes } : {}),
		...(restates === true ? { restates } : {}),
		...(typeof opens === "string" && typeof url === "string"
			? { target: { kind: opens, url } }
			: {}),
		thread,
		state: "open",
		at: { opened: at.opened },
	};
	return askRefusal(record) === undefined ? record : undefined;
}
