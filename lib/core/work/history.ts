/**
 * What a tree currently holds, and whether anything may move it.
 *
 * The working layer needs this before it re-points a tree, because
 * stepping through a stack means checking a different commit out of
 * a directory somebody may be working in. Overwriting a modified
 * file is bad; overwriting an untracked one is unrecoverable, so an
 * untracked file counts as work here rather than as noise.
 */

import { displayPath } from "../../ui/path.ts";
import { type Exec, run } from "../exec/index.ts";
import { oddCheckoutIn } from "./odd-checkout.ts";
import { oddLockIn, oddLockWords } from "./odd-entries.ts";
import type { LocalBranch, WorktreeOnDisk } from "./tidy.ts";
import { checkoutGitFolder } from "./tree-entries.ts";

/** One path git reports as changed, and how. */
export interface ChangedPath {
	path: string;
	/** Staged for commit, as opposed to modified in the tree. */
	staged: boolean;
	kind: "modified" | "added" | "deleted" | "renamed" | "untracked";
}

/** What a tree holds beyond its last commit. */
export interface WorkingState {
	clean: boolean;
	changed: readonly ChangedPath[];
}

/**
 * Where a tree points.
 *
 * `branch` is absent rather than empty when the tree is detached. A
 * snapshot is detached by design, so inventing a name would make
 * every snapshot look like a branch tree.
 */
export interface TreeHead {
	commit: string;
	branch?: string;
}

/** Reading a tree's current state. */
export interface WorkHistory {
	status(treePath: string): Promise<WorkingState>;
	head(treePath: string): Promise<TreeHead>;
	/**
	 * Every local branch, with what trunk and the remote say about it.
	 *
	 * Reported rather than acted on: deciding what is spent is
	 * {@link tidyPlan}'s job, and it needs all three facts together to
	 * tell a squash merge from lost work.
	 */
	branches(treePath: string, trunk: string): Promise<LocalBranch[]>;
	/**
	 * Every worktree git tracks for this repo, with what is in each.
	 *
	 * Reported rather than acted on, for the same reason as
	 * {@link branches}: whether a tree has been left behind is
	 * {@link orphanedTrees}'s decision, and it needs the merge state and
	 * the dirty state together to tell an abandoned tree from the only
	 * copy of somebody's work.
	 */
	worktrees(
		treePath: string,
		trunk: string,
		options?: WorktreeAsk,
	): Promise<WorktreeOnDisk[]>;
}

/** What a caller already knows before the trees are read. */
interface WorktreeAsk {
	/**
	 * Whether the caller keeps this tree whatever it holds, given the
	 * path as git names it and every path git listed, its own among
	 * them: a bare repository's and a tree's whose folder has gone too,
	 * which the listing answers with leaves out, and the same list at
	 * each call of one listing. A kept tree is listed with its branch but
	 * asked nothing more: no status, and no question about its commit.
	 */
	readonly kept?: (path: string, listed: readonly string[]) => boolean;
	/**
	 * What each tree's status runs through, so a caller can give it a
	 * clock of its own: one World tree took 733 s, and every other tree
	 * waited on it. A tree whose status fails or runs out is reported
	 * unread, never as clean. The history's own exec when absent.
	 */
	readonly statusExec?: Exec;
	/**
	 * Whether another tree may still be asked its status, asked before
	 * each: a caller with a clock over the whole asking says no once it
	 * has run out, so a survey of slow trees ends in the time its caller
	 * has. A tree not asked is reported unasked, never as clean. Every
	 * tree is asked when absent.
	 */
	readonly stillAsking?: () => boolean;
	/**
	 * Which of the trees asked goes first, the rest following in git's
	 * order and round to it; the first by default.
	 */
	readonly from?: number;
	/**
	 * Where a tree stands in the caller's own order, the lowest asked
	 * first, after `from` has turned them: a caller that remembers
	 * which it reached last time ranks the others lower. Trees ranked
	 * alike stay as `from` left them, as all do when absent. It only
	 * orders: every tree found is asked whatever it answers, where a
	 * caller handed the list could have left one out, to be read as
	 * clean.
	 */
	readonly rank?: (path: string) => number;
	/**
	 * Whether a quest claims the tree until spent, given the path as git
	 * names it. Only such a tree is asked whether a stash was made on it
	 * and, detached, whether a remote holds its commit: a second walk over
	 * the refs, which took 27 s for World's 102 detached trees. None are
	 * asked when absent.
	 */
	readonly claimed?: (path: string) => boolean;
}

