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
 * does, is refused for every author but the person: {@link actingOn}.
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

/** A word that says to post, as a person says it to another. */
const SAYS_TO_POST = /\b(?:post|send|publish|submit|ship)\b|\bgo\s+ahead\b/i;

/** An apostrophe as it is typed, well or badly. */
const APOSTROPHE = "['\u2019\u2018`;]";

/** A word that says no: "don't", "do not", "not", "never", "shouldn't", "can't" and their like. */
const NO = `(?:don${APOSTROPHE}?t|(?:does|did|should|would|could|ca|wo|must|is|are|was|have|has)n${APOSTROPHE}t|do\\s+not|cannot|not|never)`;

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
	`(?<!\\bwhy\\s+)\\b${NO}(?!\\s+(?:forget|hesitate|wait|delay|worry|mind|care|bother|ask|be)\\b)\\s+(?:[\\w'\u2019-]+\\s+){0,4}?(?:\\w+-)?(?:post|send|publish|submit|ship|go\\s+ahead)\\b` +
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
 * A word that asks for a review, as a person says it to another. Not
 * "reviewed": a review said to be done asks for none.
 */
const ASKS_A_REVIEW = /\breview(?:s|ing)?\b|\bfeedback\b/i;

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
 * "review it, and don't be lazy" are not. Each place it is said is
 * found, so what a line says before and after it can be read.
 */
const SAYS_NOT_TO_REVIEW = new RegExp(
	`\\b(?:don['\u2019]?t|do\\s+not|no\\s+need\\s+to)\\s+(?:(?:post|publish|send|submit|leave|give|do|write|start|continue)\\s+)?${THE}${A_REVIEW}` +
		`|\\b(?:stop|cancel|never\\s?mind|no\\s+need\\s+for|hold\\s+off\\s+on)\\s+${THE}${A_REVIEW}`,
	"gi",
);

/** What stands where a line named a change, so what it says on either side of the name can be told. */
const NAMED = "\uFFFC";

/**
 * What a turning down leaves out of a review, said right after it:
 * "the generated files", "any vendored code". Never the change
 * itself, which is what a turning down is about.
 */
const LEAVES_OUT =
	/^\s+(?:(?:on|of|for|in)\s+)?(?:the|any|its|those|these)\s+(?!(?:change|pr|pull|whole|thing)\b)\w/i;

/** A change's page on a host: the host, the repository and the number. */
const CHANGE_LINK =
	/https?:\/\/([^\s/]+)\/([^\s?#]+?)\/(?:-\/)?(?:pull|pulls|merge_requests|pull-requests)\/(\d+)[^\s]*/gi;

/** A change as its host labels it: `owner/name#12`. */
const CHANGE_LABEL = /(?<![\w./-])([\w.-]+\/[\w.-]+)#(\d+)\b/g;

/** A change a person named, by its link or as its host labels it. */
export interface NamedChange {
	/** The host its link named, in small letters; none for a label. */
	host?: string;
	/** Its repository as the host names it, in small letters. */
	repo: string;
	number: string;
}

/** The changes `text` links to, and `text` with {@link NAMED} where each link stood. */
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
			return ` ${NAMED} `;
		},
	);
	return { named, rest };
}

/** One line a person typed, outside any quote, as far as a review goes. */
interface TypedLine {
	/** Each change it names, by its link or as `owner/name#12`. */
	named: NamedChange[];
	/** Whether it asks for a review of what it names. */
	asks: boolean;
	/** Whether it says not to review or not to post, of what it names or of every change. */
	turnsDown: boolean;
}

/**
 * What one line says of a review, each name in it already {@link NAMED}.
 *
 * A line that says not to post turns down what it names: his ask is
 * what posts a review with no showing, so "review it, but don't post
 * it yet" is no such ask. A line that says not to review does too,
 * whatever else stands on it, but where it only says what to leave
 * out: each turning down names no change after it and says what is
 * left out ("don't review the generated files"), and before it the
 * line names no change, or asks a review of the one it names ("review
 * it, but don't review the generated files"). Read this narrowly
 * because a review posted on a change his line said not to review
 * can't be taken back, and an ask lost costs him one more line.
 */
