/**
 * The provider contract: facets, not one interface.
 *
 * A monolithic interface would force every backend to
 * pretend. A bare git repo has stack topology and diffs and
 * no conversation anywhere; a forge has all of it. Rather
 * than have the repo throw from half its methods, a provider
 * implements the facets it has and consumers ask before they
 * reach.
 *
 * Claiming is separate from doing. Every registered provider
 * gets a look at a reference or a repo and says whether it
 * recognizes it, so adding a backend never means editing a
 * resolver.
 */

import type { Anchor } from "./anchor.ts";
import type { Capabilities } from "./capabilities.ts";
import type {
	Actor,
	Change,
	ChangeRef,
	ChangeState,
	RepoLocator,
} from "./change.ts";
import type { ChecksRollup, RerunOutcome } from "./checks.ts";
import type {
	Message,
	Posted,
	Reaction,
	Review,
	Thread,
	WireReview,
} from "./conversation.ts";
import type { Stack } from "./stack.ts";

/** What a provider is shown when asked to claim a repo. */
export interface RepoProbe {
	/**
	 * Absolute path to a local checkout, when there is one, or a bare
	 * repository's git dir, which has no work tree: git reads its refs and
	 * history there, but there are no files to read beside them.
	 */
	repoRoot?: string;
	/** Remote URLs configured in that checkout. */
	remoteUrls?: string[];
	/** The `origin` remote's URL among them, where changes go by convention. */
	origin?: string;
	/**
	 * Why git wouldn't run in the folder at all, as the guard on git run
	 * outside the fence said, when it refused: a checkout it won't read
	 * is no checkout to claim, and no pin can change that.
	 */
	refused?: string;
}

/** Which changes to list. */
export interface ChangeFilter {
	state?: ChangeState;
	/** Provider-scoped actor id. */
	author?: string;
	base?: string;
	head?: string;
	limit?: number;
}

/** Reading hosted changes. */
export interface ChangesFacet {
	fetch(ref: ChangeRef): Promise<Change>;
	/** Unified diff in git's dialect. */
	diff(ref: ChangeRef): Promise<string>;
	checks?(ref: ChangeRef): Promise<ChecksRollup>;
	list?(repo: RepoLocator, filter: ChangeFilter): Promise<Change[]>;
	/**
	 * Materialize the change's commits in a local repo and
	 * return the ref they landed on. This is what lets a
	 * consumer diff, blame or check out a change without
	 * knowing which backend hosts it.
	 */
	fetchAsRef?(ref: ChangeRef, repoRoot: string): Promise<string>;
	/**
	 * The change's own commits as its host lists them: those its head
	 * holds and its base doesn't, each by its full id, in any order.
	 *
	 * For asking about a change's commits where no checkout at hand
	 * holds them: a change proposed from another clone, or read in a
	 * folder that is some other repository. Nothing is written
	 * anywhere. A host may cut a long list short, so a commit missing
	 * from it proves nothing.
	 */
	commits?(ref: ChangeRef): Promise<string[]>;
	/**
	 * One file's contents at a commit.
	 *
	 * For showing a person a whole file when the diff only carries
	 * the lines that changed. It belongs to the provider because
	 * the answer has to come from the system hosting the change: a
	 * repository can be mirrored, and reading the mirror returns
	 * content that is plausible and stale.
	 *
	 * Absent where a provider has no way to serve a file it does
	 * not have locally.
	 */
	fileAt?(ref: ChangeRef, path: string, at: string): Promise<string>;
	/**
	 * How many lines the change touches, read apart from the change.
	 *
	 * For a backend whose change leaves its counts out: Delta sends
	 * none on a pull, though its files listing carries each file's.
	 * Asked only where a count is needed, as the PR format's depth
	 * needs one, since it can cost a read of every file. Absent where
	 * the change says its own size, or nothing can.
	 */
	size?(
		ref: ChangeRef,
	): Promise<Pick<Change, "additions" | "deletions" | "changedFiles">>;
	/**
	 * What a node's receptors name the change: `changes`, its host,
	 * then what the host knows it by, as `changes/github.com/OWNER/NAME/7`.
	 *
	 * For a watch that asks for word of the change rather than reading
	 * it again and again. It is the provider's to say because a
	 * reference's id is only its own to read. Absent, or nothing for a
	 * change, where no receptor reads this backend.
	 */
	unit?(ref: ChangeRef): string | undefined;
}

/** A local ref, for providers that read stacks off disk. */
export interface LocalBranch {
	repo: RepoLocator;
	ref: string;
}

