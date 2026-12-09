/**
 * What was typed where pi put a skill's text in its place.
 *
 * A skill asked for by name reaches a session as the skill's whole
 * text, then what was typed after the name. Whatever keeps or shows
 * the person's words wants the line they typed, not a page they never
 * wrote: the record of their lines (own-lines.ts), and a recall of
 * what sessions wrote (lib/internal/logs/wrote.ts), which a node runs
 * with no pi beside it, so this imports nothing.
 */

/**
 * What pi puts where a skill was asked for by name: its first group
 * the skill's name. The skill's whole text follows, then what was
 * typed after the name.
 */
const SKILL_OPENS = /^<skill name="([^"\n]+)" location="[^"\n]*">\n/;

/** What ends a skill's text. */
const SKILL_ENDS = "\n</skill>";

/** `words` as typed, where pi put a skill's text in place of its name. */
export function skillTyped(words: string): string | undefined {
	const name = SKILL_OPENS.exec(words)?.[1];
	const ends = words.lastIndexOf(SKILL_ENDS);
	if (name === undefined || ends < 0) return undefined;
	const after = words.slice(ends + SKILL_ENDS.length);
	if (after !== "" && !after.startsWith("\n\n")) return undefined;
	return after === "" ? `/skill:${name}` : `/skill:${name} ${after.slice(2)}`;
}
