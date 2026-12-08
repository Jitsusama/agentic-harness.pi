/**
 * Whether a line the person typed asks for an act on a change.
 *
 * Nothing is done in the person's name to a change they did not write
 * (posting.ts). On 7 December Joel typed, in a session's own window,
 * that it make the edits on a change one of his agents' accounts
 * wrote; the edit was refused, and the session spent four turns
 * weighing whether his instruction was enough. "you are NOT allowed to
 * block me from valid work." The guard exists to stop a session acting
 * with no word from him, and the line he typed is that word. So an act
 * a line of his asks for goes on that line, with no showing and no
 * second word.
 *
 * What a line is read for, since the session's own account of what he
 * meant would be the model's:
 *
 * - It says the act, in the words a person says it to another ("make
 *   the edits", "take it out of draft", "land it", "reply to Sam"), of
 *   the change it names or, naming none, of whichever the session is
 *   at: which change he meant is the session's to read, as a person
 *   would. A line that names other changes alone says nothing of this
 *   one.
 * - Or it names this change, by its link or as `owner/name#12`, and
 *   the act is one that posts nothing and lands nothing: an edit, draft
 *   and ready, reviewers, a rerun, a reopen, a move in a stack. A
 *   merge, a close and a comment each take their own word, so that a
 *   line asking for a look at a change is never read as a go to land
 *   it, end it, or speak on it in his name.
 * - A line that says not to do the act is heard over every older line:
 *   an act done against his word can't always be taken back, and one
 *   not done costs him a line.
 *
 * The words are listed wide, since a word missing here refuses work he
 * asked for, and a word too many lets by only what a session then does
 * in a window he is told in. Whose line counts, how long, and what he
 * is told are the caller's (extensions/review-integration/typed.ts).
 */

import { APOSTROPHE, isNamed, NO, namedOn } from "./posting.ts";

/** An act on a change, as far as a typed line asks for one. */
export type Act =
	| "edit"
	| "ready"
	| "unready"
	| "reviewers"
	| "rerun"
	| "close"
	| "reopen"
	| "merge"
	| "retarget"
	| "say";

/**
 * The words that say each act: `does`, what a person says to have it
 * done, which a word that says no before it turns down; and `of`, what
 * it is done to or how it is put, which asks for it and turns nothing
 * down ("this is not the description I wanted, rewrite it").
 */
const WORDS: Record<Act, { does: string; of?: string }> = {
	edit: {
		does: "edit\\w*|updat\\w*|chang(?:e|ed|ing)|fix\\w*|rewr(?:ite|ites|iting|ote|itten)|reword\\w*|retitl\\w*|renam\\w*|amend\\w*|correct\\w*|tidy\\w*|tidied|polish\\w*|mend\\w*|label\\w*|assign\\w*|retarget\\w*|touch\\w*",
		of: "titles?|bod(?:y|ies)|descriptions?|base",
	},
	ready: {
		does: "ready|undraft\\w*|publish\\w*|open\\w*|land\\w*|merg\\w*|ship\\w*",
		of: "out\\s+of\\s+draft",
	},
	unready: { does: "draft\\w*|unready|park\\w*", of: "wip" },
	reviewers: {
		does: "request\\w*|assign\\w*|ask\\w*|ping\\w*|tag\\w*|add\\w*|invit\\w*|cc",
		of: "reviewers?|reviews?",
	},
	rerun: {
		does: "re-?r[ua]n\\w*|retr(?:y|ies|ied|ying)|retrigger\\w*|restart\\w*|kick\\w*|run",
		of: "ci|checks?|builds?|tests?|pipelines?|flak\\w*",
	},
	close: {
		does: "clos(?:e|es|ed|ing)|abandon\\w*|drop\\w*|withdr[ae]w\\w*|kill\\w*|retir\\w*|scrap\\w*",
	},
	reopen: { does: "re-?open\\w*|open\\w*|restor\\w*|reviv\\w*" },
	merge: {
		does: "merg\\w*|land\\w*|queu\\w*|ship\\w*|submit\\w*",
		of: "\\/merge|get\\s+(?:it|them|this|that|these|those)\\s+(?:in|through)",
	},
	retarget: {
		does: "retarget\\w*|restack\\w*|rebas\\w*|re-?point\\w*|mov(?:e|es|ed|ing)",
		of: "stacks?|base",
	},
	say: {
		does: "comment\\w*|repl(?:y|ies|ied|ying)|respon\\w*|answer\\w*|say|tell|post\\w*|ask\\w*|thank\\w*|(?:un)?resolv\\w*|react\\w*|writ(?:e|es|ing)|address\\w*|annotat\\w*|mention\\w*|nudg\\w*|ping\\w*|send\\w*",
		of: "threads?|remarks?",
	},
};