/** Reading stack topology. */
export interface StackingFacet {
	/**
	 * The stack containing this ref or change, with its
	 * provenance marked. Partial answers are expected: a
	 * provider reports what it can see rather than failing.
	 */
	stack(subject: ChangeRef | LocalBranch): Promise<Stack>;
	/**
	 * Point every change in the stack back at what it now sits on.
	 *
	 * Optional, and its absence is not a gap. A backend with no notion
	 * of a stack has nothing to implement here, and the substrate moves
	 * each change in turn through {@link AuthoringFacet.edit} instead,
	 * which is the whole operation on such a backend rather than a
	 * degraded form of it.
	 *
	 * Implement it where the backend holds the stack itself, since
	 * moving one change without the others would leave the backend's
	 * own model inconsistent, and a walk that stops half way would
	 * leave it inconsistent and say it succeeded partly.
	 */
	restack?(subject: ChangeRef | LocalBranch): Promise<Stack>;
}

/** Reading and writing the conversation on a change. */
export interface ConversationFacet {
	reviews(ref: ChangeRef): Promise<Review[]>;
	threads(ref: ChangeRef): Promise<Thread[]>;
	messages(ref: ChangeRef): Promise<Message[]>;
	postReview(ref: ChangeRef, review: WireReview): Promise<Posted>;
	/**
	 * Reply into a thread. Takes the whole thread because the
	 * backends key a reply differently: one by the thread,
	 * one by the comment that started it.
	 */
	reply(ref: ChangeRef, thread: Thread, body: string): Promise<Posted>;
	resolve(ref: ChangeRef, thread: Thread): Promise<void>;
	unresolve?(ref: ChangeRef, thread: Thread): Promise<void>;
	/** A remark about the change as a whole. */
	comment(ref: ChangeRef, body: string): Promise<Posted>;
	/** A standalone anchored remark, outside any review. */
	commentOn?(ref: ChangeRef, anchor: Anchor, body: string): Promise<Posted>;
	react?(ref: ChangeRef, subject: Message, reaction: Reaction): Promise<void>;
	unreact?(ref: ChangeRef, subject: Message, reaction: Reaction): Promise<void>;
	/**
	 * Who the calling principal is, as this backend names them.
	 *
	 * Needed for any question about your own remarks: which threads are mine,
	 * whether my findings were answered, whether I have already reviewed this.
	 * Every one of those is unanswerable without it, and the tempting
	 * alternatives are worse than a refusal. Matching a display name matches
	 * the wrong person eventually; taking the most recent reviewer assumes the
	 * caller is whoever spoke last.
	 *
	 * Optional because a backend may genuinely not say. A caller that cannot
	 * learn who it is should refuse the question rather than answer it about
	 * somebody else.
	 */
	viewer?(repo: RepoLocator): Promise<Actor>;
}

/** A field being changed, where clearing differs from leaving. */
export type FieldEdit<T> = { action: "set"; value: T } | { action: "clear" };

/**
 * A set being changed, where adding differs from replacing.
 *
 * Labels and assignees need more than {@link FieldEdit} offers. Adding
 * one label through a wholesale `set` means reading the current list
 * first and writing it back, which loses whatever somebody else added in
 * between, and that race is precisely what a busy change is full of.
 *
 * The backends express these natively: `gh pr edit` takes `--add-label`
 * and `--remove-label` beside `--label`. A provider whose backend can
 * only replace implements `add` by reading first, which is its business
 * rather than the contract's.
 */
export type SetEdit<T> =
	| { action: "set"; value: T[] }
	| { action: "add"; value: T[] }
	| { action: "remove"; value: T[] }
	| { action: "clear" };

/** What to change about a proposal. */
export interface ChangeEdit {
	title?: FieldEdit<string>;
	body?: FieldEdit<string>;
	base?: FieldEdit<string>;
	/** Labels, named as the backend names them. */
	labels?: SetEdit<string>;
	/**
	 * Assignees, named as the backend names people. GitHub wants logins
	 * and Meteorite wants Shopify email addresses, which is why this is
	 * a string rather than an {@link Actor}: the caller is passing the
	 * backend's own identifier through, not a resolved person.
	 */
	assignees?: SetEdit<string>;
}

/** What to propose. */
export interface ChangeDraft {
	repo: RepoLocator;
	base: string;
	head: string;
	title: string;
	body: string;
	/**
	 * Whether it opens as a draft. Required, deliberately.
	 *
	 * The backends disagree about what silence means: one defaults a new
	 * change to ready and another defaults it to draft. An optional flag
	 * would make the same call produce a live change on one and an
	 * invisible one on the other, and the caller who gets it wrong finds
	 * out either from a surprised reviewer or from a change nobody ever
	 * looked at. Saying so every time costs a word.
	 */
	draft: boolean;
	/** Labels to open it with, where the backend has labels. */
	labels?: string[];
	/** Assignees to open it with, in the backend's own naming. */
	assignees?: string[];
	/**
	 * Reviewers to open it with, for a backend that takes them only then.
	 *
	 * Without this, `reviewersAt: "creation"` was a value nothing could
	 * honour. It says the backend takes reviewers as the change is made, and
	 * the only route the contract offered was `requestReviewers` afterwards,
	 * which is precisely what such a backend cannot do. So a caller naming
	 * reviewers on a creation-only provider had them silently dropped, or
	 * asked for them after the one moment they could be given.
	 *
	 * A provider declaring `"any-time"` may ignore this and be asked through
	 * `requestReviewers` instead. One declaring `"creation"` reads them here.
	 */
	reviewers?: string[];
}

