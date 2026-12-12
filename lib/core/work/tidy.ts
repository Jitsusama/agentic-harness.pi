/**
 * What is safe to remove once work has landed.
 *
 * Cleaning up after a merge is done by hand today, and the cost of not
 * doing it is quiet: stale locals and tracking refs pile up until a
 * branch listing stops being readable. The cost of doing it carelessly
 * is not quiet at all, so nothing here removes anything. It decides
 * what could go and, for everything it will not touch, says why.
 *
 * It has to be a decision rather than a command because landing is not
 * an instant. A change handed to a merge queue is merged later, from
 * somewhere else, so the moment a caller asks to merge is exactly the
 * moment nothing is cleanable yet.
 */

/**
 * Why a tree its quest claims is kept for what only it and its
 * checkout hold: a commit it sits at on no branch, one its history
 * holds, or its branch, each on no remote. A sweep puts the work of
 * such a tree aside once its claim is spent (sweep.ts).
 */
export const CLAIMED_UNHELD_COMMIT =
	"its quest claims it, and no remote holds the commit it sits at";
export const CLAIMED_UNHELD_HISTORY =
	"its quest claims it, and its history holds a commit no remote holds";
export const CLAIMED_UNHELD_BRANCH =
	"its quest claims it, and no remote holds its branch";

/**
 * Why a claimed tree a stash was made on is kept, whatever else it
 * holds: a stash lives in no tree, so nothing put aside would hold it,
 * and a sweep keeps such a tree though its claim is spent (sweep.ts).
 */
export const CLAIMED_STASHED =
	"its quest claims it and a stash was made on it, which exists nowhere else";

/**
 * Why a tree nobody asked is kept: nothing said it is clean. Its
 * caller's time for asking ran out before its turn.
 */
export const KEPT_UNASKED =
	"it wasn't asked whether it has uncommitted changes, the time for asking having run out before its turn, so ask again";

/** Why a tree holding a change git knows of, or a file it doesn't, is kept. */
export const KEPT_UNCOMMITTED =
	"it has uncommitted changes, which exist nowhere else";

/**
 * Why a clean, detached tree at a commit nothing else holds is kept. A
 * keep that lasts until the tree itself moves: no passing of time
 * lifts it, and nothing outside the tree but a ref coming to hold its
 * commit, so a sweep that remembers one need not ask the tree its
 * status again until it moves or trunk holds its head
 * (`sweep-idle-kept.ts`). A tree kept for its changes lasts as long
 * and is not remembered that way: a runner's memory of statuses
 * already answers it without git, where a stamp is five reads.
 */
export const KEPT_UNHELD_COMMIT =
	"nothing holds it, but no branch or tag holds the commit it sits at, so the tree may be all that keeps that commit";

/** One worktree, as git describes it. */
export interface WorktreeOnDisk {
	path: string;
	/** The branch checked out there, when one is. */
	branch?: string;
	/** The commit it sits at, when git said. */
	commit?: string;
	/** Whether it holds changes that are not committed anywhere. */
	dirty?: boolean;
	/** Whether git failed to say, or ran out of time saying, if it is dirty. */
	unread?: boolean;
	/** Whether it was never asked, its caller's time for asking having run out. */
	unasked?: boolean;
	/** Whether trunk already contains that branch's commits. */
	mergedIntoTrunk?: boolean;
	/**
	 * For a tree with no branch, whether a branch or tag already holds
	 * the commit it sits at.
	 *
	 * A snapshot is cut detached at a commit to read it, so it has no
	 * branch for trunk to contain and would otherwise be kept for ever.
	 * When some ref holds its commit, removing the tree loses nothing.
	 */
	commitKept?: boolean;
	/**
	 * For a tree with no branch, or on a branch trunk doesn't contain,
	 * whether a remote-tracking branch holds the commit it sits at, as
	 * one a squash merge landed still does.
	 */
	pushed?: boolean;
	/**
	 * Whether a stash in its repository was made on its branch or at the
	 * commit it sits at. Stashes live in no tree, so this is never dirt;
	 * only a quest's claim asks it.
	 */
	stashed?: boolean;
	/**
	 * For a tree with no branch, whether its own HEAD's history names a
	 * commit no remote holds, as one a session made and then moved off
	 * does, which goes with the tree's reflog. Only a quest's claim asks
	 * it, and a history that can't be read says yes.
	 */
	leftUnpushed?: boolean;
}

