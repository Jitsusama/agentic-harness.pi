/**
 * Whether a quest's README marks it to keep its documents home.
 *
 * Such a quest's documents never leave the machine that keeps them:
 * its node answers an ask for one with the quest's record alone. What
 * this package says of a quest where other machines read, as a
 * session's presence does, must then say no more than its id.
 *
 * The mark is read as mycelium's node reads it, line by line through
 * no YAML reader, which would pass over a key it reads another way
 * than its writer meant. So any word said for `documents` keeps them:
 * in any case, quoted or not, set in, or said on the line below its
 * key. Only YAML's own words for nothing, unquoted, and a key with
 * nothing said for it, leave the quest as any other.
 */

/** The key, where no letter, digit, `_` or `-` runs into it, and what follows its colon. */
const KEY = /(?<![\p{L}\p{N}_-])["']?documents["']?[ \t]*:(.*)$/iu;

/** YAML's words for nothing. */
const NOTHING: ReadonlySet<string> = new Set(["null", "~"]);

/** How far a line is set in. */
function setIn(line: string): number {
	return line.length - line.trimStart().length;
}

/** Whether `front`, a README's front matter, says a word for `documents`. */
export function keepsDocumentsHome(front: string): boolean {
	const lines = front.split(/\r\n|\n|\r/);
	return lines.some((line, at) => {
		const said = KEY.exec(line);
		if (!said) return false;
		const word = (said[1] ?? "").trim();
		if (word !== "") return !NOTHING.has(word.toLowerCase());
		// No word on its line: one set in below it, or a list, is its word.
		const below = lines.slice(at + 1).find((one) => one.trim() !== "");
		return (
			below !== undefined &&
			(setIn(below) > setIn(line) || below.trimStart().startsWith("-"))
		);
	});
}