/**
 * Every status read here goes without git's fsmonitor daemon. Where it
 * is configured on, as dev configures it, a status starts one daemon a
 * tree, which never exits: on 10 November 265 of them held 778 MiB and
 * 60,846 inotify watches, 201 started by one reclaim across World's
 * trees (2AF2DH [c9039904]). Status reads the same without it.
 */
const NO_FSMONITOR = ["-c", "core.fsmonitor=false"];

/** Porcelain v1 status codes, mapped to what they mean. */
const KIND: Record<string, ChangedPath["kind"]> = {
	M: "modified",
	A: "added",
	D: "deleted",
	R: "renamed",
	C: "added",
	U: "modified",
};

/**
 * Read one porcelain v1 line.
 *
 * The format is two status columns then a space then the path, and a
 * rename carries both names as `old -> new`. The new name is the one
 * that matters: it is what is on disk, and what a re-point would
 * overwrite.
 */
function parseLine(line: string): ChangedPath | undefined {
	if (line.length < 4) return undefined;
	const [x, y] = [line[0], line[1]];
	const raw = line.slice(3);
	const path = raw.includes(" -> ") ? raw.split(" -> ")[1] : raw;
	if (path === undefined || path === "") return undefined;
	if (x === "?" && y === "?") {
		return { path, staged: false, kind: "untracked" };
	}
	const staged = x !== " " && x !== "?";
	const code = staged ? x : y;
	const kind = code === undefined ? undefined : KIND[code];
	if (kind === undefined) return undefined;
	return { path, staged, kind };
}

/** The branches `trunk` already contains, by short name. */
async function mergedInto(
	exec: Exec,
	treePath: string,
	trunk: string,
): Promise<Set<string>> {
	const said = await run(
		exec,
		"git",
		["-C", treePath, "branch", "--format=%(refname:short)", "--merged", trunk],
		`Asking which branches ${trunk} already contains`,
	);
	return new Set(
		said
			.split("\n")
			.map((line) => line.trim())
			.filter((line) => line !== ""),
	);
}

/** A stash, by the commit it was made on and the branch, if any. */
interface Stash {
	base: string;
	on?: string;
}

/** How git names the branch a stash was made on, in its reflog's subject. */
const STASHED_ON = /^(?:WIP on|On) (.+?): /;

/**
 * Every stash in the repository, which its trees share: one ref, read
 * once. None only when git answers, succeeding, that the ref isn't
 * there; any read that fails throws, since a stash missed is work taken
 * with its tree. Not `rev-parse --verify`, whose "none" is a failure
 * like a git that never started, which an exec reports the same way.
 */
async function stashesIn(exec: Exec, treePath: string): Promise<Stash[]> {
	const there = await run(
		exec,
		"git",
		["-C", treePath, "for-each-ref", "--format=%(refname)", "refs/stash"],
		`Asking whether ${displayPath(treePath)} has stashes`,
	);
	if (there.trim() === "") return [];
	const said = await run(
		exec,
		"git",
		[
			"-C",
			treePath,
			"log",
			"--walk-reflogs",
			"--format=%P%x09%gs",
			"refs/stash",
		],
		`Listing the stashes in ${displayPath(treePath)}`,
	);
	return said
		.split("\n")
		.filter((line) => line.trim() !== "")
		.flatMap((line) => {
			const [parents = "", subject = ""] = line.split("\t");
			const base = parents.split(" ")[0] ?? "";
			const on = STASHED_ON.exec(subject)?.[1];
			return base === "" ? [] : [{ base, ...(on ? { on } : {}) }];
		});
}

