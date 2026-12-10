/**
 * The bus contract between the working layer and its providers.
 *
 * A provider registers over the event bus rather than by importing
 * the registry, so it can live in a different package from the host
 * without either depending on the other's module graph. The names
 * are versioned because the payload is a public contract; a breaking
 * change ships as `:v2` beside the old one rather than quietly
 * changing what `:v1` means.
 *
 * The names are owned by the domain, `work:`, not by whichever
 * extension happens to host it. An event named after an extension
 * makes every other extension depend on that one's continued
 * existence, which is the coupling the bus is here to avoid.
 *
 * Both directions of the handshake matter. The host emits
 * {@link WORK_READY} when its registry is live, and a provider
 * listens for it so it can re-register after the host reloads. A
 * provider also emits {@link WORK_REGISTER_TREE_PROVIDER} on its own
 * activation, in case the host was already up. Either order works,
 * and both are idempotent because registration replaces by id.
 *
 * A consumer needs the same courtesy for the opposite reason. The
 * bus does not replay, so a consumer that activated after the host
 * missed the announcement and has no way to know it happened.
 * {@link WORK_REQUEST} is how it asks; the host answers by
 * announcing itself again. Load order therefore decides nothing,
 * which is the point: an extension cannot choose when it is loaded
 * relative to another.
 */

import type { TreeBroker, TreeProvider } from "./broker.ts";

/** Emitted by the host once its registry accepts providers. */
export const WORK_READY = "work:ready:v1";

/** Emitted by a provider to register itself with the host. */
export const WORK_REGISTER_TREE_PROVIDER = "work:tree-provider:register:v1";

/**
 * Emitted by a consumer asking the host to announce itself, for when
 * the consumer loaded second and missed {@link WORK_READY}.
 */
export const WORK_REQUEST = "work:request:v1";

/**
 * Emitted before reclaiming trees, asking who else holds one.
 *
 * The working layer is not the only thing that cuts a worktree. A
 * quest holds trees against a piece of work and knows nothing about
 * this broker's memory, and any other package may do the same. From
 * git's side those are indistinguishable from a tree somebody leaked:
 * the directory is there, the broker has no record, and every check
 * short of asking says abandoned.
 *
 * So reclamation asks first, and anything holding trees answers by
 * pushing its paths onto {@link TreeClaims.paths}. Silence is the
 * dangerous default here rather than the safe one, which is why this
 * is a broadcast question and not a lookup against a registry: an
 * owner that never registered still gets to speak, and an owner that
 * is not loaded cannot be spoken for.
 */
export const WORK_TREE_CLAIMS = "work:tree-claims:v1";

/** What holders write their trees into, in answer to the question. */
export interface TreeClaims {
	/**
	 * Every tree some other substrate is holding.
	 *
	 * Appended to rather than returned, because there is no telling how
	 * many holders exist and a handler that replaced this would silently
	 * drop the answers of everything that ran before it.
	 */
	paths: string[];
	/**
	 * Trees a holder keeps only while they are still work, which an
	 * unattended sweep may take by reclaim's rules once every session
	 * that used one has ended: clean, and in trunk or pushed and left
	 * alone a day. Another provider's snapshot, pinned to a commit, goes
	 * by that provider's word instead, once its sessions have ended and
	 * nobody has asked for it in a day. Offered by an asker that does that; a holder finding
	 * it missing writes into {@link paths} instead, so an asker that
	 * never heard of it holds them for good.
	 */
	untilSpent?: string[];
	/**
	 * Of {@link untilSpent}, the trees a holder lets a sweep's idle rules
	 * take while it lives: a day unused, clean and pushed. Offered by an
	 * asker with idle rules. The list is one for every holder, so a path
	 * any holder names here is open to those rules whoever else claims it
	 * until spent: a holder names only trees it knows no other holder
	 * keeps. When no holder names a tree, as when none heard of this list,
	 * every one they claim until spent is kept from those rules.
	 */
	idleMayTake?: string[];
	/**
	 * For a tree in {@link untilSpent}, the ids of the holders' quests
	 * that list it, keyed by the path as listed. Offered by an asker
	 * that weighs a claimed tree by its quests' own records; a holder
	 * that claims a tree and names no quest for it here leaves that
	 * tree unweighed, so kept.
	 */
	claimedBy?: Map<string, string[]>;
	/**
	 * Offered by an asker that can wait: a holder whose quick answer may
	 * be out of date pushes a promise here that ends once it has written
	 * its up-to-date answer into {@link paths} or {@link untilSpent}, and
	 * the asker reads them only after every one has settled. A holder
	 * finding it missing answers from what it knows already.
	 */
	answering?: Promise<unknown>[];
}

/**
 * Emitted after an unattended sweep took trees back, naming them, so a
 * holder that listed one in {@link TreeClaims.untilSpent} stops listing
 * a folder that is gone.
 */
export const WORK_TREES_SWEPT = "work:trees-swept:v1";

/** Where the work of a tree a sweep took was put aside. */
export interface SweptAside {
	/** The tree's path, as {@link SweptTrees.paths} names it. */
	path: string;
	/** The ref that holds its work, whose commit says how it comes back. */
	ref: string;
	/** The checkout whose repository holds that ref. */
	checkout: string;
}

/** What a sweep says it took. */
export interface SweptTrees {
	paths: readonly string[];
	/**
	 * Where the work went of each tree in `paths` that held work no
	 * commit, branch or remote did: a holder that forgets the tree says
	 * so where whoever comes back for the work will read it. Left out
	 * by a sweep that never says.
	 */
	asides?: readonly SweptAside[];
	/**
	 * The branches the sweep deleted as it ran, with a tree or after one,
	 * trunk holding all of them: a holder that keeps a taken tree's branch
	 * in mind lets these go. Left out by a sweep that never says.
	 */
	branchesGone?: readonly string[];
}

/**
 * What the host hands out over {@link WORK_READY}.
 *
 * Adding a member to this, or to a type it hands back, is not the
 * breaking change the version tag is for. A consumer that does not
 * know about a member cannot call it, so every existing consumer
 * keeps working unchanged; what breaks is a consumer calling a member
 * an older host does not have, and that consumer is the one that has
 * to be careful, since a version bump would only turn a missing
 * method into a host it never hears from at all.
 *
 * Removing a member, renaming one, or changing what one returns is
 * the breaking kind, and that is what ships as `:v2`.
 */
export interface WorkApi {
	/** Register a tree provider. Replaces one with the same id. */
	registerTreeProvider(provider: TreeProvider): void;
	/** Ids of every registered provider, most specific first. */
	listTreeProviders(): readonly string[];
	/**
	 * The host's own broker.
	 *
	 * Shared rather than rebuilt, so a consumer works against the
	 * same held trees the host does. A consumer with its own broker
	 * would hold a second set of trees for the same commits, cut
	 * them twice, and release each other's out from under them.
	 */
	broker(): TreeBroker;
}
