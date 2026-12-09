/**
 * What a log's line holds of the person's words and the model's, and
 * the lines of them that say something.
 *
 * A recall answers a word with the lines a session's person typed and
 * its model wrote that hold it. Only their words are read: what a tool
 * printed, what one was called with, what the model thought and a
 * picture are where a key or a token gets printed, and are no line.
 * Nor is what reached a session as a user's and no person wrote: what
 * the harness said in their place, and a steer of the machine's or of
 * a peer agent's, told as the harness itself tells them
 * (session/driven.ts), since a line answered as the person's is read
 * as what they asked for. Where they asked for a skill by name, the
 * line they typed stands for the skill's text pi put in its place.
 * Each line is held to one printable line of bounded length, so it
 * can be shown as text and act on nothing.
 *
 * The person's portal reads the logs of its own machine by rules
 * these were written from, and they are held to its reader's cases,
 * so a session on another machine reads as one beside it does. They
 * differ where the harness knows its own logs better: the portal's
 * reader leaves out a user's text only where it opens with the first
 * words of the harness's header, so it keeps an older turn of the
 * harness's, a steer and a skill's page as the person's, and drops a
 * line a person began with those words. And two things differ in no
 * line: one is counted here by its characters, there by the squares
 * it draws in, and a first word too long for a line is cut here at
 * its end, there in its middle.
 */

import { isRecord } from "../record.ts";
import { isPersonsOwnText } from "../session/driven.ts";
import { skillTyped } from "../session/skill-words.ts";
import { drawsAsNothing } from "../unseen.ts";

/** The most characters of one line of theirs, its ellipsis counted. */
export const LINE_LONGEST = 400;

/**
 * How pi writes that a line of a log is something the person typed,
 * or something the model said: looked for in a line's bytes before it
 * is read as JSON, since most of a log is what tools printed, by the
 * megabyte.
 */
const ROLES: readonly string[] = ['"role":"user"', '"role":"assistant"'];

/** What ends a line that was cut. */
const CUT = "\u2026";

/** The small words a cut never ends on, so it reads as a cut. */
const SMALL: ReadonlySet<string> = new Set([
	"a",
	"an",
	"the",
	"of",
	"for",
	"with",
	"to",
	"in",
	"on",
	"and",
	"so",
	"from",
]);

/**
 * An id that can name a log's entry to whoever is answered: letters,
 * digits, `-` and `_`, so it is no path and no option of a program's.
 */
const PLAIN_ID = /^[A-Za-z0-9_-]{1,96}$/;

/** Whether a line says anything: a rule, a fence or a blank says none. */
const SAYS = /[\p{L}\p{N}]/u;

/** A character that parts words without being a letter of one. */
const PARTS = /[\t\v\f\u0085\u2028\u2029]/u;

/** A control character, which a terminal would act on. */
const CONTROL = /\p{Cc}/u;

/** Who wrote a line. */
export type Who = "person" | "model";

/** What one entry of a log holds of their words. */
export interface Written {
	/** The entry's id. */
	readonly entry: string;
	readonly who: Who;
	/** Its text, every line of it. */
	readonly text: string;
}

/** Whether a log's line, as bytes, may hold their words. */
export function mayHoldWords(line: Buffer): boolean {
	return ROLES.some((role) => line.includes(role));
}

/** The text of a message's content: a string, or its text parts. */
function textOf(content: unknown): string | undefined {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return undefined;
	const texts: string[] = [];
	for (const part of content) {
		if (isRecord(part) && part.type === "text" && typeof part.text === "string")
			texts.push(part.text);
	}
	return texts.join("\n");
}

/**
 * What a log's line holds of their words: none for anything else a
 * log keeps, for a line that is no JSON, and for an entry with no
 * plain id to be told by.
 */
export function written(line: string): Written | undefined {
	if (!ROLES.some((role) => line.includes(role))) return undefined;
	let entry: unknown;
	try {
		entry = JSON.parse(line);
	} catch {
		return undefined;
	}
	if (!isRecord(entry) || entry.type !== "message") return undefined;
	const message = entry.message;
	if (!isRecord(message)) return undefined;
	const who: Who | undefined =
		message.role === "user"
			? "person"
			: message.role === "assistant"
				? "model"
				: undefined;
	if (who === undefined) return undefined;
	const text = textOf(message.content);
	if (text === undefined) return undefined;
	if (who === "person" && !isPersonsOwnText(text)) return undefined;
	const id = entry.id;
	if (typeof id !== "string" || !PLAIN_ID.test(id)) return undefined;
	const theirs = who === "person" ? (skillTyped(text) ?? text) : text;
	return { entry: id, who, text: theirs };
}

/**
 * One line of a text as it is shown: what parts words drawn as a
 * space, every other control character and what draws as nothing
 * dropped, and no space at either end.
 */
function printable(line: string): string {
	let kept = "";
	for (const each of line) {
		if (PARTS.test(each)) kept += " ";
		else if (!CONTROL.test(each) && !drawsAsNothing(each)) kept += each;
	}
	return kept.trim();
}

/**
 * A line cut to {@link LINE_LONGEST} characters at a whole word,
 * ending in an ellipsis and never after a small word; one with no
 * word that fits is cut inside its first.
 */
function cut(line: string): string {
	const letters = Array.from(line);
	if (letters.length <= LINE_LONGEST) return line;
	const room = LINE_LONGEST - CUT.length;
	const words = line.split(" ");
	const first = words[0] ?? "";
	if (Array.from(first).length > room)
		return `${Array.from(first).slice(0, room).join("")}${CUT}`;
	const kept: string[] = [];
	let length = 0;
	for (const word of words) {
		const longer = length + Array.from(word).length + (kept.length > 0 ? 1 : 0);
		if (longer > room) break;
		kept.push(word);
		length = longer;
	}
	while (kept.length > 1 && SMALL.has((kept.at(-1) ?? "").toLowerCase()))
		kept.pop();
	return `${kept.join(" ")}${CUT}`;
}

/**
 * The lines of a text that say something, each as one printable line
 * cut to {@link LINE_LONGEST}: a rule, a fence or a blank line says
 * nothing to find. A line's place among these is how it is told from
 * every other line of its entry.
 */
export function said(text: string): string[] {
	const lines: string[] = [];
	for (const raw of text.split("\n")) {
		const line = printable(raw);
		if (SAYS.test(line)) lines.push(cut(line));
	}
	return lines;
}