/** What is known when asking which trees were left behind. */
export interface OrphanAsk {
	/** The checkout the worktrees hang off, which is never an orphan. */
	mainPath: string;
	/** Every worktree git knows about, the main checkout included. */
	worktrees: WorktreeOnDisk[];
	/**
	 * Paths the broker still remembers holding.
	 *
	 * Must be comparable with the worktree paths above, which means the
	 * caller resolves both through the same lens before asking. The two
	 * arrive from different places, git and the broker's own record, and
	 * git reports a path with every symlink resolved: on macOS a tree
	 * under the system temp comes back as `/private/var/...` where the
	 * broker wrote `/var/...`. Compared raw, a tree somebody is actively
	 * holding reads as abandoned, which is the one wrong answer here
	 * that costs work.
	 */
	remembered: readonly string[];
	/**
	 * Those whose record says nothing about who cut them.
	 *
	 * Every record written before the broker stamped an owner is one of
	 * these, and there is no sound way to attribute one after the fact.
	 * The obvious rules all fail. The machine has not rebooted since
	 * they were written, so nothing can be ruled out that way, and any
	 * age threshold is a guess that takes a live session's tree the
	 * first time somebody leaves one open over a weekend.
	 *
	 * So they are neither held nor reclaimable: they are reported as a
	 * decision for a person, which is the honest answer and is also
	 * self-clearing, since a tree taken this way is gone and every tree
	 * cut from now on carries an owner.
	 */
	unattributed?: readonly string[];
	/**
	 * Paths a quest claims only while they are still work, comparable
	 * with the worktree paths as {@link remembered} is. Once nothing
	 * else holds one, reclaim's rules take it, but never while a stash
	 * was made on it, and a detached one only once a remote holds its
	 * commit: a quest's tree may hold work its session never pushed.
	 */
	spendable?: readonly string[];
	/**
	 * Those of {@link spendable} the machine's node counts as spent
	 * (node-frees.ts). Such a tree loses one keep and no other: being on
	 * a branch no remote holds, since what its branch alone doesn't hold
	 * is read again just before it goes. A stash made on it still keeps
	 * it, and so does a detached one's commit or history no remote holds:
	 * nothing reads those again, and its reflog goes with the tree.
	 */
	freed?: readonly string[];
	/**
	 * Whether a clean tree on a branch trunk doesn't hold has sat long
	 * enough to take, given its path, whether or not its remote holds the
	 * branch. Without it such a tree is a decision for a person, as before:
	 * `reclaim` asks one, and only the sweep, which runs with nobody
	 * watching, says how long is enough.
	 */
	settled?: (path: string) => boolean;
	/**
	 * Whether `settled` offers a tree on a branch no remote holds too; kept
	 * otherwise, as before. Only for a runner that paces its removals and
	 * reads each such tree's branch before it takes it.
	 */
	unpushedToo?: true;
	/**
	 * Whether a detached tree is a snapshot the broker cut that still sits
	 * at the commit it was cut at and never left it, given its path and the
	 * commit it sits at. Such a
	 * tree was cut to read a commit somebody fetched, so once it is clean
	 * it holds nothing of its own, even when no ref holds that commit any
	 * more, as a branch pushed again over it leaves it. Without it such a
	 * tree is kept unless a ref holds its commit: only the sweep, which
	 * reads the broker's records, can say what a tree was cut at.
	 */
	stillPinned?: (path: string, commit: string) => boolean;
	/**
	 * The pull request a forge merged with this commit as its head, given
	 * the commit a clean tree on a branch sits at. Such a tree holds what
	 * was merged, though a squash merge left trunk without its commits and
	 * the forge then deleted its branch. Without it such a tree is a
	 * decision for a person, as before.
	 */
	landed?: (commit: string) => number | undefined;
}

