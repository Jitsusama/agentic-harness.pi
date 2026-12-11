/**
 * A plain yes and a plain no, as a person types them to a session
 * that has just said what waits on their word.
 *
 * Joel, 11 December, typed "you have my word" to a session he had
 * started for three acts on a change another account wrote, and was
 * told to type a line that said each act; of that line he said "that
 * is not my rule". The rule kept is that the word is his, typed in
 * the session's own window, and never that it is said in a wording:
 * so where a tool has refused an act for want of his word and told
 * him so, or has shown him a draft, a line that says yes and nothing
 * else is that word.
 *
 * A yes is read narrowly, since it stands for whatever was held: a
 * word of assent ("yes", "ok", "sure") or a short saying of one ("do
 * it", "go ahead", "you have my word") and nothing else, so "yes, but
 * wait for the checks" is no plain yes and is left to be read as any
 * other line. Our security desk and our council read the first cut
 * the same day: a word of thanks or of leave-taking ("ok thanks",
 * "sounds good", "fine", "go away") was a yes to a merge held since
 * the morning. So a word that only acknowledges is none. A no is
 * read broadly, since a no that is missed lets an act go against his
 * word and one wrongly heard costs him one more line.
 */

import type { Act } from "./asked-acts.ts";

/** The most words a short no runs to. */
const WORDS_MOST = 8;

/** A word that assents by itself. */
const WORD =
	"yes|yep|yeah|yup|ok|okay|sure|alright|absolutely|definitely|approved|confirmed|granted|proceed";

/** A short saying of assent. */
const SAYING =
	"go ahead|go for it|go|do it|do so|do that|do this|do them|do both|do all(?: of (?:it|them|those|these)| (?:two|three|four|five))?|do (?:it|them|that) all|please do|you have my (?:word|approval|permission|blessing|go-ahead)";

/** How many of what waits a yes is said of: "yes, both". */
const HOW_MANY =
	"both|all|both of them|all of (?:it|them|those|these)|all (?:two|three|four|five)";

/** A line that is assent from end to end. */
const PLAIN_YES = new RegExp(
	`^(?:(?:${WORD}|${SAYING}|please|pls|and) )*(?:${WORD}|${SAYING})(?: (?:${HOW_MANY}))?(?: (?:please|pls))?$`,
);

/** A line as its words: lower case, its points and marks of emphasis left out. */
function wordsOf(line: string): string[] {
	return line
		.toLowerCase()
		.replace(/[\u2019\u2018`]/g, "'")
		.replace(/[.,!;:*_"()]/g, " ")
		.replace(/'s\b/g, "s")
		.split(/\s+/)
		.filter((word) => word !== "");
}

/** The lines of `typed` the person said themselves: none empty or quoted. */
function ownLines(typed: string): string[] {
	return typed
		.split("\n")
		.filter((line) => line.trim() !== "" && !line.trim().startsWith(">"));
}

/**
 * Whether what the person typed is a yes and nothing else: "yes",
 * "do it", "go ahead", "you have my word", "ok, do all three". Every
 * line of it is one, and none asks anything.
 */
export function saysPlainYes(typed: string): boolean {
	const lines = ownLines(typed);
	return (
		lines.length > 0 &&
		lines.every(
			(line) => !line.includes("?") && PLAIN_YES.test(wordsOf(line).join(" ")),
		)
	);
}

/** A line that opens with a no or a wait. */
const OPENS_NO =
	/^(?:no|nope|nah|stop|wait|hold|pause|cancel|abort|scrap|quit|enough|never\s?mind|not\s+(?:yet|now)|don'?t|do\s+not|leave\s+(?:it|that|them)|skip\s+(?:it|that|them)|forget\s+(?:it|that))\b/;

/** A no or a wait, wherever a short line holds one. */
const HOLDS_NO =
	/\b(?:no|not|never|nope|stop|wait|hold|pause|cancel|(?:do|does|did|should|would|could|ca|wo|is|are)n'?t)\b/;

/**
 * Whether what the person typed says no or wait: a line that opens
 * with one ("no", "wait", "not yet", "don't"), or a short one that
 * holds one anywhere ("I said not that one").
 */
export function saysPlainNo(typed: string): boolean {
	return ownLines(typed).some((line) => {
		const said = wordsOf(line).join(" ");
		return (
			OPENS_NO.test(said) ||
			(said.split(" ").length <= WORDS_MOST && HOLDS_NO.test(said))
		);
	});
}

/** The acts that each take a yes of their own: they land, end or post. */
const OWN_YES: ReadonlySet<Act> = new Set(["merge", "close", "say"]);

/** Whether a yes to `act` is a yes to that act alone. */
export function takesItsOwnYes(act: Act): boolean {
	return OWN_YES.has(act);
}

/**
 * What a yes to `act` on the change kept as `change` is kept under.
 * A merge, a close and a comment each have their own; every other
 * act lands and posts nothing, as a line that only names the change
 * already asks for each of them (asked-acts.ts), so they share one.
 */
export function yesKey(act: Act, change: string): string {
	return `${takesItsOwnYes(act) ? act : "tend"}:${change.toLowerCase()}`;
}