function saidOf(said: string): Pick<TypedLine, "asks" | "turnsDown"> {
	const downs = [...said.matchAll(SAYS_NOT_TO_REVIEW)];
	const first = downs[0]?.index ?? said.length;
	const before = said.slice(0, first);
	const leavesOut =
		before.split(NAMED).length <= 2 &&
		!said.slice(first).includes(NAMED) &&
		downs.every((down) =>
			LEAVES_OUT.test(said.slice((down.index ?? 0) + down[0].length)),
		);
	const kept =
		leavesOut && (ASKS_A_REVIEW.test(before) || !before.includes(NAMED));
	const turnsDown =
		saysNotToPost(leavesOut ? said.replace(SAYS_NOT_TO_REVIEW, " ") : said) ||
		(downs.length > 0 && !kept);
	return { asks: !turnsDown && ASKS_A_REVIEW.test(before), turnsDown };
}

/**
 * What a person's typed words name and say, line by line, outside any
 * quoted line. Each name is taken out before the words are read, since
 * a name's own letters say nothing. A line that says not to review
 * asks for nothing it names, whatever else stands on it ("don't review
 * it yet, I want feedback from Sam first"): the other change is said
 * on a line of its own ({@link saidOf}).
 */
function read(typed: string): TypedLine[] {
	const lines: TypedLine[] = [];
	for (const line of typed.split("\n")) {
		if (line.trim().startsWith(">")) continue;
		const links = linked(line.replaceAll(NAMED, " "));
		const labelled: NamedChange[] = [];
		const said = links.rest.replace(
			CHANGE_LABEL,
			(_label, repo: string, number: string) => {
				labelled.push({ repo: repo.toLowerCase(), number });
				return ` ${NAMED} `;
			},
		);
		lines.push({ named: [...links.named, ...labelled], ...saidOf(said) });
	}
	return lines;
}

/** Each change `lines` name, once. */
function namedIn(lines: readonly TypedLine[]): NamedChange[] {
	const named = new Map<string, NamedChange>();
	for (const one of lines.flatMap((line) => line.named)) {
		named.set(`${one.host ?? ""} ${one.repo}#${one.number}`, one);
	}
	return [...named.values()];
}

/**
 * The changes a person's typed words ask a review of: each change the
 * words name, by its link or as `owner/name#12`, where they also hold
 * a word that asks for a review ("review", "feedback"), all outside a
 * quoted line. None where they name no change, or ask for no review:
 * a link alone is something to read, and a review of nothing named
 * reaches nothing. A line that says not to review
 * ({@link reviewsTakenBack}) asks for none of what it names.
 */
export function reviewsAskedFor(typed: string): NamedChange[] {
	const lines = read(typed);
	if (!lines.some((line) => line.asks)) return [];
	return namedIn(lines.filter((line) => !line.turnsDown));
}

/**
 * The changes a person's typed words take a review back from: each
 * change named in a line that says not to review ("don't review",
 * "stop the review", "do not post a review") or not to post ("review
 * it, but don't post it yet"), whatever else it says
 * beside that, outside a quoted line. Read narrowly, by the turning-down word
 * standing right before "review", so that words on how to review turn
 * nothing down; a line that turns a review down some other way is for
 * whoever reads it.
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
	return read(typed).some((line) => line.turnsDown && line.named.length === 0);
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
type Whose = Pick<PostingFacts, "author" | "signedIn" | "unsaid">;

/**
 * Whether the change is the signed-in person's own, or why that can't
 * be told, said as far as "so it can't be told from the person's own".
 */
function whose(facts: Whose): "own" | "another's" | { untold: string } {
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

/** What is left where a change may not be acted on in the person's name. */
const BY_HAND =
	"Its title and body, its state, its reviewers, its checks and its merge are the person's to do by hand.";

/**
 * Whether a session may act on a change in the person's name beyond
 * its conversation: edit it, move it between draft and ready, close or
 * reopen it, run its checks again, ask reviewers, merge it, or move it
 * in a stack. Only on the person's own change, whatever the list says.
 * A host that failed to say who is signed in is asked again, not left
 * to the person's hands, since its next answer mends it. Joel gave the
 * list for
 * reviewing ("surma or christian in regards to aquifer should be
 * reviewed automatically", 6 December), and a merge or a close is a
 * larger act than a review, so it is not read wider than he said it.
 */
export function actingOn(facts: Whose): Posting {
	const is = whose(facts);
	if (is === "own") return { may: true };
	return {
		may: false,
		why:
			is === "another's"
				? `${facts.author} wrote this change, so nothing is done to it in the person's name, whatever the list of authors whose changes are posted on says. ${BY_HAND}`
				: `${is.untold}, and nothing is done to it here${facts.signedIn === undefined ? " until it does." : `. ${BY_HAND}`}`,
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
