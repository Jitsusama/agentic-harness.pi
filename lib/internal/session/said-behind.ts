/**
 * Words the harness places right behind a line of the person's, in what
 * each request sends the model.
 *
 * A note about a line the person said has one place it is sure to be
 * read with that line: behind it. A message steered in beside the line
 * was tried first, twice (job-workflow's answer-first on 4 December,
 * then the standing's note that day): where pi reads one steer a step,
 * the note is read a step before the line it is about, and a whole run
 * before a line that waits for the run to end. So the session records
 * the line's own time as pi reads it, with the words to place behind
 * it, and each request is handed the line and then the words, from the
 * one that first carries the line on. A session that comes back takes
 * the records up again, so a request sent after a reload opens as the
 * ones before it did and the provider's cache of them still holds,
 * whatever the words have come to say since.
 *
 * Never in the system prompt, which would rewrite the cache of every
 * session, and never in the person's own message, which stays their
 * words alone for whatever reads the log.
 *
 * The record stays extension state a rolled log carries (rollover.ts),
 * never one left in the parent log: it is written just ahead of its
 * line, and a compaction may keep from that line on, which would leave
 * the record behind and send the kept line without what its earlier
 * requests had behind it.
 *
 * Two keepers may each hold a note for one line: a line typed into a
 * run after an hour away has job-workflow's answer-first and the
 * standing's. Each keeper places its own as a request is made, in
 * whatever order pi calls them, so the order behind the line is fixed
 * here and not by who was called last: the note for a line typed into
 * a run stands nearest the line, and any other behind it (council
 * 000011, F43).
 */

import type { ContextEvent } from "@earendil-works/pi-coding-agent";
import { isProgramsLineAsPerson } from "../../mesh/steer-whose.ts";
import { isRecord } from "../record.ts";
import { isPersonsOwnText } from "./driven.ts";

/** A message of those a request sends. */
type Sent = ContextEvent["messages"][number];

/**
 * The note for a line typed into a run (job-workflow's answer-first),
 * which stands nearest its line whatever else stands behind it.
 */
export const NEAREST_NOTE = "typed-line-answer-first";

/**
 * What the session records of a line pi read: the time its message
 * carries, and what is placed behind it, so a line read under other
 * words keeps them.
 */
export interface SaidBehindRecord {
	readonly at: number;
	readonly says: string;
}

/** The person's lines pi has read, and what the model is told behind each. */
export interface SaidBehind {
	/** Take up a line pi read, once the session holds its `record`. */
	read(record: SaidBehindRecord): void;
	/** Take up the lines a session's `entries` record, and no others. */
	restore(entries: readonly unknown[]): void;
	/**
	 * `messages` with the words behind each recorded line they hold, or
	 * nothing when they hold none.
	 */
	beside(messages: readonly Sent[]): Sent[] | undefined;
}

/**
 * Keep the person's lines pi reads, by the time each one's message
 * carries, under `customType`: the custom entry that records a line
 * and the custom message that carries the words behind it.
 */
export function saidBehind(customType: string): SaidBehind {
	let lines = new Map<number, string>();
	return {
		read({ at, says }) {
			lines.set(at, says);
		},
		restore(entries) {
			lines = new Map(
				entries
					.flatMap((entry) => recordOf(entry, customType))
					.map(({ at, says }) => [at, says]),
			);
		},
		beside(messages) {
			// A message of a recorded time that isn't the person's own words
			// is another's, made in the same millisecond. A program's line
			// under their name was recorded while it read as theirs, and
			// keeps what its earlier requests had behind it.
			const behind = (message: Sent) =>
				isPersonsLine(message) || wasReadAsTheirs(message)
					? lines.get(message.timestamp)
					: undefined;
			if (!messages.some((message) => behind(message) !== undefined))
				return undefined;
			const placed: Sent[] = [];
			// The note not yet placed, which the nearest note goes ahead of.
			let waiting: Sent | undefined;
			for (const message of messages) {
				if (waiting && !goesAhead(message)) {
					placed.push(waiting);
					waiting = undefined;
				}
				placed.push(message);
				const says = behind(message);
				if (says !== undefined) {
					waiting = told(customType, message.timestamp, says);
				}
			}
			if (waiting) placed.push(waiting);
			return placed;
		},
	};
}

/**
 * Whether `message`, met right behind a line, stays ahead of a note
 * waiting to be placed there: only the nearest note does, which its
 * own keeper never meets, placing it once.
 */
function goesAhead(message: Sent): boolean {
	return message.role === "custom" && message.customType === NEAREST_NOTE;
}

/** The words `says`, as they stand behind a line read at `at`. */
function told(customType: string, at: number, says: string): Sent {
	return {
		role: "custom",
		customType,
		content: says,
		display: false,
		timestamp: at,
	};
}

/**
 * Whether a message pi reads or sends is a line of the person's: a
 * user's, whose words are their own and neither the harness's under
 * its header nor a peer's in its frame.
 */
export function isPersonsLine(message: Sent): boolean {
	return lineWords(message) !== undefined;
}

/** The words of a line of the person's, or none for any other message. */
export function lineWords(message: Sent): string | undefined {
	const words = userWords(message);
	return words !== undefined && isPersonsOwnText(words) ? words : undefined;
}

/**
 * Whether a message is a program's line under the person's name, which
 * read as a line of theirs until 11 December 2026: a session that
 * recorded a note for one then still sends it there, since the prompt
 * is never edited. None is recorded for such a line now.
 */
function wasReadAsTheirs(message: Sent): boolean {
	const words = userWords(message);
	return words !== undefined && isProgramsLineAsPerson(words);
}

/** A user message's words, its parts joined, or none for another's. */
function userWords(message: Sent): string | undefined {
	if (message.role !== "user") return undefined;
	const { content } = message;
	return typeof content === "string"
		? content
		: content.map((part) => (part.type === "text" ? part.text : "")).join(" ");
}

/** What a session entry records of a line, or none for another entry. */
function recordOf(entry: unknown, customType: string): SaidBehindRecord[] {
	if (!isRecord(entry) || entry.type !== "custom") return [];
	if (entry.customType !== customType) return [];
	if (!isRecord(entry.data)) return [];
	const { at, says } = entry.data;
	return typeof at === "number" && typeof says === "string"
		? [{ at, says }]
		: [];
}