/**
 * The acts a line that only names the change does not ask for: each
 * takes a word of its own.
 */
const TAKES_ITS_WORD: ReadonlySet<Act> = new Set(["merge", "close", "say"]);

/** A whole word of `words`, in any case. */
const whole = (words: string) => `(?<![\\w-])(?:${words})(?![\\w-])`;

/** Whether a line's words say each act. */
const SAYS = Object.fromEntries(
	Object.entries(WORDS).map(([act, { does, of }]) => [
		act,
		new RegExp(whole(of === undefined ? does : `${does}|${of}`), "i"),
	]),
) as Record<Act, RegExp>;

/** The words between a no and what it turns down: a few, and only words. */
const BETWEEN = "(?:[\\w'\u2019-]+\\s+)";

/**
 * Whether a line's words say not to do each act: a word that says no,
 * then the act's word with at most four words between, as posting.ts
 * hears "don't post them yet"; "stop", "cancel" or "hold off", then
 * the act's word with at most two between; or "don't" that ends what
 * it says. Not where the no is of something that speeds the act along
 * ("don't forget to merge it") or asks why not.
 */
const SAYS_NOT = Object.fromEntries(
	Object.entries(WORDS).map(([act, { does }]) => [
		act,
		new RegExp(
			`(?<!\\bwhy\\s+)\\b${NO}(?!\\s+(?:forget|hesitate|wait|delay|worry|mind|care|bother|be)\\b)\\s+${BETWEEN}{0,4}?(?:${does})(?![\\w-])` +
				`|\\b(?:stop|cancel|hold\\s+off)\\s+${BETWEEN}{0,2}?(?:${does})(?![\\w-])` +
				`|\\b(?:don${APOSTROPHE}?t|do\\s+not)\\s*(?:[.!,;]|$)`,
			"i",
		),
	]),
) as Record<Act, RegExp>;

/** A change as a line is held to it: its label, and its page where it has one. */
interface Change {
	label: string;
	url?: string;
}

/** What one thing the person typed says of `act` on `change`. */
function heard(
	typed: string,
	act: Act,
	change: Change,
): "asks" | "not" | undefined {
	let asks = false;
	for (const line of typed.split("\n")) {
		if (line.trim().startsWith(">")) continue;
		const { named, said } = namedOn(line);
		const here = named.some((one) => isNamed(one, change));
		// A line that names other changes alone speaks of those.
		if (named.length > 0 && !here) continue;
		// The marks of emphasis round its words left out.
		const words = said.replace(/[*_]/g, "");
		if (SAYS_NOT[act].test(words)) return "not";
		if (SAYS[act].test(words) || (here && !TAKES_ITS_WORD.has(act))) {
			asks = true;
		}
	}
	return asks ? "asks" : undefined;
}

/**
 * The line that asks for `act` on `change`, among what the person
 * typed, oldest first: the newest that speaks of it, where that one
 * asks. Where the newest says not to, that line as `not`. Nothing
 * where none speaks of it.
 */
export function actAskedFor(
	typed: readonly string[],
	act: Act,
	change: Change,
): { line: string } | { not: string } | undefined {
	for (const one of [...typed].reverse()) {
		const says = heard(one, act, change);
		if (says === "asks") return { line: one.trim() };
		if (says === "not") return { not: one.trim() };
	}
	return undefined;
}
