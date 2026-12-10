/**
 * Whether anything may be posted in the person's name on a change.
 *
 * Every session posts under the person's own account, so whatever it
 * says on a colleague's change is read as the person's word. On 6
 * December a session approved a colleague's change overnight in Joel's
 * name, on a rule nobody had given it: "that could have been something
 * that I really wouldn't want to land". And of a plain comment: "it can
 * give them hope that i support the work in some way". So on a change
 * the person did not write nothing is posted at all, no verdict,
 * finding, reply or reaction, unless its author is on a list the person
 * keeps (`review.posting.authors`), within what the entry is scoped to:
 * a repository, and paths every file the change touches must lie under.
 * With no list kept, that is every change but their own.
 *
 * Reading such a change, and drafting a review of it for the person
 * alone, are untouched: the rule is about what reaches the host. It is
 * asked where a read or a draft begins, so that no review is written
 * toward a publish that will be refused, and again by each tool that
 * would post (extensions/review-integration/posting.ts).
 *
 * Acting on such a change beyond its conversation, as `review_offer`
 * does, is refused for every author but the person, whatever the list
 * says: {@link actingOn}. Unless a line they typed asks for the act
 * (asked-acts.ts), which is their word for it as their ask for a
 * review is.
 *
 * And a change one of the accounts the person calls their own wrote
 * (`review.posting.own`: an agent's service account, a bot of theirs)
 * is their own, for a post and for an act alike.
 *
 * One more thing opens a post: the person's own typed word. Joel, the
 * same day, asked a session for "a quality review on each" of two
 * changes by a colleague he would not list, and the rule refused them.
 * {@link asksToPost} says whether what a person typed says to post;
 * what that reaches, and whose typing counts, is the caller's
 * (extensions/review-integration/typed.ts).
 *
 * And before any of that, the person's own ask: the rule came of
 * sessions posting unasked, so where they asked for a review of a
 * change themselves, that ask is the word. {@link reviewsAskedFor}
 * says which changes a line asks a review of, {@link reviewsTakenBack}
 * which it says not to review, {@link takesEveryReviewBack} whether it
 * says so of all of them, {@link isNamed} whether a change is one
 * of them and {@link changeKey} which change it is however spelled;
 * whose line counts, and what the ask is held to, is the caller's
 * (extensions/review-integration/asked.ts).
 */

/**
 * A review as the thing a verb before it takes: "a new review",
 * "your feedback". Only words that say which review may stand
 * between, three at the most, so the verb's own object is the
 * review: "it once the review" and "this and review" are not.
 */
const THE_REVIEW =
	"(?:(?:a|an|the|your|my|our|this|that|new|another|fresh|full|whole|second|final|updated|code)\\s+){0,3}(?:reviews?|feedback)";

/**
 * A review said to be landed, which posts it: "land a new review".
 * The word alone says nothing to post, since a change is landed too,
 * and so is one landed after, before or pending a review.
 */
const LANDS_A_REVIEW = `land(?:s|ing)?\\s+${THE_REVIEW}`;

/** A word that says to post, as a person says it to another. */
const SAYS_TO_POST = new RegExp(
	`\\b(?:post|send|publish|submit|ship)\\b|\\bgo\\s+ahead\\b|\\b${LANDS_A_REVIEW}\\b`,
	"i",
);

/** An apostrophe as it is typed, well or badly. */
export const APOSTROPHE = "['\u2019\u2018`;]";

/** A word that says no: "don't", "do not", "not", "never", "shouldn't", "can't" and their like. */
/** A word that says no, as it stands before what it turns down. */
export const NO = `(?:don${APOSTROPHE}?t|(?:does|did|should|would|could|ca|wo|must|is|are|was|have|has)n${APOSTROPHE}t|do\\s+not|cannot|not|never)`;

/**
 * Words that say not to post. A word that says no, then a word that
 * says to post, with at most four words between and nothing but words,
 * so "don't post them yet", "I don't want you to post them" and "let's
 * not send it" are heard. Not where the no is of something else that
 * speeds a post along ("don't forget to post them", "don't wait, post
 * them", "never mind, go ahead") or asks why not ("why don't you just
 * post it"). And "don't" or "do not" that ends what it says, as
 * "post them. Actually don't." does.
 */
