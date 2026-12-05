/**
 * Whether a reply asks its person for something, and the line that
 * says what.
 *
 * On 4 December a background conversation had a production deploy
 * ready that wanted only Joel's go. Six replies in thirty-seven
 * minutes put it to him, and he learned of it by asking "where are we
 * at?": "i never knew you had anything ready for me regarding the
 * deploy. why the fuck didn't you try to get my attention?". The one
 * judge was a question mark at the end of the reply's last line, and
 * five of the six ended "say so, and I'll start it", a numbered
 * list's last item, or "Say go and I'll start."
 *
 * So a reply asks when its last line is marked `Needs you:`, which the
 * model is taught to end on and is read for certain, or when a line of
 * its last paragraph ends in a question mark, or its last line holds a
 * sentence that does ("Do you want A or B? I'd pick A."). A question
 * answered on its own line further up ("Is it? Yes.") is none. No
 * phrase is matched and no model is asked: a reply that asks in plain
 * statements is reached by the mark, and by what its session knows
 * without reading it (`answered.ts`). A `Done:` or `Waiting:` line
 * still says nothing is left for the person, whatever came before it.
 */

import { endingOf, lastLineOf } from "../../lib/internal/session/ending.ts";

/** Markdown a model dresses a line in: a bullet, a quote, bold. */
const DRESSING = /^(?:[-*>]\s+)*(?:\*\*|__)?/;

/** The mark a reply's last line opens with when it needs its person. */
const NEEDS_YOU = /^needs you(?:\*\*|__)?:(?:\*\*|__)?\s*/i;

/** A fenced block of code, whose question marks ask nothing. */
const FENCED = /^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm;

/** A span of code within a line. */
const CODE_SPAN = /`[^`\n]*`/g;

/** A question mark that ends a line, with only closing marks after it. */
const ENDS_ASKING = /\?["')\]*_]*$/;

/**
 * A question mark that ends a sentence within a line: before a space,
 * with only closing marks between. One inside a URL or a path is
 * followed by neither.
 */
const ASKS_WITHIN = /\?["')\]*_]*\s/;

/**
 * What a reply's last line says it needs its person for, where it is
 * marked `Needs you:`, without the mark and its dressing; nothing
 * where it isn't, or says nothing after the mark.
 */
export function needsYouLine(text: string): string | undefined {
	const bare = lastLineOf(text).replace(DRESSING, "");
	if (!NEEDS_YOU.test(bare)) return undefined;
	const said = bare
		.replace(NEEDS_YOU, "")
		.replace(/(?:\*\*|__)$/, "")
		.trim();
	return said === "" ? undefined : said;
}

/** The lines of a reply's last paragraph, its fenced code set aside. */
function lastParagraph(text: string): string[] {
	const blocks = text
		.replace(FENCED, "")
		.split(/\n\s*\n/)
		.map((block) => block.trim())
		.filter((block) => block !== "");
	return (blocks.at(-1) ?? "").split("\n").map((line) => line.trim());
}

/**
 * The line of a reply that asks its person something: what its
 * `Needs you:` line says, else the last line of its last paragraph
 * that ends in a question mark, or its very last line where a sentence
 * in it does. Nothing where it
 * asks nothing, or ends `Done:` or `Waiting:`, which say nothing is
 * left for them. A `Blocked:` line is no ask here: it says its own
 * want.
 */
export function askIn(text: string): string | undefined {
	if (endingOf(text) !== undefined) return undefined;
	const marked = needsYouLine(text);
	if (marked !== undefined) return marked;
	const lines = lastParagraph(text);
	return lines
		.filter((line, at) => {
			const read = line.replace(CODE_SPAN, "");
			return (
				ENDS_ASKING.test(read) ||
				(at === lines.length - 1 && ASKS_WITHIN.test(read))
			);
		})
		.at(-1);
}
