/**
 * Whether a quest's README marks it to keep its documents home.
 *
 * Such a quest's documents never leave the machine that keeps them:
 * its node answers an ask for one with the quest's record alone. What
 * this package says of a quest where other machines read, as a
 * session's presence does, must then say no more than its id.
 *
 * The mark is read as mycelium's node reads it (its `keeps_home` and
 * `marks`), line by line through no YAML reader, which would pass over
 * a key it reads another way than its writer meant. So any word said
 * for `documents` keeps them: in any case, quoted or not, set in, or
 * said on the line below its key. Only YAML's own words for nothing,
 * unquoted, and a key with nothing said for it, leave the quest as any
 * other. A README that can't be read as one keeps them too: one with a
 * NUL byte, one whose front matter never closes, one holding nothing,
 * and one that isn't there. Where the two readings differ, this one
 * keeps more: a quoted `null`, or a note after the word.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { splitFrontMatter } from "./frontmatter.ts";

/** The key, where no letter, digit, `_` or `-` runs into it, and what follows its colon. */
const KEY = /(?<![\p{L}\p{N}_-])["']?documents["']?[ \t]*:([\s\S]*)$/iu;

/** YAML's words for nothing. */
const NOTHING: ReadonlySet<string> = new Set(["null", "~"]);

/** Where one line ends, as any writer ends one. */
const LINE_END = /\r\n|\n|\r/;

/** Whether `front`, a README's front matter, says a word for `documents`. */
export function keepsDocumentsHome(front: string): boolean {
	const lines = front.split(LINE_END);
	return lines.some((line, at) => {
		const said = KEY.exec(line);
		if (!said) return false;
		const word = (said[1] ?? "").trim();
		if (word !== "") return !NOTHING.has(word.toLowerCase());
		// No word on its line: the next line that isn't blank, set in or
		// opening a list, is where its word is said.
		const below = lines.slice(at + 1).find((one) => one.trim() !== "");
		return below !== undefined && /^[ \t-]/.test(below);
	});
}

/** A line with nothing on it but blanks and a byte-order mark. */
const BLANK = /^[\uFEFF \t]*$/;

/**
 * Whether `text`, a quest's README, keeps the quest's documents home:
 * by its node's reading of where the front matter lies, or by this
 * package's own, which also reads one whose opening is set in.
 */
export function readmeKeepsHome(text: string): boolean {
	return (
		keptAsItsNodeReads(text) ||
		keepsDocumentsHome(splitFrontMatter(text)?.fmText ?? "")
	);
}

function keptAsItsNodeReads(text: string): boolean {
	if (text.includes("\u0000")) return true;
	const lines = text.split(LINE_END);
	const opens = lines.findIndex((line) => !BLANK.test(line));
	// A README holding nothing says nothing either way, so it is kept.
	if (opens === -1) return true;
	if ((lines[opens] ?? "").replace(/^\uFEFF+/, "").trimEnd() !== "---") {
		return false;
	}
	const rest = lines.slice(opens + 1);
	const closes = rest.findIndex((line) => line.trimEnd() === "---");
	if (closes === -1) return true;
	return keepsDocumentsHome(rest.slice(0, closes).join("\n"));
}

/** Whether the quest in `questDir` keeps its documents home; one whose README can't be read does. */
export function questKeepsHome(questDir: string): boolean {
	try {
		return readmeKeepsHome(readFileSync(join(questDir, "README.md"), "utf8"));
	} catch {
		return true;
	}
}
