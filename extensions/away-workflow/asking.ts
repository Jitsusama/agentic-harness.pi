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
 * So a reply asks when it is marked `Needs you:`, which the model is
 * taught to end on and is read for certain: on a line of its last two
 * paragraphs, so a closing remark under it hides nothing, with what
 * it needs on that line, on the lines under it or in the paragraph
 * after it. A mark that says "nothing" asks nothing, with or without
 * its reason after it, as does one that says "nothing yet" or "nothing
 * more" so, and a quoted one is somebody else's. Unmarked,
 * it asks
 * when it ends on a question: its last line, or the line its closing
 * list of choices stands under ("Which do you want?", then the two).
 * A question with anything else after it is taken as answered or
 * rhetorical ("Is it live? Yes."), and so are a quoted line, a line
 * that only ends by quoting a question, and a heading over a list.
 * That misses "Do you want A or B? I'd pick A.", choices that each
 * run past a line, and a reply that asks in plain statements: no
 * phrase is matched and
 * no model is asked, since either would guess, and a list of what
 * needs someone that cries wolf is read by nobody. Such a reply is
 * reached by the mark, and by what its session knows without reading
 * it (`answered.ts`). A `Done:` or `Waiting:` line still says nothing
 * is left for the person, whatever came before it.
 */

import { endingOf, lastLineOf } from "../../lib/internal/session/ending.ts";

