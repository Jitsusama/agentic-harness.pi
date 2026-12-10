/**
 * The last of what a command said, cut to what an answer can hold.
 *
 * A push check or a push road that fails is said with the end of its
 * output, and a command may print far more than an answer should
 * carry, or a whole report on one line. So the end is found from the
 * stream's end, never by splitting it whole, and bounded three ways:
 * by lines, by each line's length and by the tail's length in all.
 */

/** How many of a command's last lines an answer shows. */
export const TAIL_LINES = 40;

/** The most of one line an answer shows, since one line can be a whole report. */
const LINE_CHARS = 400;

/** The most of a command's tail an answer shows, in characters. */
const TAIL_CHARS = 6000;

/** The code units that open a surrogate pair, which no cut may end on. */
const HIGH_SURROGATE_FIRST = 0xd800;
const HIGH_SURROGATE_LAST = 0xdbff;

/**
 * The last of `lines` a refusal shows: at most its last lines, each cut
 * to a line's most, and no more than the tail's most in all, so a
 * check printing a report on one line can't fill the answer (#2557's
 * round, D).
 */
export function boundedTail(lines: readonly string[]): string[] {
	const tail: string[] = [];
	let left = TAIL_CHARS;
	for (const line of lines.slice(-TAIL_LINES).reverse()) {
		const kept = wholeCharacters(line, LINE_CHARS);
		const shown =
			kept.length < line.length
				? `${kept}... (${line.length - kept.length} more characters)`
				: line;
		if (shown.length > left) break;
		left -= shown.length;
		tail.unshift(shown);
	}
	return tail;
}

/**
 * The last `most` lines of `stream`, found from its end, and whether
 * any came before them.
 */
export function lastLines(
	stream: string,
	most: number,
): { lines: string[]; more: boolean } {
	const lines: string[] = [];
	let end = stream.length;
	while (lines.length < most && end > 0) {
		const start = stream.lastIndexOf("\n", end - 1) + 1;
		lines.unshift(stream.slice(start, end).replace(/\r$/, ""));
		end = start - 1;
	}
	return { lines, more: end > 0 };
}

/**
 * The first `most` code units of `line`, one fewer where the cut would
 * split a surrogate pair: a lone half in a tool's answer can make a
 * provider refuse every later request (#2557's light round, B).
 */
function wholeCharacters(line: string, most: number): string {
	if (line.length <= most) return line;
	const before = line.charCodeAt(most - 1);
	const splits =
		before >= HIGH_SURROGATE_FIRST && before <= HIGH_SURROGATE_LAST;
	return line.slice(0, splits ? most - 1 : most);
}