/** How a change should be integrated. */
export interface MergeRequest {
	/**
	 * Strategy, in the provider's vocabulary. Omitted when
	 * the provider offers only one, which one of them does.
	 */
	method?: string;
	/**
	 * Refuse unless the head is still this commit. Every
	 * backend surveyed supports the guard and it is the only
	 * protection against merging work you have not seen.
	 */
	expectedHead?: string;
	/**
	 * A trailer the merge commit's message ends with, such as who wrote
	 * it, where the backend writes a merge commit of its own. A backend
	 * that lands the branch's own commits leaves it to them.
	 */
	trailer?: string;
}

/**
 * What a merge call actually did.
 *
 * Merging used to return nothing, so the only thing a caller could say was that it had
 * asked. On a backend that merges when asked, saying `merged` is true. On one fronted by
 * a queue it is a lie with consequences: the change has been accepted for a batch that
 * may still fail CI and never land, and a caller told `merged` goes on to prune the
 * branch and report the work done. The same call, the same success, two different facts.
 *
 * A refusal is not a case here. Refusing to merge is decided before the call, by the
 * objection path, so what reaches this point has been accepted and the only open question
 * is what acceptance meant.
 */
export type MergeOutcome =
	/** In the base branch now. The commit when the backend named one. */
	| { kind: "merged"; commit?: string }
	/** Accepted by a queue. It lands later, or it fails CI and does not. */
	| { kind: "enqueued"; detail?: string };

/**
 * Creating and changing proposals.
 *
 * Typed now, implemented later. The shapes are here so the
 * authoring flows have a home and nothing in the reviewing
 * half gets designed into a corner that authoring cannot fit
 * through.
 */
export interface AuthoringFacet {
	propose(draft: ChangeDraft): Promise<Change>;
	/** Propose a whole stack in dependency order. */
	proposeStack?(drafts: ChangeDraft[]): Promise<Change[]>;
	edit(ref: ChangeRef, edit: ChangeEdit): Promise<Change>;
	setDraft?(ref: ChangeRef, draft: boolean): Promise<void>;
	close(ref: ChangeRef, comment?: string): Promise<void>;
	reopen?(ref: ChangeRef): Promise<void>;
	/**
	 * The ref on the repo's remote this host keeps the change's head
	 * under whatever becomes of its branch, where it keeps one: what
	 * lets a close take the branch of a change that never merged, and a
	 * reopen put it back.
	 */
	keptHead?(ref: ChangeRef): string | undefined;
	merge(ref: ChangeRef, request: MergeRequest): Promise<MergeOutcome>;
	/**
	 * Ask these people or teams to review. It throws, naming who was
	 * asked and who wasn't, unless the change lists every one of them
	 * afterwards, since a backend can accept a request it didn't carry out.
	 */
	requestReviewers?(ref: ChangeRef, actors: string[]): Promise<void>;
	/**
	 * Ask CI to run again, optionally naming one pipeline.
	 *
	 * A write, which is why it is here and not beside `checks`, and
	 * what runs is the backend's business. The contract says only
	 * that somebody was asked and, through `RerunOutcome`, whether
	 * they agreed.
	 */
	rerun?(ref: ChangeRef, which?: string): Promise<RerunOutcome>;
}

/** A backend the substrate can review through. */
export interface ReviewProvider {
	/** Stable id, e.g. `github`, `meteorite`, `git`. */
	id: string;
	/**
	 * Claim priority. Lower numbers are asked first, so a
	 * specialist can out-claim a generalist: during a mirror
	 * migration the new backend must win the repo the old one
	 * still recognizes.
	 */
	priority: number;
	/**
	 * Recognize a reference: a URL, a short form, a bare
	 * number, a branch. Returns null when it means nothing to
	 * this provider. Cheap and synchronous.
	 */
	claimReference(input: string, repo?: RepoLocator): ChangeRef | null;
	/** Recognize a repo from a checkout or its remotes. */
	claimRepo(probe: RepoProbe): RepoLocator | null;
	/** What this provider can do for this repo. */
	capabilities(repo: RepoLocator): Capabilities;

	changes?: ChangesFacet;
	stacking?: StackingFacet;
	conversation?: ConversationFacet;
	authoring?: AuthoringFacet;
}
