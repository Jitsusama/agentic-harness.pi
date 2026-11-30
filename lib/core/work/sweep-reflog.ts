/**
 * Whether what a worktree's HEAD reflog alone holds is held elsewhere,
 * for the sweep's take of a tree on a branch: each commit its HEAD
 * stood at that no branch or remote holds, as one a rebase or an amend
 * replaced, merged by git onto its own branch's tip to see whether the
 * tip already has all it changed. Apart from the take's other reads
 * because it changes for one reason, what counts as the same change.
 */

/**
 * The most commits a worktree's HEAD reflog is judged by; one that has
 * been at more is kept rather than read further.
 */
const REFLOG_MOST = 2000;

/**
 * The most commits a worktree's HEAD reflog alone may hold for each to
 * be merged onto its branch; a tree with more is kept rather than read
 * further.
 */
const ALONE_MOST = 20;

/**
 * How git merges an old copy onto its branch's tip, so the answer is the
 * same whatever the person's settings: no renames, so a file the branch
 * moved conflicts rather than taking the change somewhere else; no
 * renormalizing, so line endings count. Attributes come from the empty
 * tree, so no `.gitattributes` in the branch or the index names a
 * driver; those git reads from elsewhere are asked for apart, by
 * {@link anyMergeAttribute}. A driver the configuration names can't be
 * overridden here, since a name given on the command line resolves to
 * one the configuration defines first, so any keeps the tree, by
 * {@link anyMergeDriver}, and git's own text merge is left for every
 * file.
 */
const MERGING = [
	"-c",
	"merge.renames=false",
	"-c",
	"merge.directoryRenames=false",
	"-c",
	"merge.renormalize=false",
];

/**
 * The commits a worktree's HEAD has been at that no branch or
 * remote-tracking branch holds, each the old copy of a commit whose
 * change its own branch's tip already has, so nothing goes with its
 * reflog; undefined when one isn't, or can't be shown to be. A rebase or
 * an amend leaves the commit it replaced in the reflog alone: on 30
 * November, of 167 idle worktrees kept only for that, 51 had each such
 * commit's change on their branch. A change counts as held when git,
 * merging the old copy onto the tip from its own parent, gives back the
 * tip's tree unchanged and with no conflict, so the copy loses only its
 * message and parent. A change the branch made at another place, made
 * differently, or made and then undid merges in as a difference, and
 * keeps the tree. So does a copy that changes nothing, a merge, a root
 * commit, or a path a merge attribute names. Given `judged`, the copies
 * merged before its record's lock, it merges nothing again: under the
 * lock, whose 30 s many merges could outlast, the tree must hold no
 * other, and its HEAD, so its branch, stands where it was judged.
 */
export async function reflogHeldElsewhere(
	git: (...args: string[]) => Promise<{ code: number; stdout: string }>,
	branch: string,
	judged?: readonly string[],
): Promise<string[] | undefined> {
	const reflog = await git("reflog", "--format=%H", "HEAD");
	if (reflog.code !== 0) return undefined;
	const been = [
		...new Set(reflog.stdout.split("\n").filter((line) => line !== "")),
	];
	if (been.length === 0) return [];
	if (been.length > REFLOG_MOST) return undefined;
	const alone = await git(
		"rev-list",
		`--max-count=${ALONE_MOST + 1}`,
		...been,
		"--not",
		"--branches",
		"--remotes",
	);
	if (alone.code !== 0) return undefined;
	const commits = alone.stdout.split("\n").filter((line) => line !== "");
	if (commits.length === 0) return [];
	if (commits.length > ALONE_MOST) return undefined;
	if (judged !== undefined) {
		return commits.every((commit) => judged.includes(commit))
			? commits
			: undefined;
	}
	const tip = await git("rev-parse", "--verify", "-q", `refs/heads/${branch}`);
	const tipTree = await git(
		"rev-parse",
		"--verify",
		"-q",
		`refs/heads/${branch}^{tree}`,
	);
	const empty = await git("hash-object", "-t", "tree", "/dev/null");
	if (tip.code !== 0 || tipTree.code !== 0 || empty.code !== 0) {
		return undefined;
	}
	if (await anyMergeDriver(git)) return undefined;
	for (const commit of commits) {
		const held = await heldByTip(
			git,
			commit,
			tip.stdout.trim(),
			tipTree.stdout.trim(),
			empty.stdout.trim(),
		);
		if (!held) return undefined;
	}
	return commits;
}

