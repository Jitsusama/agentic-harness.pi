/**
 * What a file's look opens, read as text, for a look that crosses to
 * a machine the file is not on: a cloud room's look of a report names
 * a path only the room holds, so the person's launcher had a row with
 * choices and nothing to open (10 December).
 */

import { closeSync, constants, fstatSync, openSync, readSync } from "node:fs";

/** A file's text as a look carries it, and whether it was cut short. */
export interface LookText {
	readonly text: string;
	readonly cut: boolean;
}

/** The most bytes one character of JavaScript's count takes as UTF-8. */
const BYTES_A_CHARACTER = 3;

/** The most bytes a character cut off at the end of a read can lack. */
const CUT_CHARACTER_BYTES = 3;

/**
 * Control and format characters and the two separators that break a
 * line, each but the newline and the tab: what a launcher draws of
 * the text is then what its file says, with no mark turning it.
 */
const DROPPED = /(?![\n\t])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

/**
 * Whether `text` holds only what {@link lookTextOf} leaves in one: no
 * control or format character but the newline and the tab.
 */
export function readsAsLookText(text: string): boolean {
	return text.search(DROPPED) === -1;
}

/**
 * The head of the file at `path`, at most `bytes` of it, and whether
 * the file holds more, or nothing where it is no file that can be
 * read: a folder, a pipe or a device is never opened to be waited on.
 */
function headOf(
	path: string,
	bytes: number,
): { head: Buffer; more: boolean; size: number } | undefined {
	let file: number | undefined;
	try {
		// Never waited on, and never taken as this process's terminal.
		file = openSync(
			path,
			constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOCTTY,
		);
		const stat = fstatSync(file);
		if (!stat.isFile()) return undefined;
		const head = Buffer.alloc(bytes + 1);
		let held = 0;
		while (held < head.length) {
			const read = readSync(file, head, held, head.length - held, null);
			if (read === 0) break;
			held += read;
		}
		return {
			head: head.subarray(0, Math.min(held, bytes)),
			more: held > bytes,
			size: stat.size,
		};
	} catch {
		return undefined;
	} finally {
		if (file !== undefined) closeSync(file);
	}
}

/**
 * `head` read as UTF-8, or nothing where it is not: where the file
 * held `more`, the read may have ended inside a character, so up to
 * that character's bytes are left off the end.
 */
function decoded(head: Buffer, more: boolean): string | undefined {
	const utf8 = new TextDecoder("utf-8", { fatal: true });
	for (let off = 0; off <= (more ? CUT_CHARACTER_BYTES : 0); off++) {
		if (off > head.length) break;
		try {
			return utf8.decode(head.subarray(0, head.length - off));
		} catch {
			// Read again a byte shorter, while a cut character could explain it.
		}
	}
	return undefined;
}

/** `text` held to `most` characters, with no pair of them cut in two. */
export function headOfText(text: string, most: number): string {
	if (text.length <= most) return text;
	const last = text.charCodeAt(most - 1);
	const splits = last >= 0xd800 && last <= 0xdbff;
	return text.slice(0, splits ? most - 1 : most);
}

/**
 * The text of the file at `path`, at most `most` characters of it as
 * JavaScript counts them, or nothing where it can't be read as text:
 * no file, an empty one, one holding a zero byte, or one that is not
 * UTF-8. Control and format characters are dropped but for newlines
 * and tabs, so a carriage return goes and its line break stays. Only
 * the head of a long file is read, never the whole of it.
 */
export function lookTextOf(path: string, most: number): LookText | undefined {
	return lookFileOf(path, most)?.text;
}

/** The file a look names, read once: its size, and its text where it has one. */
export interface LookFile {
	/** The whole file's size in bytes, as it stood when it was read. */
	readonly bytes: number;
	/** Its text as {@link lookTextOf} gives it, where it is text. */
	readonly text?: LookText;
}

/**
 * The file at `path` as a look carries it, or nothing where it is no
 * file that can be read. One with a size and no text is empty or is
 * not text.
 */
export function lookFileOf(path: string, most: number): LookFile | undefined {
	const read = headOf(path, most * BYTES_A_CHARACTER);
	if (read === undefined) return undefined;
	if (read.head.includes(0)) return { bytes: read.size };
	const whole = decoded(read.head, read.more)?.replace(DROPPED, "");
	if (whole === undefined || whole === "") return { bytes: read.size };
	const text = headOfText(whole, most);
	return {
		bytes: read.size,
		text: { text, cut: read.more || text.length < whole.length },
	};
}