const SAYS_NOT_TO_POST = new RegExp(
	`(?<!\\bwhy\\s+)\\b${NO}(?!\\s+(?:forget|hesitate|wait|delay|worry|mind|care|bother|ask|be)\\b)\\s+(?:[\\w'\u2019-]+\\s+){0,4}?(?:\\w+-)?(?:post|send|publish|submit|ship|go\\s+ahead|${LANDS_A_REVIEW})\\b` +
		`|\\b(?:don${APOSTROPHE}?t|do\\s+not)\\s*(?:[.!,;]|$)`,
	"i",
);

/** Whether `line` says not to post, the marks of emphasis round its words left out. */
function saysNotToPost(line: string): boolean {
	return SAYS_NOT_TO_POST.test(line.replace(/[*_]/g, ""));
}

/**
 * Whether what the person typed says to post: "post them", "yes post
 * it", "send those", "go ahead". The word alone is heard, as a whole
 * word and outside a quoted line, so that a line typed about something
 * else opens nothing; and nothing is heard where any line says not to
 * ("don't post them yet"), whatever else is said beside it, since a
 * post made against his word can't be taken back and a post not made
 * costs him one more line. Whether a line that holds a word to post is
 * a question is for whoever reads it to tell, as a person would.
 */
export function asksToPost(typed: string): boolean {
	const lines = typed
		.split("\n")
		.filter((line) => !line.trim().startsWith(">"));
	return (
		lines.some((line) => SAYS_TO_POST.test(line)) && !lines.some(saysNotToPost)
	);
}

/**
 * Whether what the person typed says to post a review: one line of
 * it, outside a quote, says a review is to be posted ("land a new
 * review", "write up your feedback and send it"), and no line says
 * not to post. A line that asks about a review, or thanks for one,
 * says to post none. This is the word for a review not yet written,
 * so it is read by the one line: "review the second. go ahead" over
 * two lines says to post nothing written since.
 */
export function asksToPostAReview(typed: string): boolean {
	if (!asksToPost(typed)) return false;
	return typed
		.split("\n")
		.some((line) => !line.trim().startsWith(">") && postsAReview(line));
}

/** A verb that posts, as it stands before what it posts. */
const POSTS = "(?:post|send|publish|submit|ship)";

/**
 * A review said to be posted: the verb takes the review ("post a
 * review of it", "land your feedback"), or a review is asked and
 * then posted ("review it and post it", "write up your feedback,
 * then send it"), with nothing that ends a sentence between and at
 * most eighty letters. Not where it is sent to the person ("send me
 * your feedback", "and send it to me"), which posts nothing. A word
 * to post and a word for a review that merely share a line say
 * nothing of posting one: "go ahead and review it".
 */
const POSTS_A_REVIEW = new RegExp(
	`\\b(?:${POSTS}|land(?:s|ing)?)\\s+${THE_REVIEW}\\b(?!\\s+(?:over\\s+)?to\\s+(?:me|us)\\b)` +
		`|\\b(?:reviews?|feedback)\\b[^.;:!?]{0,80}?\\b(?:and|then)\\s+(?:then\\s+)?${POSTS}\\s+(?:it|them|that|those)\\b(?!\\s+(?:over\\s+)?to\\s+(?:me|us)\\b)`,
	"i",
);

/**
 * The person saying they post it themselves: "I'll post the review
 * myself", "let me send it", "should I post it?".
 */
const POSTS_IT_THEMSELVES = new RegExp(
	`\\b(?:i|we)(?:${APOSTROPHE}(?:ll|d)|\\s+(?:will|shall|can|could|would|should|might|may))?\\s+(?:(?:then|just|also)\\s+)?(?:${POSTS}|land)\\b` +
		`|\\blet\\s+(?:me|us)\\s+(?:${POSTS}|land)\\b`,
	"i",
);

/**
 * A post said to wait on the person: "once I've read it", "when I
 * say", "show me the draft before".
 */
