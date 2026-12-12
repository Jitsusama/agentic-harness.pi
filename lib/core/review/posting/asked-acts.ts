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
 *   and ready, reviewers, a rerun, a reopen, a move in a stack.
 * - A merge, a close and a comment each take their own word, and the
 *   word is said of a change ("merge it", "close that one", "reply to
 *   the thread"), to someone ("tell Robin"), or as the command a
 *   clause opens with ("ok, merge"). Said of something else ("close
 *   the file", "merged main into the branch") or of what is done ("it
 *   merged"), it asks nothing: our own council's read of 8 December
 *   found the word anywhere in a line heard as the ask, so that "tell
 *   me what you find" let comments go on any author's change.
 * - A line that says not to do the act is heard over every older line:
 *   an act done against his word can't always be taken back, and one
 *   not done costs him a line. One that asks nothing itself and opens
 *   "stop", "wait", "not yet" or "no" takes back what an older asked.
 * - What he did not say himself says nothing: a quoted line, a fenced
 *   block he pasted, and a question that asks nothing done ("did you
 *   merge it?", "should we merge it?"). And what he typed that names
 *   other changes alone speaks of those, every line of it.
 * - A line that says a merge, a close or a comment, names no change
 *   and speaks of one ("merge it", "reply to Sam") is the caller's to
 *   hold to the first change it goes on ({@link speaksOfOne}): typed
 *   of one change at ten, it lands no other at noon. One that speaks
 *   of several ("merge them", "land the stack", "reply on both PRs")
 *   is held to none.
 * - A merge or a close another does asks the session for nothing:
 *   "I will merge it myself", "let Sam close it", "ask me before you
 *   merge it".
 *
 * The words of an act that posts and lands nothing are listed wide,
 * since a word missing here refuses work he asked for. A merge, a
 * close and a comment are read narrow, since a word too many lands,
 * ends or speaks on a colleague's change, and a line of his not heard
 * costs him a second line. Whose line counts, how long, and what he
 * is told are the caller's (extensions/review-integration/typed.ts).
 */

import { CHANGE_NAME, isNamed, NO, namedOn } from "./posting.ts";
import { APOSTROPHE } from "./says-to-post-a-review.ts";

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
/**
 * Where a turn of phrase that is the ask ends: with its clause, or
 * before when ("get it in today"; not "I want it in draft").
 */
const ENDS =
	"(?=[\\s.!]*$|\\s*[.,;:!?)]|\\s+(?:now|please|pls|too|then|today|tonight|tomorrow|first|already|when|whenever|once|after|if|as|before|while|until|unless|and|but|so|asap|anyway|again|thanks)(?![\\w-]))";

/** A no before "want" and its like, which turns the phrase round: "I don't want it in". */
const NOT_WANTED = `(?<!(?:n${APOSTROPHE}?t|(?<![\\w-])not|(?<![\\w-])never)\\s+)`;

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
		of: `${NOT_WANTED}(?:get|want|need|like)\\s+(?:it|them|this|that|these|those)\\s+(?:closed|dropped|abandoned|withdrawn|gone)${ENDS}`,
	},
	reopen: { does: "re-?open\\w*|open\\w*|restor\\w*|reviv\\w*" },
	merge: {
		does: "merg\\w*|land\\w*|queu\\w*|ship\\w*|submit\\w*",
		of: `\\/merge(?=[\\s.!]*$|\\s*[.,;!?)]|\\s+(?:it|this|that|on|to|now|please|when|once|after|if|and|then)(?![\\w-]))|${NOT_WANTED}(?:get|want|need|like)\\s+(?:it|them|this|that|these|those)\\s+(?:(?:in|through)${ENDS}|(?:merged|landed|shipped|queued|submitted)(?![\\w-]))`,
	},
	retarget: {
		does: "retarget\\w*|restack\\w*|rebas\\w*|re-?point\\w*|mov(?:e|es|ed|ing)",
		of: "stacks?|base",
	},
	say: {
		does: "comment\\w*|repl(?:y|ies|ied|ying)|respon\\w*|answer\\w*|say|tell|post\\w*|ask\\w*|thank\\w*|(?:un)?resolv\\w*|react\\w*|writ(?:e|es|ing)|address\\w*|annotat\\w*|mention\\w*|nudg\\w*|ping\\w*|send\\w*",
	},
};

/** A whole word of `words`, in any case. */
const whole = (words: string) => `(?<![\\w-])(?:${words})(?![\\w-])`;

/** Whether a line's words say each act. */
const SAYS = Object.fromEntries(
	Object.entries(WORDS).map(([act, { does, of }]) => [
		act,
		new RegExp(whole(of === undefined ? does : `${does}|${of}`), "i"),
	]),
) as Record<Act, RegExp>;

/**
 * An act's word as it asks: whole, and not as a thing done ("merged",
 * "closed", "posted"), which tells of the act and asks for none.
 */
const asking = (does: string) => `(?<![\\w-])(?:${does})(?<!ed)(?![\\w-])`;

/** A change, or what stands on one, as an act is said of it. */
const THING =
	"prs?|mrs?|changes?|pull\\s+requests?|patch(?:es)?|fix(?:es)?|hotfix(?:es)?|follow-?ups?|reverts?|backports?|bumps?|branch(?:es)?|stacks?|ones?|drafts?";

/** What is said on a change, as a comment's word is said of it. */
const SAID =
	"comments?|threads?|remarks?|repl(?:y|ies)|reviews?|reactions?|conversations?|discussions?|thanks";

/** What follows "it" or "that" standing for a change, where a noun of its own would not. */
const THEN =
	"now|please|pls|too|then|once|when|whenever|after|before|if|unless|until|as|and|or|but|so|for|to|on|in|into|onto|of|with|up|out|off|back|through|first|today|tonight|tomorrow|already|yet|again|since|because|while|anyway|also|instead|straight|right|immediately|asap|thanks|myself|yourself|that|which|both|all";

/** Where a word standing for a change ends: with its clause, or before when and how. */
const STANDS = `(?=[\\s.!]*$|\\s*[.,;:!?)]|\\s+(?:${THEN})(?![\\w-]))`;

/** "It" and its like, standing for a change: not "that table". */
const IT = `(?:it|them|this|that|these|those|both|all|everything)${STANDS}`;

/** A count standing for changes: "the two", not "the two comments". */
const COUNT = `(?:two|three|four|five)${STANDS}`;

/** A word that stands before a thing: "the", "his", "Sam's". */
const WHOSE =
	"(?:the|this|that|these|those|his|her|their|my|our|your|a|an|each|every|all|both|[\\w.-]+['\u2019]s)";

/** A word between an act and what it is said of: "reply to", "comment on". */
const TO = "(?:(?:to|on|for|in|with|up|out|off|back|about|at)\\s+){0,2}";

/** An act said of "it", which fewer words may be than of a thing named. */
const OF_IT = `${TO}${IT}`;

/**
 * An act said of one of `things`, with at most two words to tell
 * which ("the posting guard change"), or of a count of them.
 */
const ofThing = (things: string) =>
	`${TO}(?:${WHOSE}\\s+)?(?:${COUNT}|(?:[\\w'\u2019-]+\\s+){0,2}?(?:${things})(?![\\w-]))`;

/** Words a command opens with, which ask as it does: "ok", "go ahead and", "you can". */
const OPENS =
	"yes|yep|yeah|ok|okay|sure|alright|right|now|please|pls|just|also|then|so|and|go\\s+ahead(?:\\s+and)?|you\\s+(?:can|may|should|could)|we\\s+(?:can|should|could)|can\\s+you|could\\s+you|would\\s+you|will\\s+you|(?:i\\s+)?(?:want|need)\\s+you\\s+to|i['\u2019]?d\\s+like\\s+you\\s+to|let['\u2019]?s|feel\\s+free\\s+to|i\\s+think|i\\s+guess|first|you\\s+(?:need|have|ought)\\s+to|(?:don['\u2019]?t|do\\s+not)\\s+forget\\s+to|remember\\s+to|make\\s+sure\\s+(?:to|you)|be\\s+sure\\s+to|do|go|to|lgtm|approved|great|good|perfect|cool|nice|fine";

/** Where a clause opens, past the words a command opens with. */
const OPENING = `(?:^\\s*|[.;!?,:]\\s*|(?<![\\w-])(?:and|then|but|or)\\s+)(?:(?:${OPENS})[,\\s]+)*`;

/** Words a command goes on with, which say when or how and name no other thing. */
const GOES_ON =
	"please|pls|now|then|too|already|away|ahead|when|whenever|once|after|if|as|tonight|today|tomorrow|first|anyway|again|and|but|so|before|while|until|unless|straight|right|immediately|asap|thanks|on\\s+green|at\\s+will";

/**
 * An act's word as the command itself: where a clause opens with it,
 * and it is said of nothing else ("merge", "ok, ship", "merge when CI
 * is green"; not "merge main into the branch").
 */
const command = (does: string) =>
	`${OPENING}(?:${does})(?<!ed)(?=[\\s.!]*$|\\s*[.;!?,:]|\\s+(?:${GOES_ON})(?![\\w-]))`;

/**
 * A word said straight to someone on a change: "tell him", "ask Sam".
 * "Thanks" is said to the session, so it is not one.
 */
const TELLS =
	"tell|ask(?:s|ing)?|thank(?:ing)?|ping(?:s|ing)?|nudg(?:e|es|ing)|mention(?:s|ing)?|cc";

/** A word said back to someone: "reply to the author", not "reply briefly". */
const ANSWERS = "answer(?:s|ing)?|repl(?:y|ies|ying)|respond(?:s|ing)?";

/** Who such a word is not said to on a change: the session, or no one. */
const NO_ONE =
	"me|us|myself|yourself|you|away|around|questions?|very|much|if|whether|what|why|how|when|where|about|for|the|a|an|this|that|these|those|my|our|your|some|any|it|to|and|or|again|first|before|after|once|then|now|please|back|nobody|nothing|none|no|not|everyone|anyone|someone|god|goodness|in|with|here|there|on|at|by|from|of|as|so|but|is|are";

/** Where a comment's word is said of the code and not of a change. */
const IN_CODE =
	"code|source|files?|readme|docs?|journal|plan|functions?|methods?|class(?:es)?|tests?|commits?|config|scripts?|modules?|lines?|logs?";

/** Someone on a change: its author, or whoever the line names. */
const SOMEONE = `(?:the\\s+(?:authors?|reviewers?|owners?|maintainers?|team)|(?!(?:${NO_ONE})(?![\\w-]))[\\w@][\\w'\u2019.-]*)`;

/**
 * The acts a line that only names the change does not ask for, each
 * taking a word of its own, and what that word is said with: `it`,
 * the words that may be said of "it" where not every word of the act
 * may ("drop it" and "write it up" speak of no change); `command`,
 * the words that are the command by themselves (a bare "say", "queue"
 * or "drop" commands nothing on a change); `opens`, the words said to
 * someone, heard where a clause opens with them ("ask Sam whether";
 * not "I'll tell Sam myself"); and `also`, a turn of phrase heard
 * anywhere.
 */
const ITS_WORD: Partial<
	Record<
		Act,
		{ of: string; it?: string; command: string; opens?: string; also?: string }
	>
> = {
	merge: { of: THING, command: "merg(?:e|es|ing)|land|ship" },
	close: {
		of: THING,
		it: "clos(?:e|es|ing)|abandon\\w*|withdr[ae]w\\w*",
		command: "clos(?:e|es|ing)|abandon|withdraw",
	},
	say: {
		of: SAID,
		it: "post\\w*|(?:un)?resolv\\w*|address\\w*|answer\\w*|repl(?:y|ies|ying)|respon\\w*|comment\\w*|react\\w*|thank\\w*|annotat\\w*|nudg\\w*|ping\\w*|send\\w*",
		command: "comment(?:s|ing)?|post(?:s|ing)?|react(?:s|ing)?",
		opens:
			`(?:${TELLS})\\s+${SOMEONE}` +
			`|(?:${ANSWERS})\\s+(?:back\\s+)?to\\s+${SOMEONE}` +
			"|answer(?:s|ing)?\\s+(?:him|her|them)(?![\\w-])",
		also:
			"writ(?:e|es|ing)\\s+back(?![\\w-])(?!\\s+to\\s+(?:disk|file|(?:the|a)\\s+(?:disk|file|repo|branch|journal|plan|log))(?![\\w-]))" +
			"|let\\s+(?!(?:me|us|it)\\s)[\\w'\u2019.-]+\\s+know(?![\\w-])" +
			"|react(?:s|ing)?\\s+with(?![\\w-])" +
			`|(?:leav(?:e|es|ing)|add(?:s|ing)?|drop(?:s|ping)?|put(?:s|ting)?)\\s+(?:(?:him|her|them)\\s+)?an?\\s+(?:[\\w-]+\\s+)?(?:comment|reply|remark|note|reaction|review)(?![\\w-])(?!\\s+(?:in|to|into|above|inside|at)\\s+(?:[\\w'\u2019-]+\\s+){0,2}?(?:${IN_CODE})(?![\\w-]))`,
	},
};

/**
 * Whether a line's words ask for each act that takes its own word:
 * the word said of a change ("merge it", "close that", "reply to
 * Sam's thread"), said to someone ("ask Sam whether"), as the command
 * ("ok, ship"), or in a turn of phrase that is the ask ("get it in").
 * Until 8 December the word anywhere in the line was the ask, and our
 * own council read "tell me what you find" as a go to comment on any
 * author's change for twelve hours. Our security desk then read
 * "reply briefly", "tell nobody" and "I'll tell Sam myself" as the
 * same go, so a word said to someone is heard where a clause opens
 * with it, and one said back needs its "to".
 */
const ASKS = Object.fromEntries(
	Object.entries(ITS_WORD).map(([act, its]) => {
		const { does, of } = WORDS[act as Act];
		return [
			act,
			new RegExp(
				[
					`${asking(its.it ?? does)}\\s+${OF_IT}`,
					`${asking(does)}\\s+${ofThing(its.of)}`,
					command(its.command),
					...(its.opens === undefined ? [] : [`${OPENING}(?:${its.opens})`]),
					...(its.also === undefined ? [] : [`(?<![\\w-])(?:${its.also})`]),
					...(of === undefined ? [] : [whole(of)]),
				].join("|"),
				"i",
			),
		];
	}),
) as Partial<Record<Act, RegExp>>;

/** The words between a no and what it turns down: a few, and only words. */
const BETWEEN = "(?:[\\w'\u2019-]+\\s+)";

/**
 * Whether a line's words say not to do each act: a word that says no,
 * then the act's word with at most four words between, as posting.ts
 * hears "don't post them yet", and as it is said of what is done
 * ("this must not be merged") or past a comma ("never, ever merge
 * it"); "stop", "cancel", "pause", "hold off" or "wait before", then
 * the act's word with at most two between; "no" and the act's word
 * with at most one between ("no merging until Sam approves"); or
 * "don't" that ends what it says. "Nobody" and "no one" say no where
 * the act's word is what nobody does ("nobody should merge it"; not
 * "no one objected so merge it"), "avoid" where it is what is avoided
 * ("avoid merging it"; not "to avoid merge conflicts"), and "refuse
 * to" and "too early to" as "stop" does. Not where the no is of
 * something that speeds the act along ("don't forget to merge it") or
 * asks why not.
 */
const SAYS_NOT = Object.fromEntries(
	Object.entries(WORDS).map(([act, { does }]) => [
		act,
		new RegExp(
			`(?<!\\bwhy\\s+)\\b${NO}(?!\\s+(?:forget|hesitate|wait|delay|worry|mind|care|bother|be\\s+(?:lazy|shy|afraid|scared|slow|timid))\\b)[\\s,]+${BETWEEN}{0,4}?(?:${does})(?![\\w-])` +
				`|\\b(?:stop|cancel|pause|hold\\s+off|refus(?:e|es|ing)\\s+to|too\\s+(?:early|soon)\\s+to|wait\\s+(?:before|on|with|to))\\s+${BETWEEN}{0,2}?(?:${does})(?![\\w-])` +
				`|\\b(?:nobody|no\\s+one)\\s+(?:(?:should|may|can|must|shall|will|is\\s+to|gets\\s+to|needs\\s+to|has\\s+to)\\s+)?(?:${does})(?<!ed)(?![\\w-])` +
				`|\\bavoid\\s+${BETWEEN}{0,2}?(?=[\\w-]+ing(?![\\w-]))(?:${does})(?![\\w-])` +
				`|\\bno\\s+${BETWEEN}{0,1}?(?:${does})(?![\\w-])` +
				`|\\b(?:don${APOSTROPHE}?t|do\\s+not)\\s*(?:[.!,;]|$)`,
			"i",
		),
	]),
) as Record<Act, RegExp>;

/**
 * How a line opens that takes back what was asked and says no act:
 * "stop", "wait for CI", "not yet", "never mind", "no". It is heard
 * where the line asks for nothing itself, so "wait, merge it now"
 * takes nothing back.
 */
const TAKES_BACK =
	/^(?:no+(?!\s+(?:problem|worries|rush|need|idea|doubt|wonder|pressure)\b)|nope|stop|wait|hold\s+(?:on|off|it|up)|not\s+(?:yet|now)|cancel|abort|never\s*mind|scratch\s+that|forget\s+(?:it|that)|leave\s+(?:it|that|this|them))(?![\w-])/i;

/**
 * A no that answers the line's own question: "merge it? no.", "merge
 * it? absolutely not". Not "can you merge it? no rush".
 */
const ANSWERED_NO = new RegExp(
	`\\?\\s+(?:no+(?!\\s+(?:problem|worries|rush|need|pressure|hurry|stress)(?![\\w-]))|nope|nah|never|(?:absolutely|definitely|certainly|probably|rather|better)\\s+not|i${APOSTROPHE}?d\\s+rather\\s+not|not\\s+(?:yet|now|today))(?![\\w-])`,
	"i",
);

/**
 * A merge, a close or a comment that another does, or that is spoken
 * of as when something else happens: "I will merge it myself", "I'm
 * going to merge it", "Sam is merging it", "let Sam close it", "ask
 * me before merging it", "ask Sam to close it", "I'll reply to it
 * myself". Such words ask the session for nothing, so they are left
 * out before the act's word is looked for; "you can merge it" and "we
 * should merge it" ask. A comment takes only the forms that name who
 * does it, since "ask Sam to reply" is itself a comment asked for.
 */
/** A word between who does a thing and the act's word: "I'll just merge it". */
const ADVERB =
	"(?:(?:just|then|probably|likely|also|still|now|simply|rather|soon|later|happily|gladly|only)\\s+){0,2}";

/** Someone other than the session: not "you" or "we", who ask. */
const ANOTHER = "(?<![\\w-])(?!(?:you|we)(?![\\w-]))[\\w.-]+";

const ANOTHER_DOES = Object.fromEntries(
	(["merge", "close", "say"] as const).map((act) => {
		const does = act === "say" ? `${WORDS.say.does}|let` : WORDS[act].does;
		const forms = [
			// "I will merge it", "I'll just merge it", "he'd merge it".
			`${ANOTHER}(?:\\s+(?:will|shall|may|can|should|must|might|would|could)|${APOSTROPHE}(?:ll|d))\\s+${ADVERB}(?:${does})(?![\\w-])`,
			// "I'm going to merge it", "Sam wants to close it".
			`${ANOTHER}(?:${APOSTROPHE}(?:m|re|s))?\\s+(?:(?:is|am|are)\\s+)?${ADVERB}(?:going\\s+to|gonna|wants?\\s+to|ha(?:s|ve)\\s+to|needs?\\s+to|plans?\\s+to|intends?\\s+to|gets?\\s+to|allowed\\s+to|about\\s+to)\\s+${ADVERB}(?:${does})(?![\\w-])`,
			// "Sam is merging it", "I'm closing it".
			`${ANOTHER}(?:${APOSTROPHE}(?:m|re|s)|\\s+(?:is|am|are))\\s+${ADVERB}(?=[\\w-]+ing(?![\\w-]))(?:${does})(?![\\w-])`,
			...(act === "say"
				? []
				: [
						`(?<![\\w-])let\\s+(?!us(?![\\w-]))(?:the\\s+)?[\\w.-]+\\s+(?:${does})(?![\\w-])`,
						`(?<![\\w-])(?:before|until|after|when|if|once)\\s+(?:you|i|we|they|he|she)\\s+(?:${does})(?![\\w-])`,
						// "ask me before merging it".
						`(?<![\\w-])(?:before|until|after|without)\\s+(?=[\\w-]+ing(?![\\w-]))(?:${does})(?![\\w-])`,
						`(?<![\\w-])for\\s+[\\w.-]+\\s+to\\s+(?:${does})(?![\\w-])`,
						// An order about a peer: "ask Sam to merge it".
						`(?<![\\w-])(?:ask|tell|ping|nudge|get|remind|expect|allow|wants?)\\s+(?!(?:you|us)(?![\\w-]))(?:the\\s+)?[\\w.-]+\\s+to\\s+(?:${does})(?![\\w-])`,
						// What is put up for review is not asked in.
						"(?<![\\w-])submit\\w*\\s+(?:[\\w'\u2019-]+\\s+){0,3}?for\\s+(?:a\\s+)?review(?![\\w-])",
					]),
		];
		return [act, new RegExp(forms.join("|"), "gi")];
	}),
) as Partial<Record<Act, RegExp>>;

/** Words that say to leave a change be, whatever the act. */
const LEAVES = new RegExp(
	`(?<![\\w-])leave\\b[^.;!?]*\\balone\\b|(?<![\\w-])hands\\s+off\\b|\\b${NO}\\s+touch\\b|(?<![\\w-])(?:stay|keep)\\s+(?:away|off|out)\\b`,
	"i",
);

/** A word that says no, anywhere in a line. */
const HOLDS_A_NO = new RegExp(`(?<![\\w-])${NO}(?![\\w-])`, "i");

/** A change as a line is held to it: its label, and its page where it has one. */
interface Change {
	label: string;
	url?: string;
}

/** Words that stand for more than one change. */
const MANY = "them|these|those|both|all|everything|each|every";

/** More than one change, or what holds several. */
const THINGS =
	"prs|mrs|changes|pull\\s+requests|patch(?:es)|fix(?:es)|stacks?|ones|drafts|two|three|four|five";

/**
 * Whether a line's words say each one-change act of several: by what
 * the act is said of ("merge them", "land the stack", "close Sam's
 * two"), never by a word elsewhere in the line ("merge it once all
 * the checks pass"). These are the acts a line that names no change
 * is held to one change for. A comment joined them on 8 December:
 * "reply to Sam", typed of one change, let a comment go on any
 * author's for twelve hours.
 */
const OF_SEVERAL: Partial<Record<Act, RegExp>> = {
	...Object.fromEntries(
		(["merge", "close"] as const).map((act) => [
			act,
			new RegExp(
				`${asking(WORDS[act].does)}\\s+${TO}(?:(?:${MANY})(?![\\w-])|(?:${WHOSE}\\s+)?(?:[\\w'\u2019-]+\\s+){0,2}?(?:${THINGS})(?![\\w-]))` +
					"|(?<![\\w-])(?:get|want|need|like)\\s+(?:them|these|those)(?![\\w-])",
				"i",
			),
		]),
	),
	// A comment's "them" is the people it is said to, so only changes
	// said as several make it several: "reply on both PRs". "The
	// changes" is an ordinary word, of what a change holds, and makes
	// it none.
	say: new RegExp(
		`(?<![\\w-])(?:(?:${MANY}|two|three|four|five)\\s+(?:[\\w'\u2019-]+\\s+){0,2}?(?:prs|mrs|changes|pull\\s+requests|stacks?)|(?:the|his|her|their|my|our)\\s+(?:[\\w'\u2019-]+\\s+){0,2}?(?:prs|mrs|pull\\s+requests|stacks?))(?![\\w-])` +
			"|(?<![\\w-])(?:each|every)\\s+(?:[\\w'\u2019-]+\\s+){0,2}?(?:pr|mr|change|pull\\s+request|one)(?![\\w-])",
		"i",
	),
};

/**
 * How a question that asks nothing done opens: one of whether it was
 * done or should be. "Can you", "could you" and "why don't you" ask
 * for it, as do "how about" and "what about".
 */
const ASKS_NOTHING = new RegExp(
	`^(?:(?:so|and|but|wait|ok|okay|hmm)[,\\s]+)*(?:did|have|has|had|is|are|was|were|should|shall|do|does|when|which|who|whether|how(?!\\s+about\\b)|what(?!\\s+about\\b)|why(?!\\s+(?:don${APOSTROPHE}?t|do\\s+not|not)\\b))\\b`,
	"i",
);

/** Words that ask for a thing done, in a question however it opens. */
const ASKS_ANYWAY = /\b(?:can|could|will|would)\s+you\b|\bplease\b/i;

/**
 * A word after which a change named is what the line waits on or
 * points to, not what it speaks of: "until", "superseded by".
 */
const POINTS_TO =
	"until|till|before|after|once|when|whenever|unless|while|if|since|because|superseded\\s+by|replaced\\s+by|in\\s+favou?r\\s+of|instead\\s+of|blocked\\s+(?:by|on)|depends?\\s+on|on\\s+top\\s+of|behind|like|as\\s+in|same\\s+as|duplicate\\s+of|dupe?\\s+of|covered\\s+by|fixed\\s+(?:by|in)|done\\s+in|part\\s+of|see|per|unlike|than|against|versus|vs";

/**
 * Each change a line names only to point to, with the words that
 * point: at most one word between ("once both quay/world#32").
 */
const POINTED_TO = new RegExp(
	`((?<![\\w-])(?:${POINTS_TO})\\s+(?:[\\w'\u2019-]+\\s+)?)${CHANGE_NAME}(?:\\s*(?:,|and|or|&|\\+)\\s*${CHANGE_NAME})*`,
	"gi",
);

/** A change's name, wherever it stands in a line. */
const NAMED = new RegExp(CHANGE_NAME, "gi");

/**
 * A change named by its number alone: "#32". Not where the number
 * counts something else: "my #1 priority" names none.
 */
const NUMBER =
	/(?<![\w/#-])#(\d+)\b(?!\s+(?:priority|reason|rule|goal|thing|concern|choice|pick|problem|cause|spot|place|item)\b)/g;

/**
 * A word and a number with no owner before them: "world#32". On
 * 11 December the person was handed a line to type that ended "and
 * merge World#2716337", and it asked for no merge: the name was read
 * as no name, so the word stood before nothing it could be said of.
 * It names a change only where the word is the repository of the
 * change asked of; "PR#32" says a change by its number; and any
 * other word is left as the words it is ("as issue#40 says"), since
 * read as another repository's change it took the line from this one.
 */
const BARE = /(?<![\w/#.-])([\w.-]+)#(\d+)\b/g;

/** A word before a number that says a change, and names no repository. */
const A_CHANGE = /^(?:prs?|pulls?|mrs?|cls?|changes?)$/;

/** A run of marks that opens or closes a fence. */
const FENCE = /`{3,}|~{3,}/g;

/** One line of the person's own, as far as an act is read from it. */
interface OwnLine {
	/** Each change it speaks of, by its link or as `owner/name#12`. */
	named: ReturnType<typeof namedOn>["named"];
	/** Each change it speaks of by its number alone. */
	numbers: string[];
	/** Each change of the asked repository it names with no owner, by number. */
	bare: string[];
	/** Its words, each name blanked. */
	said: string;
	/** Its words, each change it speaks of said as "it". */
	asIt: string;
}

/**
 * The lines of what the person typed that are theirs to read: none
 * quoted, and none inside a fence, which is how a thing pasted from
 * elsewhere is set off. A fence closes on a line that is a run of its
 * own mark at least as long, so one pasted inside a longer one closes
 * nothing.
 */
function ownLines(typed: string, repo?: string): OwnLine[] {
	const lines: OwnLine[] = [];
	let fence: string | undefined;
	for (const line of typed.split("\n")) {
		const text = line.trim();
		const runs = text.match(FENCE) ?? [];
		if (fence !== undefined) {
			const [run] = runs;
			if (
				run !== undefined &&
				run === text &&
				run[0] === fence[0] &&
				run.length >= fence.length
			) {
				fence = undefined;
			}
			continue;
		}
		if (runs.length > 0) {
			// One that opens and closes on its line leaves what follows alone.
			if (runs.length % 2 === 1) fence = runs.at(-1);
			continue;
		}
		if (text.startsWith(">")) continue;
		const spoken = line.replace(POINTED_TO, (_all, points: string) => points);
		const { named, said } = namedOn(spoken);
		const numbers = [...said.matchAll(NUMBER)].flatMap(([, number]) =>
			number === undefined ? [] : [number],
		);
		const bare: string[] = [];
		const less = said
			.replace(NUMBER, " ")
			.replace(BARE, (all: string, word: string, number: string) => {
				const kind = bareKind(word, repo);
				if (kind === "name") bare.push(number);
				if (kind === "number") numbers.push(number);
				return kind === undefined ? all : " ";
			});
		lines.push({
			named,
			numbers,
			bare,
			said: less,
			asIt: spoken
				.replace(NAMED, " it ")
				.replace(NUMBER, " it ")
				.replace(BARE, (all: string, word: string) =>
					bareKind(word, repo) === undefined ? all : " it ",
				),
		});
	}
	return lines;
}

/** What the word before a bare number is: `repo`'s name, a change's, or words. */
function bareKind(word: string, repo?: string): "name" | "number" | undefined {
	const said = word.toLowerCase();
	if (said === repo) return "name";
	return A_CHANGE.test(said) ? "number" : undefined;
}

/**
 * A line's words as they ask or turn down: the marks of emphasis
 * round them left out, and each sentence that is a question asking
 * nothing done.
 */
function told(said: string): string {
	return said
		.replace(/[*_]/g, "")
		.split(/(?<=[.!?])\s+/)
		.filter(
			(sentence) =>
				!(
					sentence.trimEnd().endsWith("?") &&
					ASKS_NOTHING.test(sentence.trim()) &&
					!ASKS_ANYWAY.test(sentence)
				),
		)
		.join(" ");
}

/** Whether a line names any change. */
const names = (line: OwnLine) =>
	line.named.length + line.numbers.length + line.bare.length > 0;

/**
 * Whether what the person typed, asking for `act`, speaks of one
 * change and names none: a merge or a close said of "it", a comment
 * said to someone. The caller holds such a line to the first change
 * it goes on.
 */
export function speaksOfOne(typed: string, act: Act): boolean {
	const several = OF_SEVERAL[act];
	if (several === undefined) return false;
	const lines = ownLines(typed);
	return (
		!lines.some(names) && !lines.some((line) => several.test(told(line.said)))
	);
}

/** What one thing the person typed says of `act` on `change`. */
function heard(
	typed: string,
	act: Act,
	change: Change,
): "asks" | "not" | undefined {
	const [, repo, number] = /([^/#]+)#(\d+)$/.exec(change.label) ?? [];
	const lines = ownLines(typed, repo?.toLowerCase());
	const about = (line: OwnLine) =>
		line.named.some((one) => isNamed(one, change)) ||
		(number !== undefined &&
			(line.numbers.includes(number) || line.bare.includes(number)));
	// What names other changes alone speaks of those, every line of it.
	if (lines.some(names) && !lines.some(about)) return undefined;
	const itsWord = ASKS[act];
	let asks = false;
	let back = false;
	for (const line of lines) {
		const here = about(line);
		// A line that names other changes alone speaks of those.
		if (names(line) && !here) continue;
		const words = told(line.said);
		if (
			SAYS_NOT[act].test(words) ||
			LEAVES.test(words) ||
			(ANSWERED_NO.test(words) && SAYS[act].test(words))
		) {
			return "not";
		}
		const another = ANOTHER_DOES[act];
		const its = told(line.asIt);
		if (
			itsWord === undefined
				? SAYS[act].test(words)
				: itsWord.test(another === undefined ? its : its.replace(another, " "))
		) {
			asks = true;
		} else if (TAKES_BACK.test(words.trim())) {
			// What a later line of the same words asks stands.
			back = true;
			asks = false;
		} else if (
			itsWord === undefined &&
			here &&
			words.trim() !== "" &&
			!HOLDS_A_NO.test(words)
		) {
			// It names the change, and the act posts and lands nothing.
			asks = true;
		}
	}
	if (asks) return "asks";
	return back ? "not" : undefined;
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