/** Read a tree's state with plain git. */
/**
 * `trees` by `rank`, the lowest first, those ranked alike as given;
 * as given when there is none. Every tree given is in the answer.
 */
function ranked<T extends { path: string }>(
	trees: readonly T[],
	rank: ((path: string) => number) | undefined,
): readonly T[] {
	if (rank === undefined) return trees;
	const ranks = new Map(trees.map((tree) => [tree, rank(tree.path)]));
	const of = (tree: T) => ranks.get(tree) ?? 0;
	// By comparing, so a rank that is no number moves no tree past another.
	return [...trees].sort((one, two) =>
		of(one) < of(two) ? -1 : of(one) > of(two) ? 1 : 0,
	);
}

export function createGitHistory(deps: { exec: Exec }): WorkHistory {
	/**
	 * Which of `commits` some branch, remote-tracking branch or tag holds.
	 *
	 * One walk for all of them: it lists what the commits reach that no
	 * ref does, so a commit it lists is one no ref holds. Asking per
	 * commit with `for-each-ref --contains` took 14 s to 102 s a commit
	 * against World's 4,000 refs, and World had 102 detached trees; this
	 * walk answered all 102 in 27 s. `--all` would be wrong here, since
	 * it counts every tree's own HEAD as a ref.
	 */
	const held = async (
		treePath: string,
		commits: readonly string[],
		refs: readonly string[] = ["--branches", "--remotes", "--tags"],
	): Promise<Set<string>> => {
		if (commits.length === 0) return new Set();
		const unheld = new Set(
			(
				await run(
					deps.exec,
					"git",
					["-C", treePath, "rev-list", ...commits, "--not", ...refs],
					`Asking which of ${commits.length} commits a branch holds`,
				)
			)
				.split("\n")
				.map((line) => line.trim()),
		);
		return new Set(commits.filter((commit) => !unheld.has(commit)));
	};

	return {
		async status(treePath) {
			const out = await run(
				deps.exec,
				"git",
				[
					"-C",
					treePath,
					...NO_FSMONITOR,
					"status",
					"--porcelain=v1",
					"--untracked-files=all",
				],
				`Reading what ${displayPath(treePath)} holds`,
			);
			const changed = out
				.split("\n")
				.map((line) => parseLine(line))
				.filter((entry): entry is ChangedPath => entry !== undefined);
			return { clean: changed.length === 0, changed };
		},

		async head(treePath) {
			const commit = (
				await run(
					deps.exec,
					"git",
					["-C", treePath, "rev-parse", "HEAD"],
					`Reading where ${displayPath(treePath)} points`,
				)
			).trim();
			// A detached tree makes this fail rather than answer, which
			// is the answer: there is no branch to name.
			const branch = await deps.exec("git", [
				"-C",
				treePath,
				"symbolic-ref",
				"--short",
				"HEAD",
			]);
			if (branch.code !== 0) return { commit };
			const name = branch.stdout.trim();
			return name === "" ? { commit } : { commit, branch: name };
		},

		async branches(treePath, trunk) {
			// One pass for the whole picture. Asking `--merged` separately
			// and joining the answers means two listings taken at different
			// moments, and the join is on a name that can move between them.
			// The upstream's full name rather than git's track field. Track
			// counts how far each branch is ahead of and behind its upstream,
			// which took 476 s over World's 1,866 branches, to learn only
			// whether the upstream is gone: an upstream no ref listing holds.
			const listed = await run(
				deps.exec,
				"git",
				[
					"-C",
					treePath,
					"for-each-ref",
					"--format=%(refname:short)\t%(upstream:short)\t%(upstream)",
					"refs/heads",
				],
				`Listing the branches in ${displayPath(treePath)}`,
			);
			const refs = new Set(
				(
					await run(
						deps.exec,
						"git",
						[
							"-C",
							treePath,
							"for-each-ref",
							"--format=%(refname)",
							"refs/heads",
							"refs/remotes",
						],
						`Listing the refs an upstream can be in ${displayPath(treePath)}`,
					)
				)
					.split("\n")
					.map((line) => line.trim()),
			);
			const merged = await mergedInto(deps.exec, treePath, trunk);

			return listed
				.split("\n")
				.map((line) => line.split("\t"))
				.filter(([name]) => name !== undefined && name !== "")
				.map(([name, upstream, upstreamRef]) => ({
					name: name as string,
					mergedIntoTrunk: merged.has(name as string),
					...(upstream ? { tracking: upstream } : {}),
					// Configured but missing, which is what git's track field calls
					// gone: the remote dropped it and a prune took the local copy.
					...(upstreamRef && !refs.has(upstreamRef)
						? { remoteGone: true }
						: {}),
				}));
		},

		async worktrees(treePath, trunk, options = {}) {
			// git reads every entry's lock, HEAD and gitdir waiting, so one
			// that is a fifo would hold the listing, and every tidy, reclaim and sweep of
			// this checkout, until its time ran out, saying only that.
			// Where git can't say its folder, the listing says why itself. Asking
			// git reads a checkout's HEAD, so a checkout's own git folder, found
			// on disk, is judged before git is asked anything.
			const checkoutGit = checkoutGitFolder(treePath);
			const oddCheckout =
				checkoutGit === undefined ? undefined : oddCheckoutIn(checkoutGit);
			if (oddCheckout !== undefined) {
				throw new Error(
					`The worktrees beside ${displayPath(treePath)} weren't listed: ${oddLockWords(oddCheckout)}.`,
				);
			}
			const common = await deps.exec("git", [
				"-C",
				treePath,
				"rev-parse",
				"--path-format=absolute",
				"--git-common-dir",
			]);
			const odd =
				common.code === 0 && common.stdout.trim() !== ""
					? oddLockIn(common.stdout.trim())
					: undefined;
			if (odd !== undefined) {
				throw new Error(
					`The worktrees beside ${displayPath(treePath)} weren't listed: ${oddLockWords(odd)}.`,
				);
			}
			// Porcelain, because the human-readable listing puts the branch
			// in square brackets and a detached tree in the same column, so
			// parsing it means telling those apart by punctuation.
			const listed = await run(
				deps.exec,
				"git",
				["-C", treePath, "worktree", "list", "--porcelain"],
				`Listing the worktrees beside ${displayPath(treePath)}`,
			);
			const merged = await mergedInto(deps.exec, treePath, trunk);

			// A porcelain record is a run of lines per tree, separated by a
			// blank one: `worktree <path>`, `HEAD <commit>`, then optionally
			// `branch <ref>` or `detached`, and `prunable <why>` once the
			// tree's folder has gone.
			const found: { path: string; commit?: string; branch?: string }[] = [];
			// Every path git named, the ones passed over below among them,
			// for a caller that asks which paths are git's.
			const listedPaths: string[] = [];
			for (const record of listed.split("\n\n")) {
				let path: string | undefined;
				let commit: string | undefined;
				let branch: string | undefined;
				let gone = false;
				let bare = false;
				for (const line of record.split("\n")) {
					if (line === "bare") bare = true;
					if (line.startsWith("worktree ")) path = line.slice(9).trim();
					if (line.startsWith("HEAD ")) commit = line.slice(5).trim();
					if (line.startsWith("branch ")) {
						branch = line
							.slice(7)
							.trim()
							.replace(/^refs\/heads\//, "");
					}
					if (line === "prunable" || line.startsWith("prunable ")) gone = true;
				}
				// A tree whose folder has gone is only git's record of it, with
				// nothing on disk to reclaim; `git worktree prune` is what clears
				// that. Asking its status failed instead, and one such record
				// stopped the survey of every other tree beside it.
				// A bare repository's own record is its common dir, with no work
				// tree to ask the status of and nothing checked out to reclaim.
				// Asking failed, and refused the survey of World's 125 trees.
				if (path) listedPaths.push(path);
				if (!path || gone || bare) continue;
				found.push({
					path,
					...(commit ? { commit } : {}),
					...(branch ? { branch } : {}),
				});
			}

			// A tree the caller keeps whatever it holds is asked nothing:
			// its status and its commit could not change the answer.
			const toAsk = found.filter(
				(tree) => !options.kept?.(tree.path, listedPaths),
			);
			// Begun where the caller says, and round: a walk its caller cuts
			// short begins elsewhere next time, so every tree gets its turn.
			const first =
				toAsk.length === 0
					? 0
					: ((Math.floor(options.from ?? 0) % toAsk.length) + toAsk.length) %
						toAsk.length;
			const round = [...toAsk.slice(first), ...toAsk.slice(0, first)];
			const asking = ranked(round, options.rank);
			// Asked per tree, because a dirty tree is the one refusal here
			// that cannot be recovered from and no listing reports it. Only
			// whether it is clean, so an untracked folder is one line rather
			// than every file in it: the 733 s tree answered in 46 s so.
			const statusExec = options.statusExec ?? deps.exec;
			const dirty = new Set<string>();
			const unread = new Set<string>();
			const unasked = new Set<string>();
			/** Whether git never said if the tree at `path` is clean. */
			const unknown = (path: string): boolean =>
				unread.has(path) || unasked.has(path);
			// One tree at a time, whoever asks. A status walks a tree's
			// every folder, and several at once stand in line for the disk
			// with the person's own work: on 25 November eight at once, in
			// one repository's worktrees, stood seven deep while a browser
			// waited up to 11 s on the file system, and on 12 December eight
			// at once across seventeen trees of a very large repository read
			// 44,731 MiB and the kernel twice gave up reclaiming memory.
			// Nobody who asks is in that hurry.
			for (const { path } of asking) {
				// Its caller's time is up: this tree and every one after it
				// is kept as not asked, which costs no walk of any.
				if (options.stillAsking?.() === false) {
					unasked.add(path);
					continue;
				}
				// No optional locks, so asking leaves each tree's index as its
				// session had it rather than rewriting thousands of them a run.
				const state = await statusExec("git", [
					"-C",
					path,
					...NO_FSMONITOR,
					"--no-optional-locks",
					"status",
					"--porcelain=v1",
					"--untracked-files=normal",
				]);
				if (state.code !== 0) unread.add(path);
				else if (state.stdout.trim() !== "") dirty.add(path);
			}
			const kept = await held(treePath, [
				...new Set(
					asking
						.filter(
							(tree) =>
								!tree.branch && !dirty.has(tree.path) && !unknown(tree.path),
						)
						.flatMap((tree) => (tree.commit ? [tree.commit] : [])),
				),
			]);
			// A branch trunk doesn't contain may still be on its remote, as a
			// squash merge leaves it: World and core.nix merge that way, so
			// trunk never contains a landed branch's own commits. Only the
			// remotes count here, since the branch itself holds its commit.
			// A detached tree is asked only when the caller says, as a quest's
			// claim lets one go only once its commit is on a remote.
			const pushed = await held(
				treePath,
				[
					...new Set(
						asking
							.filter(
								(tree) =>
									(tree.branch === undefined
										? options.claimed?.(tree.path) === true
										: !merged.has(tree.branch)) &&
									!dirty.has(tree.path) &&
									!unknown(tree.path),
							)
							.flatMap((tree) => (tree.commit ? [tree.commit] : [])),
					),
				],
				["--remotes"],
			);

			// A stash lives in no tree, yet it was made on one's branch or
			// commit, and its work exists nowhere else.
			const claimed = asking.filter((tree) => options.claimed?.(tree.path));
			const stashes =
				claimed.length === 0 ? [] : await stashesIn(deps.exec, treePath);
			const stashed = (path: string, commit?: string, branch?: string) =>
				options.claimed?.(path) === true &&
				stashes.some(
					(stash) =>
						(commit !== undefined && stash.base === commit) ||
						(branch !== undefined && stash.on === branch),
				);

			// A claimed snapshot may have made a commit and moved on, even back
			// to a pushed one: its own history then holds work no remote has.
			// Each tree's history is read on its own, a file, and the remotes
			// walked once for them all, as `held` does.
			const histories = new Map<string, string[] | undefined>();
			for (const tree of claimed) {
				// A tree on a branch is left out knowingly: its HEAD's reflog
				// also names every commit a rebase replaced, which no remote
				// holds, so reading it would keep every rebased branch's tree.
				if (tree.branch !== undefined) continue;
				if (dirty.has(tree.path) || unknown(tree.path)) continue;
				histories.set(tree.path, await headHistory(deps.exec, tree.path));
			}
			const everyCommit = [
				...new Set([...histories.values()].flatMap((one) => one ?? [])),
			];
			const beyond =
				everyCommit.length === 0
					? new Set<string>()
					: await beyondRemotes(deps.exec, treePath, everyCommit);
			const leftUnpushed = new Set(
				[...histories]
					.filter(
						([, commits]) =>
							commits === undefined ||
							beyond === undefined ||
							commits.some((commit) => beyond.has(commit)),
					)
					.map(([path]) => path),
			);

			return found.map(({ path, commit, branch }) => ({
				path,
				...(stashed(path, commit, branch) ? { stashed: true } : {}),
				...(leftUnpushed.has(path) ? { leftUnpushed: true } : {}),
				...(branch ? { branch } : {}),
				...(commit ? { commit } : {}),
				...(dirty.has(path) ? { dirty: true } : {}),
				...(unread.has(path) ? { unread: true } : {}),
				...(unasked.has(path) ? { unasked: true } : {}),
				...(branch && merged.has(branch) ? { mergedIntoTrunk: true } : {}),
				...(!branch && commit && kept.has(commit) ? { commitKept: true } : {}),
				...(commit && pushed.has(commit) ? { pushed: true } : {}),
			}));
		},
	};
}

/**
 * Every commit a tree's own HEAD has stood at, by its reflog, which goes
 * with the tree; nothing when git can't read it, which keeps the tree.
 */
async function headHistory(
	exec: Exec,
	treePath: string,
): Promise<string[] | undefined> {
	const logged = await exec("git", [
		"-C",
		treePath,
		"reflog",
		"show",
		"--format=%H",
		"HEAD",
	]);
	if (logged.code !== 0) return undefined;
	return [
		...new Set(
			logged.stdout
				.split("\n")
				.map((line) => line.trim())
				.filter((line) => line !== ""),
		),
	];
}

/**
 * Which of `commits`, and what they stand on, no remote holds, in one
 * walk; nothing when git can't say, as when one of them is gone, which
 * keeps every tree asking, as the tree may be all that keeps a commit.
 */
async function beyondRemotes(
	exec: Exec,
	treePath: string,
	commits: readonly string[],
): Promise<ReadonlySet<string> | undefined> {
	const walked = await exec("git", [
		"-C",
		treePath,
		"rev-list",
		...commits,
		"--not",
		"--remotes",
	]);
	if (walked.code !== 0) return undefined;
	return new Set(
		walked.stdout
			.split("\n")
			.map((line) => line.trim())
			.filter((line) => line !== ""),
	);
}

/** How many paths a refusal names before it summarises. */
const NAMED_IN_REFUSAL = 5;

/**
 * Why a tree may not be re-pointed, or nothing if it may.
 *
 * Returns the sentence rather than a boolean, because a refusal that
 * does not say what is in the way leaves the person to go and look,
 * which is the entire cost of refusing.
 */
export function blocksRepoint(state: WorkingState): string | undefined {
	if (state.clean) return undefined;
	const named = state.changed.slice(0, NAMED_IN_REFUSAL).map((c) => c.path);
	const rest = state.changed.length - named.length;
	const tail = rest > 0 ? `, and ${rest} more` : "";
	return `This tree is holding uncommitted work (${named.join(", ")}${tail}), so re-pointing it would throw that away. Commit it, stash it, or ask for a different tree.`;
}
