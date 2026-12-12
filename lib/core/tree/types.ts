/**
 * Public types for the tree library.
 *
 * A `TreeProvider` knows how to create and release a working
 * directory for a stream of code-bearing work. Pluggable
 * per repo root: the built-in `git-worktree` provider
 * handles ordinary git repos at
 * `<repo>/.worktrees/<name>/`; downstream packages
 * register higher-priority providers for the repos they
 * specialise in.
 */

/** Where the tree lives on disk and what's checked out. */
export interface TreeHandle {
	/** Absolute path to the tree's working directory. */
	path: string;
	/** Branch name checked out at `path`, when known. */
	branch?: string;
	/** Origin repo's root, when the provider knows it. */
	repoRoot?: string;
	/**
	 * Id of the provider that created the tree. Lets the
	 * release side pick the right provider back up even if
	 * the active provider changed between create and
	 * release.
	 */
	providerId: string;
}

/** Input for `TreeProvider.create`. */
export interface CreateTreeInput {
	/** Suggested branch/tree name (slug-like). */
	name: string;
	/** Repo root the tree should branch off. */
	repoRoot: string;
	/**
	 * Base branch to branch from. Defaults to the repo's
	 * default branch when omitted.
	 */
	baseBranch?: string;
	/**
	 * The caller giving up. A provider stops whatever it started when
	 * this fires, and leaves no half-cut tree behind.
	 */
	signal?: AbortSignal;
}

/** Input for `TreeProvider.release`. */
export interface ReleaseTreeInput {
	/** Absolute path to the tree to release. */
	path: string;
	/**
	 * When true, ignore safety checks (dirty working
	 * directory, unmerged branch) and delete anyway. A
	 * higher-level safety gate forwards the caller's
	 * resolution answer through this flag.
	 */
	force?: boolean;
	/** The caller giving up. A provider stops whatever it started. */
	signal?: AbortSignal;
	/**
	 * Whether the work the tree was made for has ended: its quest is
	 * being concluded or retired, or is already sealed, no session of
	 * it stands within the tree, and no other live quest tracks it.
	 * Said before the sealing is known to go through, which a stop may
	 * yet take back. It is the quest record's word: a provider still
	 * checks, by a record of its own, that the tree is one it cut.
	 *
	 * A provider that would refuse a tree holding uncommitted work may
	 * then remove it, on one condition: it first keeps that work whole
	 * somewhere of its own, reads it back, and says where with `say`.
	 * One that can't refuses as it always did. The word is no leave to
	 * discard anything: only `force` is, and the two are never said
	 * together. Never said of a tree a live quest's session gives back
	 * itself, nor to a provider other than the one the tree's record
	 * names.
	 */
	ended?: boolean;
	/**
	 * Says a line, for the person, of what the release did beyond
	 * removing the tree, as where it kept the tree's work. Kept in the
	 * quest's Journey as it is said, so it stands whether the release
	 * then succeeds or throws; said once the release has settled, it is
	 * not heard. Only text counts, kept as one line of at most 400
	 * characters and marked where it was cut, and at most eight lines
	 * of one release. It throws where the Journey can't take the line,
	 * on a ninth, and on one that is no text or says nothing: nobody
	 * has then been told for good, so a provider leaves the tree as it
	 * stood.
	 */
	say?: (line: string) => void;
}

/** A pluggable working-directory provider. */
export interface TreeProvider {
	/** Stable identifier (e.g. "git-worktree", "dev-tree"). */
	id: string;
	/**
	 * Resolution priority. Lower numbers run first; the
	 * first provider whose `appliesTo(repoRoot)` returns
	 * true wins. Built-ins live at 100; downstream
	 * specialisations use smaller numbers to take over.
	 */
	priority: number;
	/**
	 * Returns true when this provider handles the given
	 * repo root. Cheap and synchronous; do filesystem
	 * checks only when they're trivial.
	 */
	appliesTo(repoRoot: string): boolean;
	/** Create a tree. Returns the handle to persist. */
	create(input: CreateTreeInput): Promise<TreeHandle>;
	/**
	 * Release a tree, removing it from disk. Providers throw on
	 * safety conflicts (dirty state, unmerged branch) unless
	 * `force` is true.
	 */
	release(input: ReleaseTreeInput): Promise<void>;
	/**
	 * Optional: list trees the provider knows about under
	 * a given repo root. Helpful for reconciling
	 * frontmatter against on-disk state.
	 */
	list?(repoRoot: string): Promise<TreeHandle[]>;
}