/**
 * Whether merging `commit` onto `tip`, from its one parent, changes
 * nothing: git gives back `tipTree` with no conflict. `empty` is the
 * empty tree, which the merge reads its attributes from.
 */
async function heldByTip(
	git: (...args: string[]) => Promise<{ code: number; stdout: string }>,
	commit: string,
	tip: string,
	tipTree: string,
	empty: string,
): Promise<boolean> {
	const parents = await git("rev-list", "--no-walk", "--parents", commit);
	if (parents.code !== 0) return false;
	const [, parent, ...more] = parents.stdout.trim().split(" ");
	if (parent === undefined || more.length > 0) return false;
	const changed = await git(
		"diff-tree",
		"-r",
		"-z",
		"--no-renames",
		"--name-only",
		parent,
		commit,
	);
	if (changed.code !== 0) return false;
	const paths = changed.stdout.split("\0").filter((path) => path !== "");
	if (paths.length === 0) return false;
	// A path that isn't UTF-8 reaches us altered, so its attributes can't
	// be asked for as git would find them.
	if (paths.some((path) => path.includes("\uFFFD"))) return false;
	if (await anyMergeAttribute(git, paths, empty)) return false;
	const merged = await git(
		...MERGING,
		`--attr-source=${empty}`,
		"merge-tree",
		"--write-tree",
		"--no-messages",
		`--merge-base=${parent}`,
		tip,
		commit,
	);
	return merged.code === 0 && merged.stdout.trim() === tipTree;
}

/** A configuration key naming a default merge driver or defining one. */
const MERGE_DRIVER = /^merge\.(default|.+\.driver)$/i;

/**
 * Whether the configuration names a default merge driver or defines one
 * of its own: either could merge a differing copy cleanly onto the tip,
 * as `merge.text.driver=true` does every copy. The whole configuration is
 * listed and must be read, since a spawn that failed exits 1 just as a
 * search that found nothing does; one that can't be read keeps the tree.
 * So does a GIT_CONFIG beside it, which only `git config` reads, so the
 * listing would miss the drivers the merge itself applies.
 */
async function anyMergeDriver(
	git: (...args: string[]) => Promise<{ code: number; stdout: string }>,
): Promise<boolean> {
	if (process.env.GIT_CONFIG !== undefined) return true;
	const listed = await git("config", "--list", "-z");
	if (listed.code !== 0) return true;
	return listed.stdout
		.split("\0")
		.some((entry) => MERGE_DRIVER.test(entry.split("\n")[0] ?? ""));
}

/**
 * Whether any of `paths` has a merge attribute from where git reads one
 * whatever the attribute source: the repository's `info/attributes`, the
 * person's attributes file, or the system's. One naming `union` could
 * merge a differing copy cleanly onto the tip, so any keeps the tree, as
 * does a path git can't say of.
 */
async function anyMergeAttribute(
	git: (...args: string[]) => Promise<{ code: number; stdout: string }>,
	paths: readonly string[],
	empty: string,
): Promise<boolean> {
	const said = await git(
		`--attr-source=${empty}`,
		"check-attr",
		"-z",
		"merge",
		// Paths as they are: check-attr reads no pathspec magic, so one
		// written with it names another file.
		"--",
		...paths,
	);
	if (said.code !== 0) return true;
	const fields = said.stdout.split("\0");
	const values = fields.filter((_, at) => at % 3 === 2);
	return (
		values.length !== paths.length ||
		values.some((value) => value !== "unspecified")
	);
}
