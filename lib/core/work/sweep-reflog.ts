/**
 * Whether what a worktree's HEAD reflog alone holds is held elsewhere,
 * for the sweep's take of a tree on a branch: each commit its HEAD
 * stood at that no branch or remote holds, as one a rebase or an amend
 * replaced, matched by its change against its own branch's newest
 * commits. Apart from the take's other reads because it changes for one
 * reason, what counts as the same change.
 */

/**
 * The most commits a worktree's HEAD reflog is judged by; one that has
 * been at more is kept rather than read further.
 */
const REFLOG_MOST = 2000;

/**
 * The most commits a worktree's HEAD reflog alone may hold for each to
 * be matched by its change; a tree with more is kept rather than read
 * further.
 */
const ALONE_MOST = 20;

/**
 * The most of a branch's newest commits, past those its old copies
 * reach, searched for their changes: a rebase or an amend puts the new
 * copies at its tip, so a match lies among the first few, and a branch
 * rebased onto a trunk that moved far need not be read whole.
 */
const BRANCH_SIDE_MOST = 100;

/**
 * The most files the old copies may change between them for their
 * branch's commits to be read for those files alone; more keeps the
 * tree rather than naming them all to git.
 */
const PATHS_MOST = 200;

/**
 * What `git log -p` is asked for, so a change reads the same whatever
 * the person's settings: three lines of context around each hunk and
 * none joining them, so a change carries where it falls; no colour, no
 * outside diff or text conversion, and no renames. Each commit opens
 * with a NUL and its hash. A binary change reads only as differing,
 * so one keeps its tree.
 */
const CHANGES = [
	"-p",
	"--unified=3",
	"--inter-hunk-context=0",
	"--no-color",
	"--no-ext-diff",
	"--no-textconv",
	"--no-renames",
	"--format=%x00%H",
];

/** Where a commit opens in a `git log` given {@link CHANGES}. */
const COMMIT_OPENS = /\0(?=[0-9a-f]{40,64}\n)/;

/**
 * The commits a worktree's HEAD has been at that no branch or
 * remote-tracking branch holds, each the old copy of a commit its own
 * branch holds, so nothing goes with its reflog; undefined when one
 * isn't, or can't be shown to be. A rebase or an amend leaves the commit
 * it replaced in the reflog alone: on 30 November, of 167 idle worktrees
 * kept only for that, 51 had each such commit's change on their branch.
 * A change counts as held only when one of the branch's newest commits
 * makes the same one in the same files, byte for byte, but for the line
 * numbers its hunks start at, so such a copy loses only its message and
 * parent. One that makes no change, a merge among them, or a change git
 * shows only in part keeps the tree: a binary one, one holding a NUL or
 * bytes that aren't UTF-8, or one read while `GIT_DIFF_OPTS`, which
 * outranks `--unified`, is set. Given `judged`, the copies matched
 * before its record's lock, it matches nothing again: under the lock,
 * whose 30 s a branch read whole could outlast, the tree must hold no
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
	if (process.env.GIT_DIFF_OPTS !== undefined) return undefined;
	const own = await git("log", "--no-walk=unsorted", ...CHANGES, ...commits);
	if (own.code !== 0) return undefined;
	const made = changesOf(own.stdout);
	if (
		!commits.every((commit) => {
			const change = made.get(commit);
			return change !== undefined && wholly(change);
		})
	) {
		return undefined;
	}
	// The branch's commits are read for the files the old copies change
	// alone, so a commit of large files elsewhere costs nothing to read.
	const files = await git(
		"log",
		"--no-walk=unsorted",
		"--no-renames",
		"--format=",
		"--name-only",
		"-z",
		...commits,
	);
	if (files.code !== 0) return undefined;
	const paths = [...new Set(files.stdout.split("\0"))]
		.map((path) => path.replace(/^\n+/, ""))
		.filter((path) => path !== "");
	if (paths.length === 0 || paths.length > PATHS_MOST) return undefined;
	const newest = await git(
		"rev-list",
		"--no-merges",
		`--max-count=${BRANCH_SIDE_MOST}`,
		`refs/heads/${branch}`,
		"--not",
		...commits,
	);
	if (newest.code !== 0) return undefined;
	const others = newest.stdout.split("\n").filter((line) => line !== "");
	if (others.length === 0) return undefined;
	const side = await git(
		"log",
		"--no-walk=unsorted",
		...CHANGES,
		...others,
		"--",
		...paths.map((path) => `:(literal)${path}`),
	);
	if (side.code !== 0) return undefined;
	const held = new Set(changesOf(side.stdout).values());
	return commits.every((commit) => held.has(made.get(commit) ?? ""))
		? commits
		: undefined;
}

/**
 * Whether git showed a change whole: not a binary one, which reads only
 * as differing, and none with a NUL, which git may still write as text,
 * or a byte the UTF-8 reading replaced, either of which could make two
 * differing changes read the same.
 */
function wholly(change: string): boolean {
	return (
		!/^Binary files .* differ$/m.test(change) &&
		!change.includes("\0") &&
		!change.includes("\uFFFD")
	);
}

/**
 * Each commit's change in a `git log` given {@link CHANGES}, by its
 * hash, with what a rebase alone moves taken out: the index lines'
 * blob names and the hunks' line numbers, and the blank lines around
 * it, but no other whitespace. A commit that changes nothing, as an
 * empty one or a merge, has none. A commit opens only at a NUL its hash
 * follows, so a NUL in a change stays in it.
 */
function changesOf(log: string): Map<string, string> {
	const changes = new Map<string, string>();
	for (const entry of log.split(COMMIT_OPENS).slice(1)) {
		const [hash = "", ...lines] = entry.split("\n");
		const change = lines
			.filter((line) => !line.startsWith("index "))
			.map((line) => line.replace(/^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/, "@@"))
			.join("\n")
			.replace(/^\n+|\n+$/g, "");
		if (change !== "") changes.set(hash, change);
	}
	return changes;
}