const WAITS_ON_THEM =
	/\b(?:once|after|when|if|unless|until|before|pending)\s+(?:i|we|my|our)\b|\b(?:show|let|ask|tell)\s+(?:me|us)\b/i;

/**
 * Whether one line says to post a review now: it says a review is
 * posted ({@link POSTS_A_REVIEW}), asks for one, and neither has the
 * person post it nor has the post wait on them.
 */
function postsAReview(line: string): boolean {
	const plain = line.replace(/[*_]/g, "");
	return (
		POSTS_A_REVIEW.test(plain) &&
		asksOne(line) &&
		!POSTS_IT_THEMSELVES.test(plain) &&
		!WAITS_ON_THEM.test(plain)
	);
}

/**
 * A word that asks for a review, as a person says it to another. Not
 * "reviewed": a review said to be done asks for none. "Look" too, as
 * in "take a look at": on 8 December Joel pointed a session at a
 * change that way, and its review then waited on a second line from
 * him. Not "looks" or "looked", which say how a thing is or was.
 */
const ASKS_A_REVIEW = /\breview(?:s|ing)?\b|\bfeedback\b|\blook\b/i;

/** A link to anything, wherever it leads. */
const A_LINK = /https?:\/\/\S+/gi;

/** A word that may stand before "review" where one is turned down. */
const THE = "(?:(?:a|an|the|that|this|your|any)\\s+)?";

/** What is turned down: a review or feedback, with whatever ends the word. */
const A_REVIEW = "(?:review\\w*|feedback)";

/**
 * Words that say not to review: "don't", "do not" or "no need to",
 * then "review" or a verb that makes one ("post", "send", "leave",
 * "give", "write") and "review"; or "stop", "cancel", "never mind",
 * "no need for" or "hold off on", then "review"; "feedback" in place
 * of "review" too. So "don't review", "stop the review" and "do not
 * post a review" are heard, and "don't forget to review it" and
 * "review it, and don't be lazy" are not.
 */
const SAYS_NOT_TO_REVIEW = new RegExp(
	`\\b(?:don['\u2019]?t|do\\s+not|no\\s+need\\s+to)\\s+(?:(?:post|publish|send|submit|leave|give|do|write|start|continue)\\s+)?${THE}${A_REVIEW}` +
		`|\\b(?:stop|cancel|never\\s?mind|no\\s+need\\s+for|hold\\s+off\\s+on)\\s+${THE}${A_REVIEW}`,
	"i",
);

/** What stands for a change's name, or a link, where a line is read for {@link SAYS_NOT_TO_LOOK} and {@link POINTS_ALONE}. */
const A_NAME = "\u0000";

/** A word of courtesy that may stand beside a pointer. */
const KINDLY = "(?:please|pls|thanks|thank you)";

/**
 * A line that does nothing but point at what it names, its spaces
 * each one and none at its ends: "see", "check" or "check out", with
 * "this" at most, then a change's name or a link, or several, with at
 * most a word of courtesy, a colon and a full stop beside them. On
 * 8 December the person typed "see" and a link to a message asking
 * his review, and the review written was held four and a half
 * minutes for his yes. Among other words ("fix it, see" a link "for
 * context", "see how" it "did it", "see also") the verb names a
 * reference, and a review posted on that would be in his name
 * unasked, so such a line stays something to read.
 */
const POINTS_ALONE = new RegExp(
	`^(?:${KINDLY},? )?(?:see(?: this)?|check(?: this)?(?: out)?|check out this) ?:? ?${A_NAME}(?:(?: ?, ?| and | )${A_NAME})*(?: ?,? ?${KINDLY})? ?[.!]?$`,
	"i",
);

/** A line as {@link POINTS_ALONE} and {@link SAYS_NOT_TO_LOOK} read it: each name and link blanked. */
function marked(line: string): string {
	return line
		.replace(CHANGE_LINK, A_NAME)
		.replace(CHANGE_LABEL, A_NAME)
		.replace(A_LINK, A_NAME);
}