/** A tree nothing claims any more, and what was in it. */
export interface Reclaimable {
	path: string;
	branch?: string;
	/** Set when only its remote, not trunk, holds the branch's commits. */
	pushed?: boolean;
	/** Set when only its branch, in the checkout, holds its commits. */
	unpushed?: true;
	/** The pull request merged at its HEAD, when trunk didn't hold it. */
	landed?: number;
	/** The commit it sat at when it was found merged there. */
	commit?: string;
	/**
	 * The commit a snapshot still sits at, the one it was cut at, where
	 * no branch or tag holds it: what goes with the tree, knowingly.
	 */
	atPin?: string;
}

/** A tree being left alone, and the reason. */
export interface Retained {
	path: string;
	why: string;
	/** Set when this is a judgement call rather than a refusal. */
	decide?: boolean;
}

/** What reclaiming would do, and what it would decline to do. */
export interface OrphanPlan {
	reclaimable: Reclaimable[];
	retained: Retained[];
}

/**
 * Which trees have been left behind, without reclaiming any of them.
 *
 * A worktree outlives the process that cut it, which is the point of
 * one, and it also outlives a process that was killed before it could
 * put the tree back. Nothing then owns it: the broker's memory has no
 * record, so every verb answers "no held tree", while git still tracks
 * it and the disk still carries it. Fifteen accumulated in one repo
 * over four months, all of them from an extension that no longer
 * exists, which is what this looks like when nobody is watching.
 *
 * The order of the questions is the safety, as with {@link tidyPlan}.
 * The checkout itself and anything still claimed are excluded
 * before merge state is considered, so no confusion further down can
 * propose removing either.
 */
