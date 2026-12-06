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
 */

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
function within(path: string, folder: string): boolean {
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

/**
 * Whether a session may post in the person's name on the change these
 * facts are of, by the list the person keeps.
 */
export async function postingOn(
	facts: PostingFacts,
	listed: readonly ListedAuthor[],
): Promise<Posting> {
	if (facts.signedIn === undefined) {
		return {
			may: false,
			why: `This change's host didn't say who is signed in${facts.unsaid ? ` (${facts.unsaid})` : ""}, so it can't be told from the person's own, and nothing is posted here. ${FOR_THE_PERSON}`,
		};
	}
	if (facts.author.trim() === "") {
		return {
			may: false,
			why: `This change's host didn't say who wrote it, so it can't be told from the person's own, and nothing is posted here. ${FOR_THE_PERSON}`,
		};
	}
	if (same(facts.author, facts.signedIn)) return { may: true };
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
