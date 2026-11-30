/**
 * Choosing the snapshots a live session pinned and left, for the sweep
 * to take back.
 *
 * A snapshot is held while any session it names is open, and a session
 * may stay open for days: on 18 November 45 open sessions held 667
 * snapshots of 30.6 GB, one session 69, each cut for a review or a check
 * long over. A snapshot is a commit checked out, which a session asking
 * for it again gets cut afresh in seconds, so once nothing has used one
 * for {@link IDLE_HELD_MS} it may go whoever holds it.
 *
 * Narrower than the ended sweep on purpose: only a snapshot with no
 * change, staged or not, and no untracked file, whose HEAD is the commit
 * it was pinned at and never left it. Never one a process works in or
 * holds a file open in, one a session's folder lies in, one something
 * claims, or one whose record names nobody, since nothing can say whose
 * that is; nor one git would refuse to remove, locked or holding
 * submodules, which would fill the takes every sweep. Nothing at all
 * where the machine can't say what processes hold.
 *
 * A session's ask is dated by its record's own file as well as its
 * `usedAt`, since every session on any code rewrites the record on every
 * ask, and one on code from before the dating carries a stale `usedAt`.
 */

import { existsSync, lstatSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { GIT_REFUSED } from "../../internal/sandbox/tree-git.ts";
import type { Exec } from "../exec/index.ts";
import type { HeldTree } from "./broker.ts";
import {
	gitMovedAt,
	resolvedPath as resolved,
	type UseSigns,
} from "./in-use.ts";
import { pinnedCommit } from "./tree.ts";

/**
 * How long a snapshot a live session holds goes unused before the sweep
 * takes it: past any review or check, which reads its snapshot within
 * the hour it asked for it.
 */
export const IDLE_HELD_MS = 4 * 60 * 60 * 1000;

/**
 * How long a worktree a live session holds goes unused before the sweep
 * takes it, once nothing is only there: a day, past a session's working
 * day, since a worktree is where its session writes and comes back to.
 */
export const IDLE_WORKTREE_MS = 24 * 60 * 60 * 1000;

/**
 * How many such snapshots one sweep takes at most, oldest first, unless
 * its caller says otherwise, so a sweep on a host's thread holds the
 * lock and the host's time for no longer than that many removals. Who
 * works where is read again for each, just before its take.
 */
export const IDLE_TAKES_PER_SWEEP = 20;

/** A snapshot to take, with the commit it was pinned at. */
export interface IdleSnapshot {
	tree: HeldTree;
	commit: string;
	/** When it was last used, in milliseconds since the epoch. */
	usedAt: number;
}

/**
 * A worktree to take, with the branch it is on, its head and the remote
 * branch holding that head, when one does.
 */
export interface IdleWorktree {
	tree: HeldTree;
	branch: string;
	commit: string;
	/**
	 * The remote-tracking branch holding its head, as `origin/main`, or
	 * nothing when only its branch in the checkout does.
	 */
	remote?: string;
	/**
	 * The old copies its HEAD's reflog alone holds, each matched by its
	 * change on its branch when it was judged.
	 */
	copies?: readonly string[];
	/** When it was last used, in milliseconds since the epoch. */
	usedAt: number;
}

/** What choosing needs beyond the signs of use. */
export interface IdleChoice extends UseSigns {
	exec: Exec;
	/** Paths something says it wants, such as a quest's trees. */
	claims: readonly string[];
	/** The time now, in milliseconds since the epoch. */
	now: number;
	/**
	 * When a tree's record was last written, as the memory says, read
	 * from the record `key` names when it is given.
	 */
	askedAt(path: string, key?: string): number | undefined;
	/** How many to take at most; {@link IDLE_TAKES_PER_SWEEP} by default. */
	most?: number;
	/**
	 * Whether the sweep has run as long as it may take these for, asked
	 * before each is judged once {@link IDLE_TAKES_PER_SWEEP} have been
	 * given, so a sweep that may take more never takes fewer than a host
	 * would; never, by default.
	 */
	spent?(): boolean;
	/**
	 * Whether the run must take no more, asked before each is judged and
	 * again after any pause, whatever has been given: unlike `spent`, the
	 * floor doesn't hold against it, as a runner its unit stops at a set
	 * time must end inside it. Never, by default.
	 */
	stopped?(): boolean;
	/**
	 * Told how many aged, unclaimed snapshots nothing was seen working in
	 * were left unjudged, when `most` or `spent` stopped the choosing with
	 * any left, so a sweep can say a backlog remains. Judging may yet
	 * refuse some of them, as one holding changes.
	 */
	left?(count: number): void;
	/**
	 * Whether to pass `tree` over now, asked of each before it is judged,
	 * again after any pause, and once more after it is judged, so one
	 * passed over costs none of `most`, and one passed over before its
	 * judging costs no git call; whatever says so says why itself. None
	 * is, by default.
	 */
	heldBack?(tree: HeldTree): boolean;
	/**
	 * Waited on once after each worktree given, before the next is judged,
	 * so takes are spaced; none, by default.
	 */
	pause?(): Promise<void>;
}

/**
 * When a tree was last used: the latest of a session last asking for it,
 * by its `usedAt` or `asked`, when its record was last written, its git
 * last moving, and its folder last changing. Reading leaves no mark on a
 * disk that keeps no access times, so a session asking for the tree is
 * the mark a reader leaves. A record nobody can date reads as used now.
 */
export function lastUsed(tree: HeldTree, asked: number | undefined): number {
	if (asked === undefined) return Number.POSITIVE_INFINITY;
	let folder = 0;
	try {
		folder = statSync(tree.path).mtimeMs;
	} catch {
		// Gone from disk: nothing in it to have changed.
	}
	return Math.max(tree.usedAt ?? 0, asked, gitMovedAt(tree.path), folder);
}

/**
 * The snapshots {@link eachIdleSnapshot} gives, all of them chosen
 * before any is taken.
 */
export async function idleSnapshots(
	held: readonly HeldTree[],
	choice: IdleChoice,
): Promise<IdleSnapshot[]> {
	const chosen: IdleSnapshot[] = [];
	for await (const idle of eachIdleSnapshot(held, choice)) chosen.push(idle);
	return chosen;
}

/**
 * The snapshots among `held`, which live sessions hold, that nothing has
 * used within {@link IDLE_HELD_MS} and that lose nothing by going, at
 * most `choice.most` of them, least recently used first. Each is judged
 * only once the one before it has been dealt with, so a sweep can take
 * each as it comes and time spent judging is never lost to the takes.
 * Throws when there are some to judge and the machine can't say which
 * processes hold them, so the sweep says why it took none.
 */
export async function* eachIdleSnapshot(
	held: readonly HeldTree[],
	choice: IdleChoice,
): AsyncGenerator<IdleSnapshot> {
	const since = choice.now - IDLE_HELD_MS;
	const aged = held
		.filter(
			(tree) =>
				tree.providerId === "git-worktree" &&
				Array.isArray(tree.owners) &&
				tree.owners.length > 0 &&
				pinnedCommit(tree.identity) !== undefined,
		)
		.map((tree) => ({
			tree,
			usedAt: lastUsed(tree, choice.askedAt(tree.path, tree.identity.key)),
			path: resolved(tree.path),
		}))
		.filter(({ usedAt }) => usedAt <= since)
		.sort((a, b) => a.usedAt - b.usedAt);
	const claimed = choice.claims.map(resolved);
	const unclaimed = aged.filter(({ path }) => {
		const inside = (one: string) => one === path || one.startsWith(`${path}/`);
		return !claimed.some((one) => inside(one) || path.startsWith(`${one}/`));
	});
	if (unclaimed.length === 0) return;
	// Read before the cap too, so trees kept busy for days never fill it
	// and starve every other.
	const busyBefore = await choice.busyAmong?.(
		unclaimed.map(({ path }) => path),
	);
	if (busyBefore === undefined)
		throw new Error("the machine can't say which processes hold its trees");
	const most = choice.most ?? IDLE_TAKES_PER_SWEEP;
	const floor = Math.min(most, IDLE_TAKES_PER_SWEEP);
	let given = 0;
	const leaving = (at: number): void => {
		const left = unclaimed
			.slice(at)
			.filter(({ path }) => !busyBefore.has(path)).length;
		if (left > 0) choice.left?.(left);
	};
	for (const [at, { tree, usedAt, path }] of unclaimed.entries()) {
		if (
			given >= most ||
			choice.stopped?.() === true ||
			(given >= floor && choice.spent?.() === true)
		) {
			leaving(at);
			return;
		}
		if (busyBefore.has(path)) continue;
		const commit = pinnedCommit(tree.identity);
		if (
			commit === undefined ||
			!(await untouched(choice.exec, tree.path, commit))
		) {
			continue;
		}
		given += 1;
		yield { tree, commit, usedAt };
	}
}

/**
 * The worktrees among `held`, which live sessions hold, that nothing has
 * used within {@link IDLE_WORKTREE_MS} and that hold nothing found only
 * there, at most `choice.most` of them, least recently used first, each
 * judged once the one before it has been dealt with. Kept by every rule
 * a snapshot is kept by (a process working in it, a claim, a session's
 * folder in it), and also when its record names no session to tell and
 * keep its branch for, or it has a change, an untracked file, an ignored
 * file, a stash on its branch, a head no remote-tracking branch holds, a
 * commit only its own HEAD's reflog holds, or no branch checked out.
 * Throws, as {@link eachIdleSnapshot} does, when the machine can't say
 * which processes hold them.
 */
export async function* eachIdleWorktree(
	held: readonly HeldTree[],
	choice: IdleChoice,
): AsyncGenerator<IdleWorktree> {
	const since = choice.now - IDLE_WORKTREE_MS;
	const claimed = choice.claims.map(resolved);
	const aged = held
		.filter(
			(tree) =>
				tree.providerId === "git-worktree" &&
				!tree.identity.shareable &&
				Array.isArray(tree.owners) &&
				tree.owners.length > 0 &&
				Array.isArray(tree.sessions) &&
				tree.sessions.length > 0,
		)
		.map((tree) => ({
			tree,
			usedAt: lastUsed(tree, choice.askedAt(tree.path, tree.identity.key)),
			path: resolved(tree.path),
		}))
		.filter(({ usedAt }) => usedAt <= since)
		.filter(({ path }) => {
			const inside = (one: string) =>
				one === path || one.startsWith(`${path}/`);
			return !claimed.some((one) => inside(one) || path.startsWith(`${one}/`));
		})
		.sort((a, b) => a.usedAt - b.usedAt);
	if (aged.length === 0) return;
	const busy = await choice.busyAmong?.(aged.map(({ path }) => path));
	if (busy === undefined) {
		throw new Error("the machine can't say which processes hold its trees");
	}
	const most = choice.most ?? IDLE_TAKES_PER_SWEEP;
	const floor = Math.min(most, IDLE_TAKES_PER_SWEEP);
	let given = 0;
	// One pause after each take, before the next tree is judged, so a run
	// of trees judged and refused between two takes costs one pause, not
	// one each.
	let paused = true;
	const leaving = (at: number): void => {
		const left = aged.slice(at).filter((one) => !busy.has(one.path)).length;
		if (left > 0) choice.left?.(left);
	};
	for (const [at, { tree, usedAt, path }] of aged.entries()) {
		if (
			given >= most ||
			choice.stopped?.() === true ||
			(given >= floor && choice.spent?.() === true)
		) {
			leaving(at);
			return;
		}
		if (busy.has(path) || choice.heldBack?.(tree) === true) continue;
		if (!paused && choice.pause !== undefined) {
			await choice.pause();
			paused = true;
			// The pause may itself pass the run's moment.
			if (choice.stopped?.() === true) {
				leaving(at);
				return;
			}
			// What holds a tree back may have changed in the pause.
			if (choice.heldBack?.(tree) === true) continue;
		}
		const settled = await nothingOnlyHere(choice.exec, tree.path);
		// And in the judging, whose status may take a while on a large tree,
		// so the last look comes just before the tree is given to be taken.
		if (settled === undefined || choice.heldBack?.(tree) === true) continue;
		given += 1;
		paused = false;
		yield { tree, usedAt, ...settled };
	}
}

/**
 * The branch, head and remote branch, when one holds the head, of a
 * worktree that holds nothing found only there: on a branch, with no
 * change, staged or not, no untracked or ignored file, no stash made on
 * that branch, and no commit its own HEAD's reflog alone holds, as one
 * made there and reset away. A head no remote holds is still held by
 * its branch, which stays in the checkout when the tree goes, as an
 * ended session's tree goes by {@link nothingButItsBranch}: on 30
 * November 205 of 486 trees unused a day were kept for that first,
 * and the owner of 178 of them, asked, let every one go. Only from a
 * checkout with no origin, though: a carry reads a session's trees and
 * nothing the sweep kept of them, so one taken from a checkout it could
 * clone would arrive without that head, while one with no origin it
 * refuses to carry anyway, as 195 of the 205 had. An ignored folder
 * is build output made again, but an ignored file may be a `.env` or
 * notes nobody pushed. Not one git refuses to remove. The status, read
 * last as the dearest, takes no optional locks.
 */
export async function nothingOnlyHere(
	exec: Exec,
	path: string,
): Promise<
	| { branch: string; commit: string; remote?: string; copies?: string[] }
	| undefined
> {
	const git = (...args: string[]) =>
		exec("git", ["-C", path, "--no-optional-locks", ...args]);
	const head = await headBranch(git);
	if (head === undefined) return undefined;
	const kept = await nothingButItsBranch(exec, path);
	if (kept?.branch !== head.branch || kept.commit !== head.commit) {
		return undefined;
	}
	const remote = await remoteHolding(git, head.commit, head.branch);
	if (remote !== undefined) return { ...kept, remote };
	return (await noOrigin(git)) ? kept : undefined;
}

/**
 * Whether a worktree still holds nothing found only there, on the branch
 * and head it was judged at, read again under its record's lock just
 * before it goes. For its head it reads only the remote branch it was
 * judged to be on, or that its checkout still has no origin: the search
 * of every remote branch that judged it, tens of megabytes on a big
 * checkout, would outlast the lock's 30 s under load, and a session
 * asking for its tree would take the lock over while the sweep went on
 * to move it. For the same reason it matches no old copy's change
 * again: its reflog may hold no commit alone but those judged. The
 * reflog and status reads of {@link nothingButItsBranch} still run
 * under the lock, as they did before; the ended path reads them before
 * it instead.
 */
export async function stillNothingOnlyHere(
	exec: Exec,
	path: string,
	judged: {
		branch: string;
		commit: string;
		remote?: string;
		copies?: readonly string[];
	},
): Promise<boolean> {
	const git = (...args: string[]) =>
		exec("git", ["-C", path, "--no-optional-locks", ...args]);
	const head = await headBranch(git);
	if (head?.branch !== judged.branch || head.commit !== judged.commit) {
		return false;
	}
	const kept = await nothingButItsBranch(exec, path, judged.copies ?? []);
	if (kept?.branch !== judged.branch || kept.commit !== judged.commit) {
		return false;
	}
	if (judged.remote === undefined) return noOrigin(git);
	const held = await git(
		"merge-base",
		"--is-ancestor",
		judged.commit,
		`refs/remotes/${judged.remote}`,
	);
	return held.code === 0;
}

/**
 * Whether a worktree's checkout has no remote called origin, read as a
 * list of its remotes that git gave whole and that names none: a spawn
 * that fails settles as exit 1, as an unset config key does, so only a
 * positive answer lets its tree go.
 */
async function noOrigin(
	git: (...args: string[]) => Promise<{ code: number; stdout: string }>,
): Promise<boolean> {
	const remotes = await git("remote");
	return (
		remotes.code === 0 &&
		!remotes.stdout.split("\n").some((name) => name.trim() === "origin")
	);
}

/** The branch a worktree's HEAD names, in full, and its commit. */
async function headBranch(
	git: (...args: string[]) => Promise<{ code: number; stdout: string }>,
): Promise<{ branch: string; commit: string } | undefined> {
	// The full ref, since a tag of the same name makes git shorten the
	// branch to `heads/<name>`.
	const branch = await git("symbolic-ref", "--quiet", "HEAD");
	const head = await git("rev-parse", "HEAD");
	const ref = branch.stdout.trim();
	if (branch.code !== 0 || head.code !== 0 || !ref.startsWith("refs/heads/")) {
		return undefined;
	}
	return {
		branch: ref.slice("refs/heads/".length),
		commit: head.stdout.trim(),
	};
}

/**
 * The branch and head of a worktree whose branch, which stays in the
 * checkout, holds all it has: everything {@link nothingOnlyHere} asks
 * but a remote holding the head. A tree on a branch no remote holds may
 * go by this, as the branch keeps its commits. With them come the old
 * copies its reflog alone holds, each matched by its change on the
 * branch; given those `copies` as judged before, it matches none again.
 */
export async function nothingButItsBranch(
	exec: Exec,
	path: string,
	copies?: readonly string[],
): Promise<{ branch: string; commit: string; copies?: string[] } | undefined> {
	const git = (...args: string[]) =>
		exec("git", ["-C", path, "--no-optional-locks", ...args]);
	const head = await headBranch(git);
	if (head === undefined) return undefined;
	const { branch: name, commit } = head;
	// The stash is the repository's, shared by every tree; git names the
	// branch each entry was made on in its message.
	const stashes = await git("stash", "list", "--format=%gs");
	if (
		stashes.code !== 0 ||
		stashes.stdout
			.split("\n")
			.some((line) => /^(?:WIP on|On) (.+?):/.exec(line)?.[1] === name)
	) {
		return undefined;
	}
	const own = await git("rev-parse", "--absolute-git-dir");
	if (
		own.code !== 0 ||
		existsSync(join(own.stdout.trim(), "locked")) ||
		existsSync(join(path, ".gitmodules"))
	) {
		return undefined;
	}
	const alone = await reflogHeldElsewhere(git, name, copies);
	if (alone === undefined) return undefined;
	// A file marked assume-unchanged or skip-worktree hides its edits from
	// the status, so one marked keeps the tree.
	const marked = await git("ls-files", "-v");
	if (
		marked.code !== 0 ||
		marked.stdout.split("\n").some((line) => /^(?:[a-z]|S) /.test(line))
	) {
		return undefined;
	}
	const status = await git(
		"status",
		"--porcelain=v1",
		"--untracked-files=all",
		"--ignored=matching",
	);
	if (
		status.code !== 0 ||
		status.stdout
			.split("\n")
			.some((line) => line !== "" && !madeAgain(path, line))
	) {
		return undefined;
	}
	return alone.length > 0
		? { branch: name, commit, copies: alone }
		: { branch: name, commit };
}

/**
 * A remote-tracking branch holding `commit`, its own branch `name` on
 * some remote first, as the place to find it. Only when none of those
 * holds it are every remote's branches asked, since that walk reads far
 * more: on 27 November it read 59 to 75 MB from the disk for one tree
 * of a repository with 7,196 remote branches, where asking its own read
 * at most 4 MB. A remote's HEAD, which git shortens to the remote's
 * bare name, only repeats its default branch, so it is never named.
 */
async function remoteHolding(
	git: (...args: string[]) => Promise<{ code: number; stdout: string }>,
	commit: string,
	name: string,
): Promise<string | undefined> {
	for (const among of [`refs/remotes/*/${name}`, "refs/remotes"]) {
		const holding = await git(
			"for-each-ref",
			`--contains=${commit}`,
			"--format=%(refname:short)",
			among,
		);
		if (holding.code !== 0) return undefined;
		const found = holding.stdout
			.split("\n")
			.map((line) => line.trim())
			.find((line) => line.includes("/") && !line.endsWith("/HEAD"));
		if (found !== undefined) return found;
	}
	return undefined;
}

/**
 * The folders builds and tools make again, by name: a repository's own
 * `.gitignore` decides what's ignored, and ignores work as readily, as
 * this one's `.worktrees/` and `.pi/` do.
 */
const MADE_AGAIN = new Set([
	"node_modules",
	"target",
	".direnv",
	"dist",
	"build",
	"coverage",
	"__pycache__",
	".pytest_cache",
	".mypy_cache",
	".ruff_cache",
	".turbo",
	".next",
	".parcel-cache",
	".gradle",
	".venv",
]);

/**
 * Whether a line of `git status --ignored=matching` names what a build
 * makes again: an ignored folder {@link MADE_AGAIN} names, as
 * `node_modules/` or `target/`, or an ignored link, as Nix's `result`.
 * Anything else, a change, an untracked file, an ignored plain file or
 * an ignored folder of any other name, is work found only there.
 */
function madeAgain(tree: string, line: string): boolean {
	const ignored = /^!! (.+)$/.exec(line)?.[1];
	if (ignored === undefined) return false;
	if (ignored.endsWith("/")) {
		return MADE_AGAIN.has(basename(ignored.slice(0, -1)));
	}
	try {
		return lstatSync(join(tree, ignored)).isSymbolicLink();
	} catch {
		// Gone, or a name git quoted: kept, as nothing says it can be made.
		return false;
	}
}

/**
 * The most commits a worktree's HEAD reflog is judged by; one that has
 * been at more is kept rather than read further.
 */
const REFLOG_MOST = 2000;

/**
 * The most commits a worktree's HEAD reflog alone may hold for each to
 * be matched by its patch; a tree with more is kept rather than read
 * further, each costing a `git cherry`.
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
 * What `git log -p` is asked for, so a change reads the same whatever
 * the person's settings: no colour, no outside diff or text
 * conversion, no renames, and a binary change written out whole rather
 * than as "Binary files differ". Each commit opens with a NUL and its
 * hash.
 */
const CHANGES = [
	"-p",
	"--no-color",
	"--no-ext-diff",
	"--no-textconv",
	"--no-renames",
	"--binary",
	"--format=%x00%H",
];

/**
 * The commits a worktree's HEAD has been at that no branch or
 * remote-tracking branch holds, each the old copy of a commit its own
 * branch holds, so nothing goes with its reflog; undefined when one
 * isn't, or can't be shown to be. A rebase or an amend leaves the commit
 * it replaced in the reflog alone: on 30 November, of 179 idle worktrees
 * kept only for that, 60 had each such commit's change on their branch.
 * A change counts as held only when a commit on the branch makes the
 * same one, byte for byte, but for where in its files it falls, so such
 * a copy loses only its message and parent; one that makes no change,
 * a merge among them, keeps the tree. Given `judged`, the copies matched
 * before its record's lock, it matches nothing again: under the lock,
 * whose 30 s a branch read whole could outlast, the tree must hold no
 * other, and its HEAD, so its branch, stands where it was judged.
 */
async function reflogHeldElsewhere(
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
	const own = await git("log", "--no-walk=unsorted", ...CHANGES, ...commits);
	const side = await git(
		"log",
		"--no-merges",
		`--max-count=${BRANCH_SIDE_MOST}`,
		...CHANGES,
		`refs/heads/${branch}`,
		"--not",
		...commits,
	);
	if (own.code !== 0 || side.code !== 0) return undefined;
	const made = changesOf(own.stdout);
	const held = new Set(changesOf(side.stdout).values());
	return commits.every((commit) => {
		const change = made.get(commit);
		return change !== undefined && held.has(change);
	})
		? commits
		: undefined;
}

/**
 * Each commit's change in a `git log` given {@link CHANGES}, by its
 * hash, with what a rebase alone moves taken out: the index lines'
 * blob names and the hunks' line numbers. A commit that changes
 * nothing, as an empty one or a merge, has none.
 */
function changesOf(log: string): Map<string, string> {
	const changes = new Map<string, string>();
	for (const entry of log.split("\0").slice(1)) {
		const [hash = "", ...lines] = entry.split("\n");
		const change = lines
			.filter((line) => !line.startsWith("index "))
			.map((line) => line.replace(/^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/, "@@"))
			.join("\n")
			.trim();
		if (change !== "") changes.set(hash.trim(), change);
	}
	return changes;
}

/**
 * Whether a snapshot is as it was cut: no change, staged or not, no
 * untracked file, and its HEAD at its pin with a reflog naming nothing
 * else, since a commit made there and left is held by that reflog alone.
 * Not one git refuses to remove: locked, or holding submodules. The
 * status, read last as the dearest, takes no optional locks, so it
 * leaves the index as it was rather than marking the tree used.
 */
async function untouched(
	exec: Exec,
	path: string,
	commit: string,
): Promise<boolean> {
	const git = (...args: string[]) =>
		exec("git", ["-C", path, "--no-optional-locks", ...args]);
	const head = await git("rev-parse", "HEAD");
	if (head.code !== 0 || head.stdout.trim() !== commit) return false;
	const reflog = await git("reflog", "--format=%H", "HEAD");
	const been = reflog.stdout.split("\n").filter((line) => line !== "");
	if (
		reflog.code !== 0 ||
		been.length === 0 ||
		been.some((line) => line !== commit)
	) {
		return false;
	}
	const own = await git("rev-parse", "--absolute-git-dir");
	if (
		own.code !== 0 ||
		existsSync(join(own.stdout.trim(), "locked")) ||
		existsSync(join(path, ".gitmodules"))
	) {
		return false;
	}
	const status = await git("status", "--porcelain=v1", "--untracked-files=all");
	return status.code === 0 && status.stdout.trim() === "";
}

/** The main checkout of the repository a tree was cut from, when git can say. */
export async function mainCheckoutOf(
	exec: Exec,
	path: string,
): Promise<string | undefined> {
	const found = await checkoutOf(exec, path);
	return "main" in found ? found.main : undefined;
}

/**
 * The main checkout of the repository a tree was cut from, or why git
 * couldn't say: pi refused to run git there, as it does in a tree whose
 * repository the fence doesn't guard, or git ran and failed.
 */
export async function checkoutOf(
	exec: Exec,
	path: string,
): Promise<{ main: string } | { unread: "refused" | "failed" }> {
	const common = await exec("git", [
		"-C",
		path,
		"rev-parse",
		"--path-format=absolute",
		"--git-common-dir",
	]);
	if (common.code === GIT_REFUSED) return { unread: "refused" };
	if (common.code !== 0) return { unread: "failed" };
	const dir = common.stdout.trim();
	return { main: basename(dir) === ".git" ? dirname(dir) : dir };
}