export function orphanedTrees(ask: OrphanAsk): OrphanPlan {
	const held = new Set(ask.remembered);
	const unattributed = new Set(ask.unattributed ?? []);
	const spendable = new Set(ask.spendable ?? []);
	const freed = new Set(ask.freed ?? []);
	const reclaimable: Reclaimable[] = [];
	const retained: Retained[] = [];

	for (const tree of ask.worktrees) {
		const keep = (why: string, decide?: boolean): void => {
			retained.push({ path: tree.path, why, ...(decide ? { decide } : {}) });
		};

		if (tree.path === ask.mainPath) {
			keep("it is the checkout the others hang off");
			continue;
		}
		if (held.has(tree.path)) {
			// Not an orphan at all, and saying so matters: giving it back
			// goes through whatever cut it, which knows things about taking
			// a tree down that this does not. Deliberately vague about who
			// holds it, because the broker is not the only one that can: a
			// quest holds trees against a piece of work and answers the
			// same question. Naming the broker would be wrong for those.
			keep(
				"something still holds it, so give it back rather than reclaiming it",
			);
			continue;
		}
		if (tree.dirty) {
			// A refusal, not a decision. An uncommitted change exists in
			// exactly one place and removing the tree ends it.
			keep(KEPT_UNCOMMITTED);
			continue;
		}
		if (tree.unread) {
			// Beside the dirty check and for its reason: a tree git could not
			// read may hold the only copy of some work. Asking again on a
			// quieter machine is what settles it.
			keep(
				"git didn't say in time whether it has uncommitted changes, so ask again once the machine is quieter",
			);
			continue;
		}
		if (tree.unasked) {
			// Beside the unread check and for its reason.
			keep(KEPT_UNASKED);
			continue;
		}
		const claimed = spendable.has(tree.path);
		if (claimed && tree.stashed) {
			// Beside the dirty check and for its reason, though a stash lives
			// in no tree: its quest may come back for it, and here it shows.
			keep(CLAIMED_STASHED);
			continue;
		}
		if (unattributed.has(tree.path)) {
			// Third, and each step of the order is a safety. Above a claim
			// it downgraded somebody saying they want this now to nobody
			// can say, which put a freshly claimed tree into the list a
			// person is invited to clear. Above the dirty check it offered
			// up a tree holding uncommitted work as a judgement call, and
			// that work exists in exactly one place.
			//
			// Everything left here is unclaimed and committed, so the only
			// thing missing is who wanted it.
			keep(
				"nothing recorded who cut it, so nothing can say whether a running session still wants it",
				true,
			);
			continue;
		}
		if (tree.mergedIntoTrunk) {
			reclaimable.push({
				path: tree.path,
				...(tree.branch ? { branch: tree.branch } : {}),
			});
			continue;
		}
		if (tree.branch === undefined) {
			// Detached, which is how a snapshot is cut. Clean, so all it holds
			// is its commit, and a ref holding that commit is enough to say
			// nothing goes with the tree. Kept for ever without this: one
			// repository had 172 such trees, every one clean and still at the
			// commit it was pinned at.
			// A snapshot still at its pin goes too: on 18 November one machine
			// kept 336 such trees, most at a pull request's head from before a
			// rebase, whose work trunk holds under other commits. Two things
			// go with one, knowingly. A local commit it was cut at that no ref
			// holds any more is left to the main checkout's reflog, as an
			// amended commit is. Files the commit under review tells git to
			// ignore are taken like build output, as only a reader wrote them.
			// A quest's tree may sit at a commit its session made and never
			// pushed, which a local ref or the pin alone would let go.
			if (claimed && !tree.pushed) {
				keep(CLAIMED_UNHELD_COMMIT);
			} else if (claimed && tree.leftUnpushed) {
				keep(CLAIMED_UNHELD_HISTORY);
			} else if (tree.commitKept) {
				reclaimable.push({ path: tree.path });
			} else if (
				tree.commit !== undefined &&
				ask.stillPinned?.(tree.path, tree.commit)
			) {
				reclaimable.push({ path: tree.path, atPin: tree.commit });
			} else {
				keep(KEPT_UNHELD_COMMIT, true);
			}
			continue;
		}
		// Merged at exactly its HEAD, so nothing past what was reviewed and
		// merged is in it, and its branch stays to recut it at. On 25
		// November one machine kept 169 trees whose branches trunk didn't
		// contain, and 448 worktrees sat at a merged pull request's head.
		const landed =
			tree.commit === undefined ? undefined : ask.landed?.(tree.commit);
		if (landed !== undefined) {
			reclaimable.push({
				path: tree.path,
				branch: tree.branch,
				landed,
				...(tree.commit === undefined ? {} : { commit: tree.commit }),
			});
			continue;
		}
		// On its remote, the branch's commits are kept twice over, there and
		// by the branch itself, which no removal deletes. A tree nobody has
		// touched in a while holds nothing more than ignored build output.
		if (tree.pushed && ask.settled?.(tree.path)) {
			reclaimable.push({ path: tree.path, branch: tree.branch, pushed: true });
			continue;
		}
		// A quest's tree may hold work its session never pushed, and its
		// session may come back to it there, as a detached one's may.
		if (claimed && !tree.pushed && !freed.has(tree.path)) {
			// Unnamed, so a sweep's keptFor counts these as one reason.
			keep(CLAIMED_UNHELD_BRANCH);
			continue;
		}
		// Off its remote, the branch's commits are still kept by the branch,
		// which no removal deletes, as merged-branch.ts drops only one trunk
		// holds. The tree is not the copy of that work while its branch holds
		// all it has, which the paced sweep reads just before it takes the
		// tree: no ignored or hidden file, no stash on its branch, and no
		// commit its HEAD stood at that no branch or remote holds. On 29
		// November each sweep kept 176 such trees, many weeks old.
		if (ask.unpushedToo && ask.settled?.(tree.path)) {
			reclaimable.push({
				path: tree.path,
				branch: tree.branch,
				unpushed: true,
			});
			continue;
		}
		// The same ambiguity a branch has, for the same reason, and named
		// the same way rather than guessed at.
		keep(
			`nothing holds it, but ${tree.branch ?? "its branch"} is not contained in trunk, so it is either a squash merge or the only copy of that work`,
			true,
		);
	}

	return { reclaimable, retained };
}