/**
 * Whether a person's typed words do nothing but point at changes or
 * links: every line of them that isn't empty is a pointer
 * ({@link POINTS_ALONE}), and there is one. The whole of what was
 * typed, since a pointer beside any other line is a reference to what
 * that line says: "fix the build as this one did" and, on the next
 * line, "see" and a link. A quoted line is another line. No question
 * is a pointer, though a link takes the mark as its own letters; nor
 * is a line that holds the letter a name is blanked to.
 */
export function pointsAlone(typed: string): boolean {
	const lines = typed.split("\n").filter((line) => line.trim() !== "");
	return (
		lines.length > 0 &&
		lines.every(
			(line) =>
				!line.includes(A_NAME) &&
				!/\?\s*$/.test(line) &&
				POINTS_ALONE.test(marked(line).replace(/\s+/g, " ").trim()),
		)
	);
}

/** A verb that points, where a line says not to: "check", "checking out", "see". */
const POINTING = "(?:check(?:ing)?(?:\\s+out)?|see(?:ing)?)";

/**
 * Words that say not to look at a change: "don't", "do not", "no need
 * to", "stop" or "hold off on", then "look" or "take a look", then
 * the change itself: its name, a link, "it", "this", "them", or
 * nothing more. So "don't look at" a link "yet" and "stop looking at
 * it" are heard, and "don't look at the generated files" and "don't
 * just look at the tests" are not: those say how to look, and a line
 * read as turning a review down costs the person one more. A verb
 * that points ("don't check", "no need to see") is heard only right
 * before a change's name or a link: "check" is said of far more than
 * changes, and "don't check it yet" may be of anything.
 */
const SAYS_NOT_TO_LOOK = new RegExp(
	`\\b(?:don${APOSTROPHE}?t|do\\s+not|no\\s+need\\s+to|stop|hold\\s+off\\s+on)\\s+(?:(?:take|taking|have|having)\\s+(?:a|another)\\s+)?look(?:ing)?\\b(?:\\s+(?:at|into|over))?\\s*(?:${A_NAME}|(?:it|that|this|them|those|these|yet|now)\\b|[.,;:!?]|$)` +
		`|\\b(?:don${APOSTROPHE}?t|do\\s+not|no\\s+need\\s+to|stop|hold\\s+off\\s+on)\\s+${POINTING}\\s*${A_NAME}`,
	"i",
);