/** Markdown a model dresses a line's start in: a bullet, a number, a heading, emphasis. */
const DRESSING = /^(?:(?:[-*+]|#{1,6}|\d+[.)])\s+)*[*_]*/;

/** The mark a line opens with when its reply needs its person. */
const NEEDS_YOU = /^needs you[*_]*:[*_]*\s*/i;

/** A fenced block of code, whose question marks ask nothing. */
const FENCED = /^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm;

/** What a mark says when its reply needs nothing: no ask at all. */
const NOTHING =
	/^(?:nothing|none|n\/a|no)(?:\s+(?:yet|more|else|now|further|here|at all|for now|right now))*[.!]?$/i;

/** A flat nothing: the word, with at most how flat it is. */
const FLAT =
	/^(?:nothing|none)(?:\s+(?:at all|now|right now|here|needed|from you))*/i;

/**
 * A nothing for now: the word, with how far it reaches. It asks
 * nothing in this reply and leaves an earlier ask standing.
 */
const FOR_NOW =
	/^(?:nothing|none)(?:\s+(?:yet|more|else|now|further|here|at all|for now|right now|needed|from you))*/i;

/** What sets a nothing's reason off from it, or ends the line. */
const SET_OFF = /^(?:[.!]?$|[.!,;:]\s+|\s*[-\u2013\u2014]+\s+|\s+\()/;

/** A reason that holds something back, or asks after all. */
const HOLDS_BACK =
	/^(?:but|except|unless|until|besides|beyond|yet|other than|apart from|aside from)\b|\?[)*_]*$/i;

/** A question mark that ends a line, with only its emphasis closing after it. */
const ENDS_ASKING = /\?[*_]*$/;

/** A line that is one item of a list. */
const LIST_ITEM = /^(?:[-*+]|\d+[.)])\s+/;

/** A line quoted from elsewhere. */
const QUOTED = /^>/;

/** A line set as a heading: by its marks, or wholly in bold. */
const HEADING = /^(?:#{1,6}\s|\*\*[^*]+\*\*$|__[^_]+__$)/;

/** How many of a reply's last paragraphs its mark is looked for in. */
const MARKED_WITHIN = 2;

/** A reply's paragraphs as their lines, its fenced code set aside. */
function paragraphs(text: string): string[][] {
	return text
		.replace(FENCED, "")
		.split(/\n\s*\n/)
		.map((block) =>
			block
				.split("\n")
				.map((line) => line.trim())
				.filter((line) => line !== ""),
		)
		.filter((lines) => lines.length > 0);
}

/** A line without the markdown it opens and closes with. */
function undressed(line: string): string {
	return line
		.replace(DRESSING, "")
		.replace(/[*_]+$/, "")
		.trim();
}

/**
 * Whether what a mark says is a flat nothing: `nothing` or `none`,
 * alone or with its reason set off after it ("nothing, a peer
 * answered it."). "Nothing else", "nothing more" and "nothing yet"
 * are none: they say this reply adds no ask, and leave an earlier
 * one standing. Nor is a reason that holds something back ("nothing,
 * but ...") or ends on a question.
 */
function flatNothing(said: string): boolean {
	return nothingThen(FLAT, said);
}

/**
 * Whether what a mark says opens as `nothing` does and goes on only
 * with a reason set off after it that holds nothing back.
 */
function nothingThen(nothing: RegExp, said: string): boolean {
	const opening = nothing.exec(said)?.[0];
	if (opening === undefined) return false;
	const rest = said.slice(opening.length);
	const off = SET_OFF.exec(rest)?.[0];
	if (off === undefined) return false;
	return !HOLDS_BACK.test(rest.slice(off.length).trim());
}

/**
 * Whether a reply's last line is the mark saying a flat nothing, as
 * `Needs you: nothing` does: its own word that nothing of it waits on
 * its person, which takes back a question an earlier reply asked.
 * Only the last line counts, as for an ending, so a mark higher up,
 * or one with a closing remark under it, takes nothing back; nor does
 * a quoted one, which is somebody else's.
 */
export function needsNothing(text: string): boolean {
	const bare = undressed(lastLineOf(text));
	if (!NEEDS_YOU.test(bare)) return false;
	return flatNothing(undressed(bare.replace(NEEDS_YOU, "")));
}

/**
 * What a reply says it needs its person for, where a line of its last
 * two paragraphs is marked `Needs you:`: what follows the mark, or,
 * where the mark stands alone, the lines under it, in its paragraph or
 * else the one after. Nothing where no line is marked, or the mark
 * says nothing.
 */
export function needsYouLine(text: string): string | undefined {
	const all = paragraphs(text);
	const first = Math.max(0, all.length - MARKED_WITHIN);
	for (let within = all.length - 1; within >= first; within--) {
		const lines = all[within] ?? [];
		for (let at = lines.length - 1; at >= 0; at--) {
			const bare = undressed(lines[at] ?? "");
			if (!NEEDS_YOU.test(bare)) continue;
			const said = undressed(bare.replace(NEEDS_YOU, ""));
			if (said !== "") {
				// A nothing for now with its reason after it asks nothing
				// either: on 10 December "nothing yet. Your go comes once the
				// gate ends." rang for its person as a question.
				return NOTHING.test(said) || nothingThen(FOR_NOW, said)
					? undefined
					: said;
			}
			const rest = lines.slice(at + 1);
			const under = (rest.length > 0 ? rest : (all[within + 1] ?? []))
				.map(undressed)
				.filter((line) => line !== "");
			return under.length > 0 ? under.join("; ") : undefined;
		}
	}
	return undefined;
}

/**
 * The question a reply ends on: its last line, or the line its closing
 * list of choices stands under, where that ends in a question mark.
 */
function endsOn(text: string): string | undefined {
	const lines = paragraphs(text).flat();
	let at = lines.length - 1;
	// Its choices, when it closes on a list: the question is over them.
	while (
		at > 0 &&
		LIST_ITEM.test(lines[at] ?? "") &&
		!ENDS_ASKING.test(lines[at] ?? "")
	) {
		at--;
	}
	const line = lines[at];
	if (line === undefined || QUOTED.test(line)) return undefined;
	if (!ENDS_ASKING.test(line)) return undefined;
	// A heading over a list is what the list is about, not an ask,
	// numbered or not.
	if (at < lines.length - 1 && HEADING.test(line.replace(LIST_ITEM, ""))) {
		return undefined;
	}
	return line;
}

/**
 * The line of a reply that asks its person something: what its
 * `Needs you:` mark says, else the question it ends on. Nothing where
 * it asks nothing, or ends `Done:` or `Waiting:`, which say nothing is
 * left for them. A `Blocked:` line is no ask here: it says its own
 * want.
 */
export function askIn(text: string): string | undefined {
	if (endingOf(text) !== undefined) return undefined;
	return needsYouLine(text) ?? endsOn(text);
}