/** One local branch, as git describes it. */
export interface LocalBranch {
	name: string;
	/** Whether trunk already contains this branch's commits. */
	mergedIntoTrunk: boolean;
	/** The upstream it tracks, when it tracks one. */
	tracking?: string;
	/** Whether that upstream has gone from the remote. */
	remoteGone?: boolean;
}

/** What the working layer knows when it is asked to tidy up. */
export interface TidyAsk {
	trunk: string;
	/** The branch currently checked out in the tree. */
	current: string;
	branches: LocalBranch[];
	/** Branches the stack is tracking, which must be forgotten too. */
	tracked?: string[];
}

/** A branch that can go, and what else goes with it. */
export interface Removable {
	branch: string;
	/** Whether the stack still lists it, so it needs untracking too. */
	alsoUntrack: boolean;
}

/** A branch being left alone, and the reason. */
export interface Kept {
	branch: string;
	why: string;
	/**
	 * Whether this is a judgement call rather than a refusal.
	 *
	 * Set when the work looks landed but git cannot prove it, which is
	 * what a squash merge produces and the one case where a person has
	 * to decide. Everything else here is simply not ready to go.
	 */
	decide?: boolean;
}

/** What tidying up would do, and what it would decline to do. */
export interface TidyPlan {
	removable: Removable[];
	keeping: Kept[];
	/** Whether any tracking ref points at a branch the remote dropped. */
	prunable: boolean;
}

/**
 * Work out what has been spent, without spending anything.
 *
 * The order of the questions is the safety. Trunk and the checked-out
 * branch are excluded before merge state is considered at all, so no
 * amount of confusion further down can propose deleting either.
 */
export function tidyPlan(ask: TidyAsk): TidyPlan {
	const tracked = new Set(ask.tracked ?? []);
	const removable: Removable[] = [];
	const keeping: Kept[] = [];

	for (const branch of ask.branches) {
		const kept = (why: string, decide?: boolean): void => {
			keeping.push({ branch: branch.name, why, ...(decide ? { decide } : {}) });
		};

		if (branch.name === ask.trunk) {
			kept("it is the trunk");
			continue;
		}
		if (branch.name === ask.current) {
			// Git refuses this anyway, and hearing why from here beats
			// hearing it from a command that has already deleted three
			// other branches and then stopped.
			kept("it is checked out here, so move off it first");
			continue;
		}
		if (branch.mergedIntoTrunk) {
			removable.push({
				branch: branch.name,
				alsoUntrack: tracked.has(branch.name),
			});
			continue;
		}
		if (branch.remoteGone) {
			// The case worth slowing down for. A squash merge lands the
			// work as a new commit, so the branch is not an ancestor of
			// trunk and git will not call it merged, while the remote
			// branch is gone because the merge deleted it. It looks
			// exactly like a branch somebody deleted out from under
			// unmerged work, and only a person can tell the two apart.
			kept(
				`its upstream ${branch.tracking ?? "branch"} is gone but ${ask.trunk} does not contain it, which is what a squash merge looks like and also what losing work looks like`,
				true,
			);
			continue;
		}
		kept(`${ask.trunk} does not contain it yet`);
	}

	return {
		removable,
		keeping,
		prunable: ask.branches.some((branch) => branch.remoteGone === true),
	};
}