/** A change's page on a host: the host, the repository and the number. */
const CHANGE_LINK =
	/https?:\/\/([^\s/]+)\/([^\s?#]+?)\/(?:-\/)?(?:pull|pulls|merge_requests|pull-requests)\/(\d+)[^\s]*/gi;

/** A change as its host labels it: `owner/name#12`. */
const CHANGE_LABEL = /(?<![\w./-])([\w.-]+\/[\w.-]+)#(\d+)\b/g;

/** A change's name as a line holds it, by either: the source of a pattern. */
export const CHANGE_NAME = `(?:${CHANGE_LINK.source}|${CHANGE_LABEL.source})`;

/** A change a person named, by its link or as its host labels it. */
export interface NamedChange {
	/** The host its link named, in small letters; none for a label. */
	host?: string;
	/** Its repository as the host names it, in small letters. */
	repo: string;
	number: string;
}

/** The changes `text` links to, and `text` with each link blanked. */
function linked(text: string): { named: NamedChange[]; rest: string } {
	const named: NamedChange[] = [];
	const rest = text.replace(
		CHANGE_LINK,
		(_link, host: string, repo: string, number: string) => {
			named.push({
				host: host.toLowerCase(),
				repo: repo.toLowerCase(),
				number,
			});
			return " ";
		},
	);
	return { named, rest };
}

/**
 * The changes one typed line names, by a link or as `owner/name#12`,
 * and the line with each name blanked, since a name's own letters say
 * nothing.
 */
export function namedOn(line: string): { named: NamedChange[]; said: string } {
	const links = linked(line);
	const labelled: NamedChange[] = [];
	const said = links.rest.replace(
		CHANGE_LABEL,
		(_label, repo: string, number: string) => {
			labelled.push({ repo: repo.toLowerCase(), number });
			return " ";
		},
	);
	return { named: [...links.named, ...labelled], said };
}

/** One line a person typed, outside any quote, as far as a review goes. */
interface TypedLine {
	/** Each change it names, by its link or as `owner/name#12`. */
	named: NamedChange[];
	/** Whether it asks for a review, and turns none down. */
	asks: boolean;
	/** Whether it holds a link that is no change's. */
	links: boolean;
	/** Whether it says not to review or not to post, of what it names or of every change. */
	turnsDown: boolean;
}

/**
 * What a person's typed words name and say, line by line, outside any
 * quoted line. Each name is blanked before the words are read, since
 * a name's own letters say nothing, and so is any other link before
 * the word that asks is looked for. Words that do nothing but point
 * ask too, and are read whole, not here ({@link pointsAlone}). A line that says not to review,
 * or not to post, turns down what it names whatever else stands on it
 * ("don't review it yet, I want feedback from Sam first", "review it,
 * but don't post it yet"): his ask is what posts a review with no
 * showing, a review posted against his word can't be taken back, and
 * an ask lost costs him one more line. So does one that says not to
 * look at a change, since "look" asks as "review" does. No shape of such a line is kept
 * as an ask, since the words that mean the change itself ("the diff",
 * "the changes", "it") can't be listed.
 */
function read(typed: string): TypedLine[] {
	const lines: TypedLine[] = [];
	for (const line of typed.split("\n")) {
		if (line.trim().startsWith(">")) continue;
		const { named, said } = namedOn(line);
		const turnsDown =
			SAYS_NOT_TO_REVIEW.test(said) ||
			saysNotToPost(said) ||
			SAYS_NOT_TO_LOOK.test(marked(line));
		const words = said.replace(A_LINK, " ");
		lines.push({
			named,
			asks: !turnsDown && ASKS_A_REVIEW.test(words),
			links: words !== said,
			turnsDown,
		});
	}
	return lines;
}

/** A named change by its repository and number alone, whichever host a link gave. */
function numbered(one: NamedChange): string {
	return `${one.repo}#${one.number}`;
}

/** Each change `lines` name, once. */
function namedIn(lines: readonly TypedLine[]): NamedChange[] {
	const named = new Map<string, NamedChange>();
	for (const one of lines.flatMap((line) => line.named)) {
		named.set(`${one.host ?? ""} ${numbered(one)}`, one);
	}
	return [...named.values()];
}

/** Whether some line of `lines` turns a review down and names no change. */
function turnsEveryDown(lines: readonly TypedLine[]): boolean {
	return lines.some((line) => line.turnsDown && line.named.length === 0);
}

/**
 * The changes a person's typed words ask a review of: each change the
 * words name, by its link or as `owner/name#12`, where they also hold
 * a word that asks for a review ("review", "feedback", "look") outside
 * a quoted line, or do nothing but point at what they name
 * ({@link pointsAlone}). None where they
 * name no change, or ask for no review: a link alone is something to
 * read, and a review of nothing named reaches nothing. And none that any line of them turns down: the
 * changes such a line names ({@link reviewsTakenBack}), wherever else
 * they are asked for, or every change where it names none
 * ({@link takesEveryReviewBack}).
 */
export function reviewsAskedFor(typed: string): NamedChange[] {
	const lines = read(typed);
	if (turnsEveryDown(lines)) return [];
	if (!lines.some((line) => line.asks) && !pointsAlone(typed)) return [];
	const back = new Set(
		namedIn(lines.filter((line) => line.turnsDown)).map(numbered),
	);
	return namedIn(lines).filter((one) => !back.has(numbered(one)));
}

/**
 * Whether a person's typed words ask for a review of what a link
 * leads to, naming no change themselves: they hold a word that asks
 * for a review, or do nothing but point at their links
 * ({@link pointsAlone}), and a link that is no change's, as a link to
 * a message that asks them to review one, all outside a quoted line. Not where
 * they name a change, which is asked for by its name
 * ({@link reviewsAskedFor}), and not where any line of them says not
 * to review or not to post.
 */
export function asksOfALink(typed: string): boolean {
	const lines = read(typed);
	if (lines.some((line) => line.turnsDown)) return false;
	if (lines.some((line) => line.named.length > 0)) return false;
	if (!lines.some((line) => line.links)) return false;
	return lines.some((line) => line.asks) || pointsAlone(typed);
}

/**
 * A word that asks for a review and for nothing less, as "look" may.
 * Not "reviewed" or "reviewer", which say one is done or who does it.
 */
const SAYS_REVIEW = /\breview(?:s|ing)?\b|\bfeedback\b/i;

/** How a line opens that asks about a review, or thanks for one. */
const SPEAKS_OF_ONE =
	/^\s*(?:thanks?|thank\s+you|thx|what|how|why|when|where|who|which|did|does|do\s+(?:you|we|they)|is|are|was|were|has|have|had)\b/i;

/** How a line opens that asks for something as a question. */
const ASKS_KINDLY = /^\s*(?:(?:can|could|would|will)\s+(?:you|we)|please)\b/i;

/** Whether one line of a person's asks for a review, outside a quote. */
function asksOne(line: string): boolean {
	if (line.trim().startsWith(">")) return false;
	if (!SAYS_REVIEW.test(line) || SPEAKS_OF_ONE.test(line)) return false;
	return !/\?\s*$/.test(line) || ASKS_KINDLY.test(line);
}

/**
 * Whether a person's typed words ask for a review and say of nothing
 * which: a line of them says "review" or "feedback" as something to
 * do, none names a change or holds a link, and none says not to
 * review or not to post, all outside a quoted line. A line that
 * thanks for a review or asks about one ("what did the review find")
 * asks for none: this is read narrowly, since what it opens posts
 * unshown. Such words ask for a review of whatever the session they
 * are typed in is about ("make sure it is a strong review"), which
 * is for whoever hears them to say.
 */
export function asksAReviewOfNothing(typed: string): boolean {
	const lines = read(typed);
	if (lines.some((line) => line.turnsDown)) return false;
	if (lines.some((line) => line.named.length > 0 || line.links)) return false;
	return typed.split("\n").some(asksOne);
}

/**
 * The changes a person's typed words take a review back from: each
 * change named in a line that says not to review ("don't review",
 * "stop the review", "do not post a review") or not to post ("review
 * it, but don't post it yet"), outside a quoted line. Not to review is
 * read narrowly, by the turning-down word standing right before
 * "review", so that words on how to review turn nothing down; a line
 * that turns a review down some other way is for whoever reads it.
 */
export function reviewsTakenBack(typed: string): NamedChange[] {
	return namedIn(read(typed).filter((line) => line.turnsDown));
}

/**
 * Whether a person's typed words take back every review asked for: a
 * line says not to review or not to post and names no change, as
 * "stop the review", "don't review it after all" and "don't post them
 * yet" do.
 */
export function takesEveryReviewBack(typed: string): boolean {
	return turnsEveryDown(read(typed));
}

/**
 * Which change a label and a page are, however either is spelled: its
 * repository in small letters and its number, read as {@link isNamed}
 * reads them, or nothing where neither says. No host is in it, so two
 * hosts' changes of one name share a key: what is kept by it errs
 * toward one change, never toward two.
 */
export function changeKey(change: {
	label: string;
	url?: string;
}): string | undefined {
	const here = spelled(change);
	return here === undefined ? undefined : `${here.repo}#${here.number}`;
}

/** The change a label of the form `owner/name#12`, or else a page, names. */
function spelled(change: {
	label: string;
	url?: string;
}): NamedChange | undefined {
	const label = /^([^#\s]+)#(\d+)$/.exec(change.label.trim());
	if (label === null) return pageOf(change.url);
	return { repo: (label[1] ?? "").toLowerCase(), number: label[2] ?? "" };
}

/** The change a page's link names, where there is a page and it names one. */
function pageOf(url: string | undefined): NamedChange | undefined {
	return url === undefined ? undefined : linked(url).named[0];
}

/**
 * Whether `change`, by its label and its page, is the change `named`:
 * the same repository, in any case, and number, read from a label of
 * the form `owner/name#12` or else from its page, and the same host
 * where both a link and a page say one.
 */
export function isNamed(
	named: NamedChange,
	change: { label: string; url?: string },
): boolean {
	const page = pageOf(change.url);
	const here = spelled(change);
	if (here?.repo !== named.repo || here.number !== named.number) return false;
	return (
		named.host === undefined ||
		page?.host === undefined ||
		named.host === page.host
	);
}

/** An author whose changes the person lets his sessions post on. */
export interface ListedAuthor {
	/** As the host names them: a login, or an address. Any case. */
	author: string;
	/**
	 * Where the entry holds: each the whole of a repository's key
	 * (`github:owner/name`) or what follows its provider's prefix
	 * (`owner/name`), in any case, never a part of another's name.
	 * Anywhere when left out.
	 */
	repos?: string[];
	/**
	 * The folders a change must stay inside for the entry to hold: every
	 * path it touches, a moved file's old place too, lies in or under
	 * one of them. Any path when left out.
	 */
	paths?: string[];
}

/** What is known of a change, to judge posting on it. */
export interface PostingFacts {
	/** Who wrote it, as its host names them. */
	author: string;
	/** Who is signed in to its host, where the host says. */
	signedIn: string | undefined;
	/** Why the host didn't say who is signed in, where it gave a reason. */
	unsaid?: string;
	/**
	 * The accounts beyond the signed-in one that are the person's own,
	 * as the host names them, in any case (`review.posting.own`).
	 */
	own?: readonly string[];
	/** Its repository's key, such as `github:Shopify/world`. */
	repo: string;
	/**
	 * The paths it touches, both places of a file it moves, read only
	 * where an entry's scope asks.
	 */
	paths: () => Promise<readonly string[]>;
}

/** Whether a session may post on a change, and why not. */
export type Posting =
	| { readonly may: true }
	| { readonly may: false; readonly why: string };

/** What a session may still do on a change it may not post on. */
const FOR_THE_PERSON =
	"Read it, and write for the person alone: review_draft's render shows a draft as a document.";

/** Whether two names a host gave are one, as hosts read them in any case. */
function same(one: string, other: string): boolean {
	return one.trim().toLowerCase() === other.trim().toLowerCase();
}

/** Whether `path` is `folder` or lies under it. */
export function within(path: string, folder: string): boolean {
	const base = folder.replace(/\/+$/, "");
	return path === base || path.startsWith(`${base}/`);
}

/**
 * Whether an entry's `named` repository is the one `key` names: the
 * whole key, or what follows its provider's prefix.
 */
function isRepo(key: string, named: string): boolean {
	const whole = key.trim().toLowerCase();
	const one = named.trim().toLowerCase();
	return one === whole || one === whole.slice(whole.indexOf(":") + 1);
}

/** How a change falls short of an entry that names its author and repository. */
const SHORT = {
	strays: "which this one doesn't",
	unjudged: "and this one shows no paths to judge it by",
} as const;

/** What is known of whose change it is. */
type Whose = Pick<PostingFacts, "author" | "signedIn" | "unsaid" | "own">;

/**
 * Whether the change is the signed-in person's own, or why that can't
 * be told, said as far as "so it can't be told from the person's own".
 */
function whose(facts: Whose): "own" | "another's" | { untold: string } {
	// Asked first: an account the person calls their own wrote it
	// whoever is signed in, and whether or not the host said.
	const author = facts.author.trim();
	if (author !== "" && facts.own?.some((one) => same(one, author))) {
		return "own";
	}
	if (facts.signedIn === undefined) {
		return {
			untold: `This change's host didn't say who is signed in${facts.unsaid ? ` (${facts.unsaid})` : ""}, so it can't be told from the person's own`,
		};
	}
	if (facts.author.trim() === "") {
		return {
			untold:
				"This change's host didn't say who wrote it, so it can't be told from the person's own",
		};
	}
	return same(facts.author, facts.signedIn) ? "own" : "another's";
}

/** What an act lacks where no line of the person's asks for it. */
const UNASKED =
	"no line the person typed in this session's window asks for this of it";

/**
 * Where a session takes an act no line was found for. Never to the
 * person's hands: Joel, 7 December, of an edit he had typed for and
 * was told was his "to do by hand": "How is this helping me at all?"
 */
const ELSEWHERE =
	"Where they asked for it somewhere this session can't see, say so to them, or put it to their steward as a question (mesh_send to: person), naming the change and the act.";

/** The most of a line of the person's a refusal says back. */
const NOT_MOST = 200;

/**
 * Whether a session may act on a change in the person's name beyond
 * its conversation: edit it, move it between draft and ready, close or
 * reopen it, run its checks again, ask reviewers, merge it, or move it
 * in a stack. On the person's own change, whatever the list says: Joel
 * gave the list for reviewing ("surma or christian in regards to
 * aquifer should be reviewed automatically", 6 December), and a merge
 * or a close is a larger act than a review, so it is not read wider
 * than he said it. On any other, only where a line the person typed
 * asks for the act, which the caller tells (asked-acts.ts) and passes
 * here only where the newest such line says not to, or spoke of one
 * change and has gone on another, as `told`, so the refusal says
 * which line. A host that failed to say who is signed in
 * is asked again, since its next answer mends it. No refusal leaves
 * the act to the person's hands: each says no line of theirs was found
 * and where to take it.
 */
export function actingOn(
	facts: Whose,
	told?: { not: string } | { spent: string; on: string },
): Posting {
	const is = whose(facts);
	if (is === "own") return { may: true };
	if (told !== undefined && "spent" in told && is === "another's") {
		return {
			may: false,
			why: `${facts.author} wrote this change, and the line the person typed ("${told.spent.slice(0, NOT_MOST)}") spoke of one change and went on ${told.on}, so it isn't done to this one in their name. It goes once a line they type in this session's window names this change or speaks of several. ${ELSEWHERE}`,
		};
	}
	if (told !== undefined && "not" in told && is === "another's") {
		return {
			may: false,
			why: `${facts.author} wrote this change, and the person's newest line on this says not to ("${told.not.slice(0, NOT_MOST)}"), so it isn't done in their name. It goes once a line they type in this session's window says to.`,
		};
	}
	if (is === "another's") {
		return {
			may: false,
			why: `${facts.author} wrote this change, and ${UNASKED}, so it isn't done in their name. ${ELSEWHERE}`,
		};
	}
	return {
		may: false,
		why:
			facts.signedIn === undefined
				? `${is.untold}, and nothing is done to it here until it does, or a line the person types in this session's window asks for it.`
				: `${is.untold}, and ${UNASKED}, so nothing is done to it here. ${ELSEWHERE}`,
	};
}

/**
 * Whether a session may post in the person's name on the change these
 * facts are of, by the list the person keeps.
 */
export async function postingOn(
	facts: PostingFacts,
	listed: readonly ListedAuthor[],
): Promise<Posting> {
	const is = whose(facts);
	if (is === "own") return { may: true };
	if (is !== "another's") {
		return {
			may: false,
			why: `${is.untold}, and nothing is posted here. ${FOR_THE_PERSON}`,
		};
	}
	let short: keyof typeof SHORT | undefined;
	let touched: readonly string[] | undefined;
	for (const entry of listed) {
		if (!same(entry.author, facts.author)) continue;
		const here = entry.repos?.some((one) => isRepo(facts.repo, one));
		if (here === false) continue;
		const folders = entry.paths;
		if (folders === undefined) return { may: true };
		touched ??= await facts.paths();
		const inside = (path: string) =>
			folders.some((folder) => within(path, folder));
		// A change that shows no paths can't be judged to stay inside.
		if (touched.length === 0) {
			short ??= "unjudged";
		} else if (touched.every(inside)) {
			return { may: true };
		} else {
			short = "strays";
		}
	}
	if (short) {
		// Its author is listed here, so the list is not what to mend.
		return {
			may: false,
			why: `${facts.author} wrote this change, and their entry in the list of authors whose changes are posted on (review.posting.authors) holds only for changes that stay inside its paths, ${SHORT[short]}, so nothing is posted here: no verdict, finding, reply or reaction. ${FOR_THE_PERSON}`,
		};
	}
	return {
		may: false,
		why: `${facts.author} wrote this change, which the list of authors whose changes are posted on in the person's name (review.posting.authors) doesn't cover, so nothing is posted here: no verdict, finding, reply or reaction. ${FOR_THE_PERSON}`,
	};
}
