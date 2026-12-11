/**
 * Taking back the trees whose sessions have all ended, without asking.
 *
 * `reclaim` takes back what nothing owns, but only when somebody runs
 * it in the right checkout, and nobody does: on 26 October one machine
 * held 185 git worktrees whose every recorded session had ended, 48 of
 * them (5.6 GiB) ones reclaim would have taken. A tree's owner ending
 * is the moment it is spent, so this runs reclaim's own rules over
 * every repository the broker has cut in, for the trees whose records
 * say every holder has gone.
 *
 * It is narrower than reclaim on purpose. A worktree the broker has no
 * record of may be anybody's, and a record that names nobody can't say
 * it is spent, so neither is touched. A tree's branch stays, so cutting
 * the tree again at the same branch puts a session back where it left
 * off, unless origin's trunk holds every commit on it: then there is
 * nothing to come back to, and it goes with its config section, as it
 * does when a tree is released (`merged-branch.ts`).
 *
 * A branch whose tree went before its pull request merged is left by
 * that, so each checkout the records name is also searched for
 * branches trunk holds that nobody has moved for
 * {@link PUSHED_SETTLE_MS}, which go the same way (`sweep-branches.ts`).
 *
 * A session can take a spent tree up again at any moment, so the last
 * look happens under the record's own lock, where that session writes
 * its claim. The lock is meant for milliseconds, so under it the tree
 * is only moved aside and its record forgotten; the removal, which for
 * a tree with a build in it takes seconds, runs after. A session that
 * then asks for the tree finds no record and no folder, and cuts afresh.
 *
 * A tree another provider cut, such as a World dev tree, goes through
 * that provider, and only once it says nothing would be lost. One whose
 * clone was deleted keeps only its folder, which goes as it is
 * (`sweep-orphan.ts`). One sweep runs at a time (`sweep-lock.ts`).
 *
 * A snapshot a live session holds goes too, once nothing has used it
 * for hours and it is as it was cut (`sweep-idle.ts`): a session asking
 * for it again gets it cut afresh.
 *
 * Every tree it keeps, held or not, gives up its dev shell's Nix roots
 * once nobody has entered it for a while (`dev-shell-roots.ts`): they
 * are a cache direnv rebuilds on the next entry, and left alone they
 * keep their store paths from the collector for as long as the tree
 * stands.
 *
 * Long because the steps left here share one lock, one reading of the
 * records and one outcome: each step that stands alone already lives
 * beside it, and splitting the rest would pass all three through every
 * call.
 */

import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Exec } from "../exec/index.ts";
import { isLockHeld } from "../internal/file-lock.ts";
import { type ProcessFacts, systemFacts } from "../process/index.ts";
import type { HeldTree, TreeProvider } from "./broker.ts";
import { dropIdleDevShellRoots } from "./dev-shell-roots.ts";
import { createGitHistory } from "./history.ts";
import {
	headStillSince,
	inUseWithNode,
	resolvedPath as resolved,
	treeStillSince,
	treesInUseHere,
	type UseSigns,
} from "./in-use.ts";
import {
	carriesMark,
	type GoingEnd,
	RecordsUnreadable,
	type Reopened,
	type TreeMemory,
} from "./memory.ts";
import { dropMergedBranch, type WentBranch } from "./merged-branch.ts";
import { judgedByNode, NO_NODE_FREES, unsaidByNodes } from "./node-frees.ts";
import { blindSaid, type NodeTally } from "./node-stands.ts";
import {
	bringHome,
	CAME_HOME,
	clearGoing,
	noteGoing,
} from "./sweep-aside-going.ts";
import { dropSettledBranches } from "./sweep-branches.ts";
import {
	checkoutOf,
	eachIdleSnapshot,
	eachIdleWorktree,
	IDLE_TAKES_PER_SWEEP,
	type IdleChoice,
	type IdleSnapshot,
	type IdleWorktree,
	lastUsed,
	mainCheckoutOf,
	nothingButItsBranch,
	stillNothingOnlyHere,
} from "./sweep-idle.ts";
import {
	ENDED_KEPT,
	IDLE_KEPT,
	type IdleVerdicts,
	idleVerdictsAt,
	unanswered,
} from "./sweep-idle-kept.ts";
import {
	eachIdleProvided,
	type IdleProvided,
	PROVIDED_KEPT,
} from "./sweep-idle-provided.ts";
import {
	branchesKeptFor,
	KEPT_BRANCHES,
	keepBranch,
} from "./sweep-kept-branches.ts";
import { lightReads, type Walked, whyTooHeavy } from "./sweep-light.ts";
import {
	type HeldSweepLock,
	type LockFresh,
	type RemovalLock,
	sweepLock,
} from "./sweep-lock.ts";
import {
	finishStoppedRemovals,
	goneGitDir,
	standingRepository,
	takeOrphan,
} from "./sweep-orphan.ts";
import { putAside } from "./sweep-put-aside.ts";
import type { GitRefusal } from "./sweep-refused.ts";
import { markEnded, restingSince, STOOD_DOWN_REST_MS } from "./sweep-rest.ts";
import {
	keptBeforeOrAsked,
	OTHERS_KEPT,
	SLOW_KEEP_LASTS_MS,
	type SlowKeeps,
} from "./sweep-slow-keeps.ts";
import {
	type MovedAside,
	moveAside,
	putBack,
	removeAside,
	whyGitKeeps,
} from "./sweep-take.ts";
import {
	ENDED_JUDGED,
	leadingShare,
	OTHERS_JUDGED,
	rememberLed,
	SHARE_LED,
	type Share,
	turnsAt,
} from "./sweep-turns.ts";
import {
	CLAIM_SPENT_BY_NODE,
	ENDED_AT_HELD_COMMIT,
	ENDED_AT_PIN,
	ENDED_CLAIM_PUT_ASIDE,
	ENDED_ON_BRANCH,
	ENDED_PUT_ASIDE,
	endedByProvider,
	stoppedRemoval,
} from "./sweep-why.ts";
import {
	CLAIMED_STASHED,
	CLAIMED_UNHELD_BRANCH,
	CLAIMED_UNHELD_COMMIT,
	CLAIMED_UNHELD_HISTORY,
	KEPT_UNCOMMITTED,
	KEPT_UNHELD_COMMIT,
	orphanedTrees,
} from "./tidy.ts";
import { pinnedCommit } from "./tree.ts";
import { saysTreeStands } from "./tree-ended.ts";
import { asideWereItSpent, countedHere, talliedHere } from "./unknown-here.ts";

/** The provider a git worktree's record names. */
const GIT_WORKTREE = "git-worktree";

/**
 * How long a tree whose branch trunk doesn't contain, but its remote
 * does, sits with its HEAD still before the sweep takes it. A day, so a
 * session that ended mid-review, or one about to be reopened after a
 * restart, comes back to its tree; past that, a recut at the same
 * branch costs seconds, against the disk the trees held: 48 GiB on one
 * machine on 11 November, with 23% of its disk free.
 */
export const PUSHED_SETTLE_MS = 24 * 60 * 60 * 1000;

/**
 * How many trees a sweep asks git's status of at once. On 25 November
 * eight at once, in core.nix's worktrees, stood seven deep waiting on
 * the disk while Joel's browser waited up to 11 s on the file system's
 * commits, and a sweep is never in a hurry.
 */
const SWEEP_STATUS_AT_ONCE = 1;

/**
 * How often at most a sweep writes the idle verdicts it is making: each
 * write is the whole file, a few hundred kilobytes once a thousand trees
 * are kept, so not once a tree; and a run stopped midway, by a switch or
 * its unit's clock, loses no more than this much of its judging.
 */
const VERDICTS_SAVED_EVERY_MS = 30 * 1000;

/**
 * How long a run's count by this machine's own signs is given: a
 * listing of the logs' folders and a walk of every process's files,
 * seconds on a healthy disk, and no more of a run's end than this on
 * one that isn't.
 */
const HERE_WITHIN_MS = 20 * 1000;

/**
 * Why an ended tree on a branch no remote holds is kept, judged now or
 * passed over at a stamp that reads as it did when it was.
 */
const UNPUSHED_KEPT =
	"no remote holds its branch, and git can't show its branch holds all it has";

/**
 * What follows a keep's reason where the tree's work was to be put
 * aside and couldn't be, before why not.
 */
const NOT_ASIDE = "; not put aside: ";

/** Why a run that paces no removals puts no tree's work aside. */
const ASIDE_UNPACED =
	"this sweep paces no removals, as one inside a session's host doesn't";

/**
 * Why not where a quest claims the tree, or did: one its node counts
 * spent is kept from going aside all the same.
 */
const ASIDE_CLAIMED = "a quest claimed it, so its work may be wanted still";

/**
 * The keeps a claim alone makes, of a tree holding no more than
 * commits no remote holds: once the claim is spent the tree's work
 * goes aside, as it does for a keep any ended tree may have.
 */
const CLAIM_KEEPS: ReadonlySet<string> = new Set([
	CLAIMED_UNHELD_BRANCH,
	CLAIMED_UNHELD_COMMIT,
	CLAIMED_UNHELD_HISTORY,
]);

/** Why not where nothing recorded the tree's cutting. */
const ASIDE_UNRECORDED =
	"nothing recorded its cutting, so it may be wanted still";

/** Why not where git didn't read a snapshot's reflog. */
const ASIDE_UNREAD =
	"git didn't read its reflog, so it may sit at its pin still";

/**
 * Why not where the tree's HEAD has not stood still a day, or its git
 * can't be found to say.
 */
const ASIDE_UNSETTLED = "its HEAD is not known to have stood still a day";

/**
 * `kept`, written only while `ours` says the sweep holds its lock, so a
 * sweep that lost it never writes over what the one holding it now
 * remembers; and as verdicts are made, at most every
 * {@link VERDICTS_SAVED_EVERY_MS} of `awake` time, so a run stopped
 * midway keeps what it judged. `stood` hears of each tree passed over.
 */
function savedWhileOurs(
	kept: IdleVerdicts,
	ours: () => boolean,
	awake: () => number,
	stood: () => void,
): IdleVerdicts {
	let savedAt = awake();
	const save = () => {
		if (!ours()) return;
		kept.save();
		savedAt = awake();
	};
	return {
		stamp: (path, usedAt) => kept.stamp(path, usedAt),
		stands: (path, stamp) => {
			const stands = kept.stands(path, stamp);
			if (stands) stood();
			return stands;
		},
		kept: (path, stamp, why) => {
			kept.kept(path, stamp, why);
			if (awake() - savedAt >= VERDICTS_SAVED_EVERY_MS) save();
		},
		whyKept: (path) => kept.whyKept(path),
		save,
	};
}

/** What a sweep needs. */
export interface SweepDeps extends UseSigns {
	exec: Exec;
	memory: TreeMemory;
	/**
	 * Paths something else says it wants, such as a quest's trees, held
	 * for good or only until spent, or how to ask for them, which may be
	 * waited on. Asked only once the sweep holds its lock and isn't
	 * resting, since asking can be dear: a quest answered by signing its
	 * whole tree on a host's shared thread, and sixty conversations'
	 * first sweeps asking at once held a host's thread past its watchdog
	 * on 18 November, though all but one of them then skipped.
	 */
	claims: SweepClaims | (() => SweepClaims | Promise<SweepClaims>);
	/** The file that keeps two sweeps from running at once. */
	lockPath: string;
	/**
	 * How often, and for how long, a running sweep touches its lock; every
	 * minute for five awake hours by default.
	 */
	lockFresh?: LockFresh;
	/**
	 * How long after any sweep on this machine ends before another runs,
	 * in milliseconds, told by a stamp beside the lock. Without it a sweep
	 * runs whenever the lock is free.
	 */
	restMs?: number;
	facts?: ProcessFacts;
	/**
	 * Whether a repository that is gone went with work that has finished,
	 * named by the git folder a tree's `.git` file points at, so a tree
	 * left from it may go too. Without it, every such tree is kept.
	 */
	wentWithFinishedWork?(gitDir: string): boolean;
	/**
	 * The providers loaded, for trees a provider other than git cut,
	 * which go through that provider's own release. Without it, or for a
	 * provider that can't say whether a tree is spent, every one is kept.
	 */
	providers?(): readonly TreeProvider[];
	/**
	 * How many snapshots a live session holds and nothing has used for
	 * hours one sweep may take; `IDLE_TAKES_PER_SWEEP` by default, which
	 * keeps a sweep on a host's thread short.
	 */
	idleTakes?: number;
	/**
	 * How long after it reaches those snapshots, in milliseconds of awake
	 * time, a sweep may go on judging them past the `IDLE_TAKES_PER_SWEEP`
	 * a host takes, so a loaded machine, where each is slow, gets fewer
	 * rather than a longer sweep; no limit by default. The ended trees
	 * judged before them, which can take most of an hour, don't count.
	 * It stops new judging only: a judgement or take begun runs to its
	 * end, each git call within its own limit, so the bound is soft by as
	 * long as one of those takes.
	 */
	idleWithinMs?: number;
	/**
	 * How long, in milliseconds of awake time from when it reaches them, a
	 * sweep judges the other providers' ended trees before the idle phase,
	 * judging the rest after it; none before it by default. Judged only
	 * after it, they got what the ended worktrees and the idle phase left:
	 * on 1 December the 03:15 run spent its 80 minutes on those and left
	 * 688 of them, most of them World's, unjudged, as the runs before had
	 * left 489 and 666. It stops new judging only, as under `idleWithinMs`.
	 */
	othersFirstWithinMs?: number;
	/**
	 * The moment on the `awake` clock past which the sweep takes nothing
	 * more of the ended worktrees, the idle trees or the other providers'
	 * trees, so a runner its unit stops at a set time ends inside it, its
	 * line logged and its stamp written, and the next run goes on from
	 * what is left; no limit by default. On 29 November the first run to
	 * take ended shareable trees met about 600 of them, at seconds each on
	 * a loaded disk, and its unit stopped it at two hours with nothing
	 * logged or stamped. Each of those phases asks before every take, and
	 * a take begun runs to its end, as under `idleWithinMs`. The phases
	 * before them, orphaned trees and stopped removals, and the branch and
	 * dev-shell drops, ask nothing: each is a few, or costs no removal.
	 */
	stopsJudgingAt?: number;
	/**
	 * Why the sweep should take nothing more now, or nothing: asked before
	 * every take, as `stopsJudgingAt` is, and once it answers the run
	 * ends as one its moment stopped does, logged and stamped, the next
	 * going on from what is left. For an act of the machine that waits on
	 * a quiet disk (`sweep-armed.ts`); never asked by default.
	 */
	standsDownFor?: () => string | undefined;
	/**
	 * Milliseconds on a clock that stands still while the machine sleeps,
	 * as the sweep lock's freshness counts, so a suspend or a clock set
	 * back neither spends `idleWithinMs` nor stretches it;
	 * `performance.now` by default.
	 */
	awake?: () => number;
	/**
	 * The bytes this run and what it started have read off disk so far,
	 * or nothing where the machine won't say (`cgroupReads`). Given, the
	 * run says what each step and share read (`readBytes` of its
	 * outcome); it is read once a step and acted on nowhere, and one
	 * that throws is taken as saying nothing. A step whose reading is
	 * missed says none, and what it read is said with the next step
	 * that is read.
	 */
	readBytes?: () => number | undefined;
	/**
	 * Told what a run that fails had counted as it failed, since its
	 * outcome dies with the throw: the steps' times and what each read,
	 * with what was read since the last of them as `faulted`. The runs
	 * that fail are the ones whose reads are asked after.
	 */
	failedWith?: (
		reached: Pick<SweepOutcome, "stepsMs" | "readBytes" | "idleMs">,
	) => void;
	/**
	 * Waited on once between idle takes, so a sweep taking many leaves the
	 * disk's directory locks free between its removals: before each
	 * snapshot's take but the first, and after each worktree's take,
	 * before the next is judged. Nothing by default. Its time counts
	 * against `idleWithinMs`.
	 */
	betweenIdleTakes?: () => Promise<void>;
	/**
	 * What each tree's status runs through, so a runner can answer a tree
	 * unchanged since the last sweep from what it said then; `exec` when
	 * absent.
	 */
	statusExec?: Exec;
	/** The time now, in milliseconds since the epoch; the clock's own by default. */
	now?: () => number;
	/**
	 * Where the broker cuts its trees, so the removals there that stopped
	 * part way are finished. Without it, they stay.
	 */
	treesDir?: string;
	/**
	 * The head commits of the pull requests merged into a checkout's
	 * trunk, `base`, each with its number, or why its forge can't say. A
	 * clean ended tree at one of them goes, as one trunk holds does.
	 * Without it none is asked, as in a host, whose every sweep would
	 * otherwise list each repository over the network with the lock held.
	 */
	mergedHeads?: (
		checkout: string,
		base: string,
	) => Promise<ReadonlyMap<string, number> | string>;
	/**
	 * How long, in milliseconds of awake time, a sweep that finds another
	 * running waits its turn for the lock, looking again every
	 * `lockWaitEveryMs`; none by default, as a host's sweep stands down.
	 */
	lockWaitMs?: number;
	/** How often a sweep waiting its turn looks at the lock again. */
	lockWaitEveryMs?: number;
	/**
	 * How long, in milliseconds of awake time from the first tree it
	 * asks, a sweep goes on asking the ended trees their status; no limit by
	 * default. Only the asking is counted: the trees are asked a slice at
	 * a time, and the judging of one slice spends none of the next's. A
	 * tree unasked is left for the next run, and the trees asked are
	 * still judged and taken, so a run cut short takes what it read.
	 */
	asksWithinMs?: number;
	/**
	 * How long, in milliseconds of awake time from when its turn is won,
	 * a sweep goes on judging and taking, as `stopsJudgingAt` bounds it
	 * from the process's start; no limit by default. Counted from its
	 * turn, so a wait for another sweep's lock spends none of it.
	 */
	judgesWithinMs?: number;
	/**
	 * Waited on before each ended tree's status is asked, so a runner
	 * can look at the machine again between trees; nothing by default.
	 */
	betweenTrees?: () => Promise<void>;
	/**
	 * Hears each tree as its status is asked or it is passed over
	 * unasked (`sweep-light.ts`); nobody by default.
	 */
	walked?: (tree: Walked) => void;
	/**
	 * A tree's index size in bytes, by which one too heavy to ask is
	 * known; the index file's own size by default.
	 */
	indexBytes?: (tree: string) => number | undefined;
	/**
	 * Which of the ended trees goes first, the rest following in the
	 * broker's order and round to it; the first by default. It orders
	 * only the trees judged equally long ago, as all are where no turns
	 * are kept yet: those a run left go before any it judged, whatever
	 * this says.
	 */
	walkFrom?: number;
}

/**
 * `trees` cut into slices: the first tree alone, then two, then four,
 * each slice twice the last. The ended trees are judged in one order
 * across every repository, and git is asked a repository at a time, so
 * the order is cut into slices and each slice's trees are asked
 * repository by repository: within a slice a repository's trees go
 * together, and no tree of a later slice is asked before one of an
 * earlier. Small at the front, so a run that asks few trees asks them
 * strictly in turn; doubling, so a run with the time for two thousand
 * trees walks a repository eleven times and not two thousand.
 */
function slicesOf<T>(trees: readonly T[]): T[][] {
	const slices: T[][] = [];
	let size = 1;
	for (let at = 0; at < trees.length; at += size, size *= 2) {
		slices.push(trees.slice(at, at + size));
	}
	return slices;
}

/** How often a sweep waiting its turn looks at the lock again, by default. */
const LOCK_WAIT_EVERY_MS = 10 * 1000;

/**
 * What holders claim: paths held for good, or those and the paths held
 * only while they are still work, which reclaim's rules may take once
 * nothing else holds them, as `orphanedTrees` says under `spendable`.
 * Of those, `idleMayTake` names the ones a holder lets the idle rules
 * take: a worktree a day idle in its open session, clean and pushed, is
 * taken by them only when it is named there, and every other one held
 * until spent stays. A snapshot held until spent stays either way
 * while a session that holds it is open; once its sessions have all
 * ended, another provider's goes as that provider's other snapshots do.
 */
export type SweepClaims =
	| readonly string[]
	| {
			held: readonly string[];
			untilSpent: readonly string[];
			idleMayTake?: readonly string[];
			/** The ids of the quests that list each tree held until spent. */
			claimedBy?: ReadonlyMap<string, readonly string[]>;
	  };

/** A tree the sweep took back, with the branch it leaves behind. */
export interface SweptTree {
	path: string;
	branch?: string;
	/** Set when its branch went too, origin's trunk holding all of it. */
	branchGone?: true;
	/** The remote-tracking branch that holds its commit, when trunk didn't. */
	remote?: string;
	/**
	 * Set when no remote held its commit, so the branch it leaves in the
	 * checkout is the one copy, and the one to recut it at.
	 */
	unpushed?: true;
	/** The pull request merged at its HEAD, when trunk didn't hold it. */
	landed?: number;
	/** The sessions its record named, so one reopened can recut it. */
	sessions?: string[];
	/**
	 * The commit a snapshot was pinned at, where it was taken from a live
	 * session or stood at a commit no branch or tag holds.
	 */
	commit?: string;
	/**
	 * Why it was taken, said where the take is made and of every one, so
	 * a line of the log never names a path alone (sweep-why.ts).
	 */
	why: string;
	/**
	 * The ref in its repository that holds the work it had and no
	 * commit, branch or remote did, where that was put aside before it
	 * went (sweep-put-aside.ts); the ref's commit says how to bring the
	 * tree back.
	 */
	aside?: string;
	/** The checkout whose repository holds that ref. */
	asideIn?: string;
	/**
	 * The quests that claimed it, where its work was put aside on the
	 * node's word that their claim was spent.
	 */
	claimedBy?: string[];
}

/** A tree the sweep left, and why. */
export interface LeftTree {
	path: string;
	why: string;
	/**
	 * On a refused tree whose work was put aside before its folder
	 * wouldn't all go: the ref that holds the work, said apart from the
	 * words so whoever listed the tree is told as of one taken.
	 */
	aside?: string;
	/** The checkout whose repository holds `aside`. */
	asideIn?: string;
}

/** The steps a sweep times before the idle phase, by name. */
export type StepsMs = Partial<
	Record<
		| "held"
		| "listed"
		| "orphans"
		| "stopped"
		| "readied"
		| "ended"
		| "branches"
		| "heldAgain",
		number
	>
>;

/**
 * What a run's reads are said by: each timed step, what came before
 * its turn, the other providers' share before the idle phase, the
 * idle phase, what follows it under the lock, and the count at the
 * node once the lock is given back.
 */
export type ReadsBy = Partial<
	Record<
		| keyof StepsMs
		| "before"
		| "othersFirst"
		| "idle"
		| "afterIdle"
		| "roots"
		| "counts"
		| "faulted",
		number
	>
>;

/** What one sweep did. */
export interface SweepOutcome {
	/** Why it did nothing at all, when another sweep was running. */
	skipped?: string;
	/** Why it did nothing at all, when a sweep ended within the rest. */
	rested?: string;
	taken: SweptTree[];
	/** Git or its provider wouldn't remove it, and it is back where it was. */
	refused: LeftTree[];
	/** Reclaim's rules keep it, or it couldn't be judged. */
	kept: LeftTree[];
	/** Trees whose dev-shell roots went, nobody having entered them. */
	dropped: DroppedRoots[];
	/**
	 * Checkouts whose branches with no tree went, origin's trunk holding
	 * them and nobody having moved them for a day, and which.
	 */
	branches: DroppedBranches[];
	/**
	 * Why the snapshots open sessions hold went unjudged this sweep, those
	 * not yet taken kept: the machine unable to say which processes hold
	 * trees, a judgement throwing as it chose, or a take failing, such as
	 * on a records folder that refuses writes. One whose record's lock a
	 * live writer holds too long is kept alone, under `kept`, and the rest
	 * go on.
	 */
	idleUnjudged?: string;
	/**
	 * How many aged snapshots nothing was seen working in it left
	 * unjudged, when its count or `idleWithinMs` stopped it with some left.
	 */
	idleLeft?: number;
	/**
	 * How many day-idle worktrees of live sessions nothing was seen
	 * working in it left unjudged, when its share or `idleWithinMs`
	 * stopped it with some left.
	 */
	idleWorktreesLeft?: number;
	/**
	 * How many snapshots another provider cut, unasked for a day by the
	 * live sessions holding them, it left unjudged, when its share or
	 * `idleWithinMs` stopped it with some left.
	 */
	idleProvidedLeft?: number;
	/**
	 * How many such snapshots it passed over unasked, their provider
	 * having kept each at a use that still reads the same.
	 */
	idleProvidedStood?: number;
	/**
	 * How many of the other providers' ended trees were asked nothing,
	 * an earlier sweep having kept each after a slow judging with
	 * nothing it rested on moved since.
	 */
	othersStood?: number;
	/**
	 * How many day-idle worktrees it passed over unjudged, an earlier
	 * sweep having kept each at a stamp that still reads the same.
	 */
	idleStood?: number;
	/**
	 * How many ended worktrees it passed over, an earlier sweep having
	 * kept each at a stamp that still reads the same: one holding more
	 * than a branch no remote holds, once its status was read, and one
	 * at a commit only it holds, its status unasked.
	 */
	endedStood?: number;
	/**
	 * How many trees it left held because a holder's record names no pid
	 * namespace and the sweep ran outside the machine's first, where it
	 * can't tell such a holder ended from one counted elsewhere. Kept
	 * whole: judged by neither the ended rules nor the idle ones. A tree
	 * a record with a holder seen running keeps too, or something in
	 * use, is not among them; one a quest claims may be.
	 */
	heldUntold?: number;
	/**
	 * How many more it left held with no holder seen running, since one
	 * couldn't be told ended for another reason: from a seat, mostly a
	 * holder whose record names another seat's namespace, which may run
	 * there; else a listing of the machine's processes that missed some,
	 * or was no later than the record. Counted as `heldUntold` is.
	 */
	heldUnseen?: number;
	/**
	 * What the node's word of how sessions stand kept, and how many trees
	 * it said nothing of were judged as before, where a node was asked.
	 */
	node?: NodeTally;
	/**
	 * Whether `stopsJudgingAt` came before or during the idle phase, which
	 * then took nothing more.
	 */
	idlePast?: true;
	/**
	 * What `standsDownFor` answered, when it did: why the run took nothing
	 * more, its leavings counted as for `stopsJudgingAt`.
	 */
	stoodDownFor?: string;
	/**
	 * How many ended worktrees it left unjudged or untaken when
	 * `stopsJudgingAt` came, each kept for the next run, and every one
	 * of them where another sweep took the lock in a share before theirs.
	 */
	endedLeft?: number;
	/**
	 * How many folders of other providers' trees it left unjudged, when
	 * `stopsJudgingAt` came with some left.
	 */
	othersLeft?: number;
	/**
	 * Why the other providers' ended trees went unjudged in their share
	 * before the idle phase: a judgement or take throwing. The idle phase
	 * still ran, and the pass after it judged the rest, the one that threw
	 * among them. The run ends partly, as for `idleUnjudged`.
	 */
	othersUnjudged?: string;
	/** How long the other providers' share before the idle phase took. */
	othersFirstMs?: number;
	/**
	 * Which of the two shares of ended trees went first, the ended
	 * worktrees or the other providers' trees, where the latter are
	 * given a share before the idle phase: they take turns, run by run.
	 */
	ledBy?: Share;
	/**
	 * Why who led could not be written, where it could not: the file as
	 * it stood names the same leader to the next run, so the shares
	 * take no turns until it can be written.
	 */
	ledUnwritten?: string;
	/**
	 * How long each step before the idle phase took, in milliseconds
	 * awake, the other providers' share apart (`othersFirstMs`): reading
	 * what is held, finding each tree's repository, the orphans, the
	 * removals a run before left stopped, readying and listing what the
	 * shares judge, the ended worktrees, the branches they settled and
	 * asking the holders again. With the share's own time they add up
	 * to what the run spent reaching the idle phase, whichever share
	 * led, so a run that reached no share says where its moment went.
	 */
	stepsMs?: StepsMs;
	/**
	 * The turn that took longest in the other providers' share before
	 * the idle phase: whose it was and how long, so a share past its
	 * bound says which tree held it. Of two as long, the earlier.
	 */
	othersFirstSlowest?: { path: string; ms: number };
	/**
	 * The trees kept because pi's git wouldn't run there, each with the
	 * refusal's words, so the log says which kinds of refusal kept them.
	 */
	gitWouldntRun?: GitRefusal[];
	/**
	 * Whether another sweep held this one's lock as that share ended, so
	 * its idle phase took nothing, as `idleUnjudged` says.
	 */
	lockLost?: true;
	/**
	 * Why the trees holders let idle rules take as the run began came to
	 * none by the idle phase, so a run that takes none of them says why:
	 * the run took or refused a tree a list kept, or asking the holders
	 * again failed, with what failed. Unset when any stayed let go, or
	 * none was to begin with.
	 */
	idleLetGoNone?: string;
	/**
	 * How long, in milliseconds of awake time, judging and taking those
	 * snapshots took, so a slow run's idle phase can be told from the rest:
	 * the census of processes, the pauses and the dating of every live
	 * snapshot included, so not quite none even when none was old enough to
	 * judge. Unset when the sweep never reached the idle phase. Awake time
	 * stops while the machine sleeps, so it can't be taken from a
	 * wall-clock span to time the rest.
	 */
	idleMs?: number;
	/**
	 * How long the pass over the other providers' trees took after the
	 * idle phase, where a share left any. Unset when the sweep never
	 * reached the idle phase. On 11 December a run at home spent 49.8 s
	 * past its idle phase that no figure on its line held.
	 */
	afterIdleMs?: number;
	/**
	 * How long dropping the idle roots took after that pass: asking
	 * which trees a process stands in, and walking every recorded tree.
	 * The count at the node is timed by `node.unknownHereMs`.
	 */
	rootsMs?: number;
	/**
	 * The bytes read off disk in each step and share, where the machine
	 * keeps count (`readBytes` of what the sweep is given): its own and
	 * those of every program it started, a provider's among them, which
	 * a tally around git's commands alone can't place. That run read
	 * 4085 MB in no step it named. `counts` is what the count at the
	 * node read, said only where one was made; a count cut off at its
	 * bound reads on after it, and those reads are no figure's.
	 */
	readBytes?: ReadsBy;
	/**
	 * The checkouts whose merged pull requests couldn't be listed, and why,
	 * so a runner without gh's login says so rather than keeping every
	 * squash-merged tree in silence.
	 */
	unlisted?: { checkout: string; why: string }[];
	/**
	 * How long, in milliseconds of awake time, it waited its turn for the
	 * lock, when it waited, which its own time then leaves out.
	 */
	waitedMs?: number;
}

/**
 * A checkout whose settled, merged branches the sweep dropped, each with
 * the commit it pointed at, so `git branch <name> <commit>` puts one
 * back.
 */
export interface DroppedBranches {
	checkout: string;
	went: WentBranch[];
}

/** A tree whose dev shell's Nix roots the sweep dropped, and how many. */
export interface DroppedRoots {
	path: string;
	roots: number;
}

/**
 * Take back every git worktree the broker cut whose recorded sessions
 * have all ended and that reclaim's rules would take: clean, and merged
 * into trunk or, detached, at a commit some ref holds or a snapshot
 * still at the commit it was cut at. Then every other
 * provider's tree whose provider says it is spent, a shareable one
 * once nobody has asked for it in a day, through that provider. Says what it took, what was refused and what it kept,
 * tree by tree.
 */
export async function sweepEndedTrees(given: SweepDeps): Promise<SweepOutcome> {
	const outcome: SweepOutcome = {
		taken: [],
		refused: [],
		kept: [],
		dropped: [],
		branches: [],
	};
	// Why the run stood down, asked again until it has: once stood down
	// a run stays so, and the next goes on from what is left.
	const stoodDown = (): string | undefined => {
		const why = outcome.stoodDownFor ?? given.standsDownFor?.();
		if (why !== undefined) outcome.stoodDownFor = why;
		return why;
	};
	// A tree passed over is said once, whichever phase meets it first.
	const saidPassed = new Set<string>();
	const walked = (tree: Walked): void => {
		if (tree.passed !== undefined) {
			if (saidPassed.has(resolved(tree.path))) return;
			saidPassed.add(resolved(tree.path));
		}
		given.walked?.(tree);
	};
	// Every git command the sweep runs goes through this one door, the
	// listing's, the idle judging's and each take's last look alike: a
	// heavy tree's index is read by none of them, and each reads a
	// command that failed as a tree to keep.
	const light = {
		...(given.indexBytes === undefined ? {} : { bytes: given.indexBytes }),
		walked,
		...(given.awake === undefined ? {} : { clock: given.awake }),
	};
	const deps: SweepDeps = {
		...given,
		exec: lightReads(given.exec, light),
		...(given.statusExec === undefined
			? {}
			: { statusExec: lightReads(given.statusExec, light) }),
		walked,
	};
	let now = deps.now?.() ?? Date.now();
	const awake = deps.awake ?? (() => performance.now());
	// What was read off disk since the phase before ended is this
	// phase's, so the phases add up to what the run read under way.
	const readSoFar = (): number | undefined => {
		try {
			return deps.readBytes?.();
		} catch {
			return undefined;
		}
	};
	let readFrom = readSoFar();
	const readEnds = (phase: keyof ReadsBy) => {
		const at = readSoFar();
		if (readFrom !== undefined && at !== undefined) {
			const reads = outcome.readBytes ?? {};
			reads[phase] = (reads[phase] ?? 0) + Math.max(0, at - readFrom);
			outcome.readBytes = reads;
		}
		readFrom = at ?? readFrom;
	};
	// When its turn came, from which its judging is bounded.
	let turnAt: number | undefined;
	const sinceTurn = () => (turnAt === undefined ? 0 : awake() - turnAt);
	// When it came to the first tree it asks, from which its asking is:
	// finding each tree's repository and its trunk comes before, and a
	// slow disk would spend the asking there, leaving every tree
	// unasked. Its judging, counted from its turn, bounds those. Only
	// the asking counts, a listing at a time: the trees are asked in
	// slices and each slice judged before the next is asked, and a
	// slice's judging would otherwise spend the asking of those after.
	let asksFrom: number | undefined;
	let asksBegan = false;
	let asksSpent = 0;
	const asksBegin = () => {
		asksBegan = true;
		asksFrom ??= awake();
	};
	const asksEnd = () => {
		if (asksFrom !== undefined) asksSpent += awake() - asksFrom;
		asksFrom = undefined;
	};
	const asksPast = () =>
		deps.asksWithinMs !== undefined &&
		asksBegan &&
		asksSpent + (asksFrom === undefined ? 0 : awake() - asksFrom) >=
			deps.asksWithinMs;
	// Each phase that takes trees by the hundred asks this before each
	// take, so a run given a moment ends inside its unit wherever the
	// backlog lies.
	const past = () => {
		if (deps.stopsJudgingAt !== undefined && awake() >= deps.stopsJudgingAt) {
			return true;
		}
		if (
			deps.judgesWithinMs !== undefined &&
			sinceTurn() >= deps.judgesWithinMs
		) {
			return true;
		}
		return stoodDown() !== undefined;
	};
	const resting = restingSince(deps.lockPath, now, deps.restMs);
	if (resting !== undefined) return { ...outcome, rested: resting };
	let release = sweepLock(deps.lockPath, deps.lockFresh);
	const waitFrom = awake();
	const waitUntil = waitFrom + (deps.lockWaitMs ?? 0);
	while (typeof release === "string" && awake() < waitUntil) {
		await new Promise((done) =>
			setTimeout(done, deps.lockWaitEveryMs ?? LOCK_WAIT_EVERY_MS),
		);
		release = sweepLock(deps.lockPath, deps.lockFresh);
	}
	const waitedMs = awake() - waitFrom;
	if (typeof release === "string") {
		return {
			...outcome,
			skipped: release,
			...(waitedMs > 0 && deps.lockWaitMs ? { waitedMs } : {}),
		};
	}
	if (
		deps.lockWaitMs &&
		waitedMs >= (deps.lockWaitEveryMs ?? LOCK_WAIT_EVERY_MS)
	) {
		outcome.waitedMs = waitedMs;
		// The clock its cut-offs and ages read from, as of its turn.
		now = deps.now?.() ?? Date.now();
	}
	// Looked at again now the lock is held, by the clock as it stands:
	// a sweep that ended since the first look, or that this one waited
	// on, rests it as it would had it come a moment later. Two walks of
	// every tree back to back are what the rest is there to stop.
	const restingNow = restingSince(
		deps.lockPath,
		deps.now?.() ?? Date.now(),
		deps.restMs,
	);
	if (restingNow !== undefined) {
		release();
		return { ...outcome, rested: restingNow };
	}
	turnAt = awake();
	readEnds("before");
	// Each step before the idle phase is timed from the end of the one
	// before it, so the steps add up to what the run spent reaching it.
	let stepFrom = turnAt;
	const stepBegins = () => {
		stepFrom = awake();
	};
	const stepEnds = (step: keyof StepsMs) => {
		const at = awake();
		const steps = outcome.stepsMs ?? {};
		steps[step] = (steps[step] ?? 0) + Math.round(at - stepFrom);
		outcome.stepsMs = steps;
		stepFrom = at;
		readEnds(step);
	};
	// Whether it got past standing down: only then is there an end to
	// rest after.
	let pastStandingDown = false;
	let home: ReturnType<typeof bringHome>;
	// Set where a run has trees to count by this machine's own signs,
	// and asked as it ends, whichever way it ends.
	let countsHere: (() => Promise<void>) | undefined;
	/** What the run had kept as its walk of the ended trees ended. */
	let keptAsEnded: readonly LeftTree[] | undefined;
	try {
		// Asked once its turn is won, before anything is asked, read or
		// removed: a run that begins under an armed act does none of its
		// work, the takes that ask nothing of its moment included.
		const armed = deps.standsDownFor?.();
		if (armed !== undefined) {
			outcome.stoodDownFor = armed;
			return outcome;
		}
		pastStandingDown = true;
		// Before anything is judged: a tree the last run left part way
		// aside is at no path its record names, and has no record.
		home = bringHome(dirname(deps.lockPath), (tree) =>
			deps.memory.remember(tree),
		);
		if (home?.kept !== undefined) {
			outcome.kept.push({ path: home.path, why: home.kept });
		} else if (home !== undefined) {
			outcome.refused.push({ path: home.path, why: home.refused ?? "" });
		}
		// Asked at once, before any wait, so a conversation that closes
		// while the sweep runs has already said what its quests hold.
		const ask = async () =>
			typeof deps.claims === "function" ? await deps.claims() : deps.claims;
		const asked = await ask();
		const claims = "held" in asked ? asked.held : asked;
		const untilSpent = "held" in asked ? asked.untilSpent : [];
		const idleMayTake = new Set("held" in asked ? asked.idleMayTake : []);
		const facts = deps.facts ?? systemFacts;
		const using = await inUseWithNode(deps, deps.memory.recall());
		if (using.node !== undefined) outcome.node = using.node;
		// Records held with no holder seen running, since one couldn't be
		// told ended: true where only for a record naming no namespace.
		const unseen = new Map<HeldTree, boolean>();
		const heldNow = await deps.memory.heldNow(facts, (tree, spaceless) => {
			unseen.set(tree, spaceless);
		});
		const held = [...heldNow, ...using.trees];
		const heldPaths = new Set(held.map((tree) => tree.path));
		// Said on the line by tree, as twin records name one: those no
		// record with a holder seen running, and nothing in use, keeps.
		const keptUnseen = new Map<string, boolean>();
		for (const [tree, spaceless] of unseen) {
			keptUnseen.set(
				tree.path,
				spaceless && (keptUnseen.get(tree.path) ?? true),
			);
		}
		for (const tree of held) {
			if (!unseen.has(tree)) keptUnseen.delete(tree.path);
		}
		const onNoWord = new Set(
			[...keptUnseen].filter(([, spaceless]) => spaceless).map(([at]) => at),
		);
		if (onNoWord.size > 0) outcome.heldUntold = onNoWord.size;
		if (keptUnseen.size > onNoWord.size) {
			outcome.heldUnseen = keptUnseen.size - onNoWord.size;
		}
		// A tree only the node's word keeps is kept whole: it leaves the
		// ended trees and joins no idle census either, since the idle rules
		// take a tree on a branch no remote holds in a checkout with no
		// origin, which the ended rules keep, and the node's word may only
		// ever keep. So may a holder that couldn't be ended on a guess,
		// whose tree the ended rules judged before it was kept. One that
		// something else here holds too is idle as before.
		const byNode = new Set(using.byNode);
		const onlyKept = new Set([
			...using.byNode.map((tree) => tree.path),
			...onNoWord,
		]);
		for (const tree of held) {
			if (!byNode.has(tree) && unseen.get(tree) !== true) {
				onlyKept.delete(tree.path);
			}
		}
		const heldHere = held.filter((tree) => !onlyKept.has(tree.path));
		// Kept beside the lock, as one sweep at a time holds it.
		const endedTurns = turnsAt(
			join(dirname(deps.lockPath), ENDED_JUDGED),
			deps.now?.() ?? Date.now(),
		);
		const recalled = deps.memory
			.recall()
			.filter(
				(tree) => tree.providerId === GIT_WORKTREE && !heldPaths.has(tree.path),
			);
		// Begun where the walk's start names and round, then in turn, so
		// the trees the run before left are judged first whatever the
		// start, which chooses only among those judged as long ago.
		const start =
			recalled.length === 0
				? 0
				: Math.abs(Math.floor(deps.walkFrom ?? 0)) % recalled.length;
		const ended = endedTurns
			.inTurn(
				[...recalled.slice(start), ...recalled.slice(0, start)].map((tree) => ({
					path: resolved(tree.path),
					tree,
				})),
			)
			.map((one) => one.tree);
		/** The ended trees this run leaves unjudged. */
		const left = new Set<string>();
		/** Those whose judging began since the turns were last written. */
		const begun = new Set<string>();
		/**
		 * Remember each tree judged since the last write, at the time it is
		 * now, and write the turns. Only a tree whose judging began and
		 * that the run didn't leave was judged: one behind a take that
		 * threw keeps the turn it had, ahead of the one that threw.
		 */
		const rememberJudged = () => {
			// Another sweep's lock is another sweep's file to write.
			if (!release.ours()) return;
			const at = deps.now?.() ?? Date.now();
			for (const path of begun) {
				if (!left.has(path)) endedTurns.judged(path, at);
			}
			begun.clear();
			endedTurns.save(deps.memory.recall().map((tree) => resolved(tree.path)));
		};
		const unattributed = new Set(
			deps.memory.unattributed().map((tree) => tree.path),
		);
		const remembered = [
			...held
				.filter((tree) => !unattributed.has(tree.path))
				.map((tree) => tree.path),
			...claims,
		].map(resolved);
		const spendable = untilSpent.map(resolved);
		// A claimed tree the node's word counts as spent stops counting as
		// claimed among the ended trees, and no more (node-frees.ts): the
		// rules for an ended tree nobody claims still decide whether it
		// goes. Its record is read afresh each time, so a session it gained
		// since the node was asked keeps it.
		const answers = using.said?.answers;
		// Each path's links are followed once a run: an answer holds a line
		// for every record, and each is read again as a spent tree goes.
		const followed = new Map<string, string>();
		const real = (path: string) => {
			const known = followed.get(path) ?? resolved(path);
			followed.set(path, known);
			return known;
		};
		// The quests that list each claimed tree, by its path as the disk
		// resolves it: what a tree said lesser is weighed against.
		const listedBy = new Map<string, string[]>();
		for (const [path, quests] of ("held" in asked
			? asked.claimedBy
			: undefined) ?? []) {
			const at = resolved(path);
			listedBy.set(at, [...(listedBy.get(at) ?? []), ...quests]);
		}
		const weighing = deps.leftUnseen?.bind(deps);
		// One look serves every tree of the first pass, taken as the first
		// of them asks; a tree about to go is weighed afresh, since a
		// carry may have begun since.
		let looked: typeof weighing;
		const firstLook = (session: string, quests: readonly string[]) => {
			looked ??= deps.unseenLook?.() ?? weighing;
			return looked?.(session, quests);
		};
		const judgedBy = (
			from: typeof answers,
			paths: readonly string[],
			follow: (path: string) => string,
			afresh: boolean,
			weighed = true,
		) =>
			from === undefined
				? []
				: judgedByNode({
						answers: from,
						records: deps.memory.recall().map((tree) => ({
							path: tree.path,
							sessions: tree.sessions ?? [],
						})),
						trees: paths,
						real: follow,
						...(weighing === undefined || !weighed
							? {}
							: {
									leftUnseen: (session: string, tree: string) => {
										const quests = listedBy.get(follow(tree)) ?? [];
										return afresh
											? weighing(session, quests)
											: firstLook(session, quests);
									},
								}),
					});
		// Only the answers that may free judge what goes.
		const judgedNow = (
			paths: readonly string[],
			follow: (path: string) => string,
			afresh = true,
		) => judgedBy(answers, paths, follow, afresh);
		const byWord = new Map(
			judgedNow(spendable, real, false).map((one) => [one.tree, one.why]),
		);
		const freed = new Set(
			spendable.filter((path) => byWord.has(path) && !byWord.get(path)),
		);
		// The work of a claimed tree is put aside by the nodes' whole
		// word, whatever the switch for a word that frees says: a tree
		// wrongly counted spent comes back whole from its ref. Nothing is
		// weighed for it, so a tree said lesser is kept.
		const whole = using.said?.whole;
		const asideJudged = (
			paths: readonly string[],
			follow: (path: string) => string,
		) => judgedBy(whole, paths, follow, true, false);
		// Judged only by a run that may put work aside, which is one that
		// paces its removals: any other reads no record for it.
		const asideByWord = new Map(
			deps.betweenIdleTakes === undefined
				? []
				: asideJudged(spendable, real).map((one) => [one.tree, one.why]),
		);
		const asideSpent = new Set(
			[...asideByWord].flatMap(([tree, why]) =>
				why === undefined ? [tree] : [],
			),
		);
		/** As {@link unspentNow}, of a tree whose work is about to go aside. */
		const asideUnspentNow = (path: string): string | undefined => {
			try {
				const [now] = asideJudged([path], resolved);
				return now === undefined
					? "the node's word is no longer held"
					: now.why;
			} catch (error) {
				return `its record couldn't be read again: ${error instanceof Error ? error.message : String(error)}`;
			}
		};
		// What another provider is told of a tree's sessions is held to
		// the same word, by the same runs: on it a provider frees a tree
		// holding work nobody committed, which comes back only by hand.
		const othersUnended = (path: string): string | undefined =>
			deps.betweenIdleTakes === undefined
				? ASIDE_UNPACED
				: asideUnspentNow(path);
		const waiting = ended.filter((tree) =>
			spendable.includes(resolved(tree.path)),
		);
		// A node the system's own reader couldn't read frees nothing, and
		// every run says which it was and which trees waited on it,
		// whether or not any did. What the nodes read said is counted
		// from here and judges nothing: no tree goes by it.
		const blind = using.said?.blind;
		if (outcome.node !== undefined && blind !== undefined) {
			const restSaid = blind.restSaid;
			const waitingAt = new Set(waiting.map((tree) => resolved(tree.path)));
			// Nothing is judged where no tree waits.
			const judged =
				waitingAt.size === 0
					? []
					: judgedBy(restSaid, spendable, real, false).filter((one) =>
							waitingAt.has(one.tree),
						);
			// A tree two spellings reach is one tree.
			const counted = (why: string | undefined) =>
				new Set(
					judged.filter((one) => one.why === why).map((one) => real(one.tree)),
				).size;
			outcome.node.blind = blindSaid(
				blind,
				restSaid === undefined
					? undefined
					: { spent: counted(undefined), alone: counted(NO_NODE_FREES) },
			);
		}
		if (outcome.node !== undefined && waiting.length > 0) {
			const spent = waiting.filter((tree) =>
				freed.has(resolved(tree.path)),
			).length;
			if (spent > 0) outcome.node.spent = spent;
			const unfreed = using.said?.unfreed;
			if (unfreed !== undefined) outcome.node.unfreed = unfreed;
			// Why each of the rest wasn't spent, so a line with no tree
			// spent says what stood in the way rather than nothing.
			const unspent: Record<string, number> = {};
			// A tree two records reach is one tree.
			for (const path of new Set(waiting.map((tree) => resolved(tree.path)))) {
				const why = byWord.get(path);
				if (why !== undefined) unspent[why] = (unspent[why] ?? 0) + 1;
			}
			if (Object.keys(unspent).length > 0) outcome.node.unspent = unspent;
			// And why the whole word put no work of each of them aside,
			// which the switch for a word that frees says nothing of.
			const asideUnspent: Record<string, number> = {};
			for (const path of new Set(waiting.map((tree) => resolved(tree.path)))) {
				const why = asideByWord.get(path);
				if (why !== undefined) {
					asideUnspent[why] = (asideUnspent[why] ?? 0) + 1;
				}
			}
			if (Object.keys(asideUnspent).length > 0) {
				outcome.node.asideUnspent = asideUnspent;
			}
		}
		// What this machine's own signs say of the waiting trees every
		// node says nothing of, counted and no more (unknown-here.ts): a
		// node says free only of a session it watched end, so such a
		// claim is one no word will ever spend. No tree goes by it. Which
		// trees are asked of is settled here, by the nodes' whole word;
		// the signs are read as the run ends, so the count spends none of
		// the judging's time and is said by a run that ends part way too.
		/** The claimed trees a stash was made on, as each listing finds them. */
		const stashedHere = new Set<string>();
		const unsaidAt = new Map(
			waiting.map((tree) => [tree.path, resolved(tree.path)]),
		);
		const unsaid =
			deps.betweenIdleTakes === undefined ||
			deps.notEndedHere === undefined ||
			whole === undefined
				? []
				: unsaidByNodes({
						answers: whole,
						trees: [...new Set(unsaidAt.values())],
						real,
					});
		if (unsaid.length > 0) {
			const letGo = "held" in asked ? asked.idleMayTake : undefined;
			const unrecordedAt = new Set([...unattributed].map(resolved));
			// A tree the run took is found by the path it had while it stood.
			const at = (path: string) => unsaidAt.get(path) ?? resolved(path);
			countsHere = async () => {
				const tally = outcome.node;
				// A run that stood down gave the machine way, and reads no more.
				if (tally === undefined || outcome.stoodDownFor !== undefined) return;
				const began = awake();
				const here = await countedHere({
					trees: unsaid,
					records: deps.memory.recall(),
					real,
					letGo,
					went: new Set(outcome.taken.map((tree) => at(tree.path))),
					withinMs: HERE_WITHIN_MS,
					...(deps.notEndedHere === undefined
						? {}
						: { notEnded: deps.notEndedHere.bind(deps) }),
					...(deps.unseenLook === undefined && weighing === undefined
						? {}
						: {
								carried: (session: string, tree: string) =>
									firstLook(session, listedBy.get(tree) ?? []),
							}),
					...(deps.busyAmong === undefined
						? {}
						: { busyAmong: deps.busyAmong.bind(deps) }),
				});
				if (here === undefined) return;
				// The keep the ended walk made of each, not one the idle
				// phase made after it.
				const whys = new Map(
					(keptAsEnded ?? outcome.kept).map((one) => [at(one.path), one.why]),
				);
				const refused = new Set(outcome.refused.map((tree) => at(tree.path)));
				const still = (deps.now?.() ?? Date.now()) - PUSHED_SETTLE_MS;
				const would = new Map(
					[...here.ended].map((path) => {
						const why = whys.get(path);
						return [
							path,
							asideWereItSpent({
								...(why === undefined ? {} : { kept: why }),
								// One neither kept nor refused was never reached.
								left:
									left.has(path) || (why === undefined && !refused.has(path)),
								byClaimAlone:
									why !== undefined &&
									(CLAIM_KEEPS.has(why) || why === CLAIMED_STASHED),
								notAside: NOT_ASIDE,
								claimed: ASIDE_CLAIMED,
								unguarded:
									!stashedHere.has(path) &&
									!unrecordedAt.has(path) &&
									headStillSince(path, still),
							}),
						] as const;
					}),
				);
				const said = talliedHere(here.stays, would);
				if (said !== undefined) tally.unknownHere = said;
				if (here.fault !== undefined) tally.unknownHereFault = here.fault;
				tally.unknownHereMs = Math.round(awake() - began);
			};
		}
		/**
		 * Why a tree the word spent no longer counts so, as it is about to
		 * go: its record read afresh and every link followed anew, and a
		 * read that fails keeps the tree rather than ending the run.
		 */
		const unspentNow = (path: string): string | undefined => {
			try {
				const [now] = judgedNow([path], resolved);
				return now === undefined
					? "the node's word is no longer held"
					: now.why;
			} catch (error) {
				return `its record couldn't be read again: ${error instanceof Error ? error.message : String(error)}`;
			}
		};
		stepEnds("held");
		const repositories = await byRepository(deps, ended, outcome);
		stepEnds("listed");
		for (const tree of repositories.orphans) {
			if (past()) leftForTheNextRun(tree, outcome, left);
			else await takeOrphan(deps, facts, tree, outcome);
		}
		stepEnds("orphans");
		if (deps.treesDir !== undefined) {
			// Every recorded tree and every claim is somebody's, whatever
			// git makes of it, and so is the folder holding one.
			const known = [
				...deps.memory.recall().map((tree) => resolved(tree.path)),
				...remembered,
				...spendable,
			];
			await finishStoppedRemovals(
				deps,
				deps.treesDir,
				known,
				now,
				outcome,
				past,
			);
		}
		stepEnds("stopped");
		// Kept beside the lock, as one sweep at a time holds it.
		const endedKept = savedWhileOurs(
			// An ended tree may sit at a commit alone, on no branch.
			idleVerdictsAt(
				join(dirname(deps.lockPath), ENDED_KEPT),
				deps.exec,
				undefined,
				{ detachedToo: true },
			),
			() => release.ours(),
			awake,
			() => {
				outcome.endedStood = (outcome.endedStood ?? 0) + 1;
			},
		);
		// One order for every repository's trees, as `ended` is: ordered
		// by its one oldest tree and walked whole, a repository with a tree
		// never judged went first each run and spent the asking on trees
		// judged a run before, while another's waited.
		const mainOf = new Map<string, string>();
		for (const [main, trees] of repositories.byMain) {
			for (const tree of trees) mainOf.set(resolved(tree.path), main);
		}
		const judging = ended.filter((tree) => mainOf.has(resolved(tree.path)));
		const place = new Map(
			judging.map((tree, at) => [resolved(tree.path), at] as const),
		);
		// One listing a repository, however many slices it is walked in.
		const mergedHeads = deps.mergedHeads;
		const listings = new Map<
			string,
			ReturnType<NonNullable<SweepDeps["mergedHeads"]>>
		>();
		const sliced: SweepDeps =
			mergedHeads === undefined
				? deps
				: {
						...deps,
						mergedHeads: (main, base) => {
							const key = `${main}\n${base}`;
							const listing = listings.get(key) ?? mergedHeads(main, base);
							listings.set(key, listing);
							return listing;
						},
					};
		/** The unpushed and landed trees taken, between which the runner pauses. */
		const paced = { takes: 0 };
		const keptDir = join(dirname(deps.lockPath), KEPT_BRANCHES);
		/** Judge the ended worktrees, then drop the branches they settled. */
		const walkEnded = async () => {
			try {
				await walkSlices();
			} finally {
				// A take throwing ends the run, and what it judged before stays.
				endedKept.save();
				keptAsEnded = [...outcome.kept];
			}
			stepEnds("ended");
			await dropSettledBranches(
				deps,
				[...repositories.byMain.keys()],
				held.filter((tree) => tree.providerId === GIT_WORKTREE),
				now - PUSHED_SETTLE_MS,
				outcome,
				await branchesKeptFor(deps.exec, keptDir, await deps.liveSessions?.()),
			);
			stepEnds("branches");
		};
		const walkSlices = async () => {
			for (const slice of slicesOf(judging)) {
				// The slice's repositories, the one holding its first tree first.
				const inSlice = new Map<string, HeldTree[]>();
				for (const tree of slice) {
					const main = mainOf.get(resolved(tree.path)) ?? "";
					inSlice.set(main, [...(inSlice.get(main) ?? []), tree]);
				}
				for (const [main, trees] of inSlice) {
					try {
						await sweepRepository(sliced, facts, main, trees, {
							past,
							stoodDown,
							asksPast,
							asksBegin,
							asksEnd,
							remembered,
							spendable,
							freed,
							unspentNow,
							asideSpent,
							asideUnspentNow,
							claimedBy: (path) => listedBy.get(path) ?? [],
							unattributed: [...unattributed].map(resolved),
							outcome,
							verdicts: endedKept,
							left,
							begins: (path) => begun.add(path),
							rank: (path) =>
								place.get(resolved(path)) ?? Number.MAX_SAFE_INTEGER,
							paced,
							stashed: stashedHere,
						});
					} finally {
						// As each repository's share of a slice ends, so a run killed
						// later remembers it, and where a take threw.
						rememberJudged();
					}
				}
			}
		};
		const live = [
			...new Map(heldHere.map((tree) => [tree.path, tree])).values(),
		];
		// A folder another provider's record names too is not this tool's
		// alone to take as idle: a tree a carry brought, filed since under
		// the tool's own name, went with the carry's record, which `live`
		// drops where the two spell the folder alike and never matched
		// where they don't. Told by the folder as the disk has it, and at
		// the cost of such a folder standing however long unused.
		const othersToo = new Set(
			held
				.filter((tree) => tree.providerId !== GIT_WORKTREE)
				.map((tree) => resolved(tree.path)),
		);
		const idleCut = live.filter(
			(tree) =>
				tree.providerId !== GIT_WORKTREE || !othersToo.has(resolved(tree.path)),
		);
		// The other providers' trees whose sessions have all ended, read
		// before the idle phase, whose takes are of trees held, so none of
		// them is among these. Their share runs before the holders are asked
		// again (stillLetGo), so its minutes never stand between that answer
		// and the idle takes it judges.
		// Kept beside the lock, as one sweep at a time holds it.
		const turns = turnsAt(join(dirname(deps.lockPath), OTHERS_JUDGED));
		// Listed as their share begins and no sooner, and once: a share
		// that follows the ended walk judges the records as they stand
		// after it, as it did before the shares took turns.
		let listedOthers: HeldTree[] | undefined;
		const othersNow = (): HeldTree[] => {
			listedOthers ??= turns.inTurn(
				deps.memory
					.recall()
					.filter(
						(tree) =>
							tree.providerId !== GIT_WORKTREE && !heldPaths.has(tree.path),
					),
			);
			return listedOthers;
		};
		// Written as the idle verdicts are, at most so often, so a run stopped
		// midway loses little of its turns. Another sweep's lock is another
		// sweep's file to write.
		let turnsSavedAt = awake();
		const saveTurns = () => {
			if (!release.ours()) return;
			turns.save(deps.memory.recall().map((tree) => tree.path));
			turnsSavedAt = awake();
		};
		const judged = new Set<string>();
		// Their keeps after a slow judging, asked nothing again while each
		// tree reads the same (sweep-slow-keeps.ts). Kept beside the lock.
		const othersKept = savedWhileOurs(
			idleVerdictsAt(
				join(dirname(deps.lockPath), OTHERS_KEPT),
				deps.exec,
				deps.now,
				{ lastsMs: SLOW_KEEP_LASTS_MS },
			),
			() => release.ours(),
			awake,
			() => {
				outcome.othersStood = (outcome.othersStood ?? 0) + 1;
			},
		);
		const slow: SlowKeeps = {
			verdicts: othersKept,
			awake,
			passed: ({ path, providerId }, why) =>
				deps.walked?.({
					path,
					passed: `an earlier sweep kept it after a slow judging, and nothing that rested on has moved: ${why}`,
					stoodFor: providerId,
				}),
		};
		// Told each turn's end, while the share before the idle phase runs.
		let turnEnded: ((path: string) => void) | undefined;
		const judgeOthers = (stop: () => boolean) =>
			judgeOtherProviders(deps, facts, release, othersNow(), judged, stop, {
				kept: remembered,
				untilSpent: spendable,
				unended: othersUnended,
				outcome,
				slow,
				taken: (path) => {
					turnEnded?.(path);
					turns.judged(path, deps.now?.() ?? Date.now());
					if (awake() - turnsSavedAt >= VERDICTS_SAVED_EVERY_MS) saveTurns();
				},
			});
		const { othersFirstWithinMs } = deps;
		/** Judge the other providers' ended trees for the share given them. */
		const othersFirst = async (within: number) => {
			othersNow();
			stepEnds("readied");
			const othersBegan = awake();
			// Each turn runs from the end of the one before it, or from the
			// share's start, so the turns add up to the share: what is saved
			// between two turns counts toward the later. Only this share is
			// timed, as the pass after the idle phase is not what overran.
			let turnBegan = othersBegan;
			turnEnded = (path) => {
				const ended = awake();
				const ms = Math.round(ended - turnBegan);
				turnBegan = ended;
				if (ms > (outcome.othersFirstSlowest?.ms ?? 0)) {
					outcome.othersFirstSlowest = { path, ms };
				}
			};
			try {
				await judgeOthers(() => past() || awake() - othersBegan >= within);
			} catch (error) {
				// A judgement or take failing leaves the idle phase to go as
				// before, and the rest of these trees, the one that failed
				// among them, to the pass after it, where a fault that stays
				// fails the run as it did before this share.
				outcome.othersUnjudged = messageOf(error);
			}
			turnEnded = undefined;
			// Written now, as a fault in the phases between the shares ends the
			// run before the last share's write.
			saveTurns();
			othersKept.save();
			// Asked of the lock itself rather than of how the share ended: its
			// last take, the one crossing its bound, or one that threw can each
			// have outlasted the lock.
			if (!release.ours()) outcome.lockLost = true;
			// The share says its own time, its last write with it, so no step
			// is charged it and none of the run's time falls between the two.
			outcome.othersFirstMs = Math.round(awake() - othersBegan);
			readEnds("othersFirst");
			stepBegins();
		};
		// The two shares take turns going first, where the other providers'
		// trees are given one: the ended worktrees alone can spend a run's
		// whole moment, as at home on 9 December, where a run kept 267 of
		// them, left 70 and gave the others' share no time at all, 232 of
		// their folders left. Led by turns, each is reached every second
		// run whatever the other costs. Which led is written as the run
		// chooses, so a run killed in its first share still gives the
		// next run the other. A run whose moment is over before either
		// share writes nothing: its leader judged nothing, and leads the
		// next run too. Nor does one whose lock another sweep holds, as
		// the file is that sweep's to write.
		let ledBy: Share | undefined;
		if (othersFirstWithinMs !== undefined) {
			const ledFile = join(dirname(deps.lockPath), SHARE_LED);
			ledBy = leadingShare(ledFile);
			outcome.ledBy = ledBy;
			if (release.ours() && !past()) {
				const unwritten = rememberLed(ledFile, ledBy);
				if (unwritten !== undefined) outcome.ledUnwritten = unwritten;
			}
		}
		stepEnds("readied");
		if (othersFirstWithinMs !== undefined && ledBy === "others") {
			await othersFirst(othersFirstWithinMs);
			if (outcome.lockLost) {
				// A lock another sweep took in the share is that sweep's
				// worktrees to judge, as it is its idle trees: walked here too,
				// two sweeps would ask and take the same trees at once.
				outcome.endedLeft = (outcome.endedLeft ?? 0) + judging.length;
			} else {
				await walkEnded();
			}
		} else {
			await walkEnded();
			if (othersFirstWithinMs !== undefined) {
				await othersFirst(othersFirstWithinMs);
			}
		}
		// Listed before the idle phase where no share was: its takes are
		// of trees held, so none of them is among these.
		othersNow();
		stepEnds("readied");
		const letGo = await stillLetGo(
			deps.claims,
			ask,
			untilSpent,
			idleMayTake,
			outcome,
		);
		stepEnds("heldAgain");
		const { idleWithinMs } = deps;
		// Read as the idle phase begins, not as the run does: the ended trees
		// before it can spend the whole bound, leaving only a host's share.
		const began = awake();
		const spent = () =>
			idleWithinMs !== undefined && awake() - began >= idleWithinMs;
		// Kept beside the lock, as one sweep at a time holds it.
		const verdicts = savedWhileOurs(
			idleVerdictsAt(join(dirname(deps.lockPath), IDLE_KEPT), deps.exec),
			() => release.ours(),
			awake,
			() => {
				outcome.idleStood = (outcome.idleStood ?? 0) + 1;
			},
		);
		try {
			const askedAt = (path: string, key?: string) =>
				deps.memory.askedAt(path, key);
			// A snapshot a quest claims stays, spent or not, as its session
			// stands open and may come back to it.
			const choice: IdleChoice = {
				...deps,
				claims: [...claims, ...untilSpent],
				now,
				askedAt,
				spent,
				// The run's moment holds whatever the floor: a runner its unit
				// stops ends inside it.
				stopped: past,
				left: (count: number) => {
					outcome.idleLeft = count;
				},
			};
			// Each is taken before the next is judged, so the time judging
			// takes always buys takes.
			let before = false;
			let given = 0;
			// Worktrees, a day idle and the larger, go first with half the
			// share, so a backlog of snapshots never starves them; the
			// snapshots take the rest, and a run on a host's thread holds it
			// no longer than before.
			const share = deps.idleTakes ?? IDLE_TAKES_PER_SWEEP;
			const letGoNow = new Set([...letGo].map(resolved));
			const keptStood = keptStanding(untilSpent, letGo);
			const heldBack = (tree: HeldTree): boolean => {
				if (!letGoNow.has(resolved(tree.path))) return false;
				if (!keptStood.some((path) => !existsSync(path))) return false;
				outcome.kept.push({
					path: tree.path,
					why: "a tree its holders kept went during this sweep, so this one may be its quest's only one now",
				});
				return true;
			};
			const worktrees: IdleChoice = {
				...choice,
				// Once a tree its holders kept has gone, a let-go tree may be its
				// quest's only one now, so it is passed over before it is judged,
				// costing no git call, take or pause.
				heldBack,
				pause: async () => {
					await deps.betweenIdleTakes?.();
				},
				// A quest lists every tree it ever cut, and those lists alone kept
				// every idle worktree of an open quest: what its holder lets go, goes.
				claims: [...claims, ...untilSpent.filter((path) => !letGo.has(path))],
				most: Math.ceil(share / 2),
				left: (count: number) => {
					outcome.idleWorktreesLeft = count;
				},
				verdicts,
			};
			// The worktrees pause between themselves, before each is judged, so
			// a tree held back in the pause is never judged.
			// The idle rules' floor of takes holds against their own bound, not
			// against the run's moment: past it, the idle phase takes nothing,
			// and its census is never made. A lock another sweep took holds no
			// takes of this one's.
			if (past()) outcome.idlePast = true;
			if (outcome.lockLost) throw new Error(LOCK_LOST);
			for await (const idle of outcome.idlePast
				? []
				: eachIdleWorktree(idleCut, worktrees)) {
				if (past()) {
					outcome.idlePast = true;
					break;
				}
				before = true;
				given += 1;
				await takeIdleWorktree(deps, facts, idle, now, outcome, keptDir);
			}
			// Asked again before the snapshots' census, which the worktrees'
			// last take or their own stop may have carried past the moment.
			if (past()) outcome.idlePast = true;
			for await (const idle of outcome.idlePast
				? []
				: eachIdleSnapshot(live, {
						...choice,
						most: share - given,
					})) {
				if (before && !past()) await deps.betweenIdleTakes?.();
				if (past()) {
					outcome.idlePast = true;
					break;
				}
				before = true;
				// Any failure but a held lock, which every take may meet or which
				// may leave a tree moved aside, ends the run unjudged, so the run
				// says so and leaves no stamp.
				await takeIdle(deps, facts, idle, now, outcome);
			}
			// The other providers' snapshots live sessions hold, a share of
			// their own, so neither a backlog of them nor of git's starves
			// the other. Each removal is its provider's and may take seconds,
			// so they come last, and the run's moment holds between them.
			if (past()) outcome.idlePast = true;
			// Every record of each folder a live session holds, a twin whose
			// own sessions have ended among them: `live` keeps one a path,
			// and a folder dated by one record alone is refused at its mark,
			// which reads them all, on every run.
			const providedPaths = new Set(
				heldHere
					.filter((tree) => tree.providerId !== GIT_WORKTREE)
					.map((tree) => tree.path),
			);
			const provided =
				providedPaths.size === 0 || outcome.idlePast
					? []
					: deps.memory.recall().filter((tree) => providedPaths.has(tree.path));
			const providedKept = savedWhileOurs(
				idleVerdictsAt(join(dirname(deps.lockPath), PROVIDED_KEPT), deps.exec),
				() => release.ours(),
				awake,
				() => {
					outcome.idleProvidedStood = (outcome.idleProvidedStood ?? 0) + 1;
				},
			);
			try {
				for await (const idle of eachIdleProvided(provided, {
					...choice,
					providers: () => deps.providers?.() ?? [],
					most: share,
					left: (count: number) => {
						outcome.idleProvidedLeft = count;
					},
					verdicts: providedKept,
					kept: (tree, why) => {
						outcome.kept.push({ path: tree.path, why });
					},
				})) {
					if (past()) {
						outcome.idlePast = true;
						break;
					}
					if (!release.ours()) throw new Error(LOCK_LOST);
					// A provider whose removal fails would fail the next the same
					// way, and each failure leaves a session's snapshot part
					// removed: the rest wait for a run it works in.
					if (
						!(await takeIdleProvided(
							deps,
							facts,
							release.lock,
							idle,
							now,
							outcome,
						))
					) {
						break;
					}
				}
			} finally {
				providedKept.save();
			}
		} catch (error) {
			// A census or a take failing leaves the other providers' trees
			// and the dev shells' roots to go as before.
			outcome.idleUnjudged = messageOf(error);
		}
		verdicts.save();
		// After a lost lock this pass returns at once, judging nothing, and
		// says how many it left as a stopped one does.
		outcome.idleMs = Math.round(awake() - began);
		readEnds("idle");
		const idleEnded = awake();
		try {
			if ((await judgeOthers(past)) !== "done") {
				outcome.othersLeft = new Set(
					othersNow()
						.map((one) => one.path)
						.filter((path) => !judged.has(path)),
				).size;
			}
		} finally {
			saveTurns();
			othersKept.save();
		}
		outcome.afterIdleMs = Math.round(awake() - idleEnded);
		readEnds("afterIdle");
		const rootsBegan = awake();
		await dropIdleRoots(deps, outcome);
		outcome.rootsMs = Math.round(awake() - rootsBegan);
		readEnds("roots");
	} catch (error) {
		readEnds("faulted");
		deps.failedWith?.({
			...(outcome.stepsMs === undefined ? {} : { stepsMs: outcome.stepsMs }),
			...(outcome.readBytes === undefined
				? {}
				: { readBytes: outcome.readBytes }),
			...(outcome.idleMs === undefined ? {} : { idleMs: outcome.idleMs }),
		});
		throw error;
	} finally {
		// One brought home is said once, as that: it is judged in this
		// run like any other, and what that says of it is the lesser word.
		const back = home?.kept === undefined ? undefined : home.path;
		if (back !== undefined) {
			outcome.kept = outcome.kept.filter(
				(kept) => kept.path !== back || kept.why.startsWith(CAME_HOME),
			);
		}
		// A run that stood down before it began read nothing, so it
		// rests nobody: stamped, each session's would put off the run
		// after the act by the whole rest.
		// One that stood down part way rests the machine minutes, not the
		// whole rest: it left most trees, and the run after its rest asks
		// of the call first, as this one did.
		if (pastStandingDown) {
			const ended = deps.now?.() ?? Date.now();
			const short =
				outcome.stoodDownFor !== undefined && deps.restMs !== undefined
					? Math.max(0, deps.restMs - STOOD_DOWN_REST_MS)
					: 0;
			markEnded(deps.lockPath, ended - short);
		}
		release();
		// After the lock is given back, as it takes nothing: a count that
		// fails is said and ends no run.
		if (countsHere !== undefined) {
			// What an early end left unread is no count's: only what the
			// count itself reads is said as its own.
			readFrom = readSoFar() ?? readFrom;
			try {
				await countsHere();
			} catch (error) {
				if (outcome.node !== undefined) {
					outcome.node.unknownHereFault = messageOf(error);
				}
			}
			// A run that stood down, or that had nothing to count, made none.
			const made = outcome.node;
			if (
				made?.unknownHereMs !== undefined ||
				made?.unknownHereFault !== undefined
			) {
				readEnds("counts");
			}
		}
	}
	return outcome;
}

/** Why a sweep whose lock another took takes nothing idle. */
const LOCK_LOST = "another sweep took this one's lock";

/**
 * Judge each of the other providers' ended trees not yet `judged`,
 * through its provider, until `stop` says to: "stopped" when it did with
 * some left, "lost" when another sweep took the lock, else "done".
 */
async function judgeOtherProviders(
	deps: SweepDeps,
	facts: ProcessFacts,
	release: HeldSweepLock,
	others: readonly HeldTree[],
	judged: Set<string>,
	stop: () => boolean,
	these: {
		/** What something holds for good. */
		kept: readonly string[];
		/** What a live quest lists, held only until spent. */
		untilSpent: readonly string[];
		/**
		 * Why a tree's provider isn't told its sessions ended for good,
		 * read afresh of a path as the disk resolves it, or nothing where
		 * it is told ({@link TreeEndedOptions.ended}).
		 */
		unended: (path: string) => string | undefined;
		outcome: SweepOutcome;
		/** The keeps remembered of slow judgings, asked nothing again. */
		slow: SlowKeeps;
		/** Says `path`'s turn is taken, judged or failed. */
		taken: (path: string) => void;
	},
): Promise<"stopped" | "lost" | "done"> {
	// One turn a folder: a turn judges and takes every record there, as
	// World files one tree under two keys, and a second would find none
	// left and report the tree taken as kept too.
	for (const tree of others) {
		// One judged already, in an earlier pass or as a twin, is passed
		// over before the lock is asked, so a pass with nothing left to
		// judge is done whoever holds the lock (the share asks it after).
		if (judged.has(tree.path)) continue;
		if (stop()) return "stopped";
		// A lock taken over, after a long sleep or past its touching, is
		// another sweep's. Its note has this one's marks read as running
		// while this one lives, so none is finished under it, but marking
		// on would race the taker, so the sweep holding the lock takes
		// what's left.
		if (!release.ours()) return "lost";
		// Judged once the turn begins, so a twin later in the list is passed
		// over; a turn that throws is unjudged again, for the next pass.
		judged.add(tree.path);
		// A folder is a stopped removal's only while every record there is
		// marked. An unmarked twin, as code from before marks may file, may
		// name a fresh cut, so the folder is judged through every gate by
		// it, whichever record the listing gave first: judged by the mark,
		// the hold refuses it as no longer the stopped removal, every run.
		const unmarked = others.find(
			(one) => one.path === tree.path && one.going === undefined,
		);
		try {
			await releaseThroughProvider(
				deps,
				facts,
				release.lock,
				unmarked ?? tree,
				others,
				these.kept,
				these.untilSpent,
				these.outcome,
				these.slow,
				these.unended,
			);
		} catch (error) {
			judged.delete(tree.path);
			throw error;
		} finally {
			// Its turn taken, it waits behind every tree judged before it, even
			// one whose judging threw, which would otherwise go first, and fail
			// the run, every time.
			these.taken(tree.path);
		}
	}
	return "done";
}

/**
 * Drop the dev-shell roots of every recorded tree still standing that
 * nobody has entered within the idle window and no process stands in.
 * A process standing in one may hold the shell direnv loaded there.
 */
async function dropIdleRoots(
	deps: SweepDeps,
	outcome: SweepOutcome,
): Promise<void> {
	const now = deps.now?.() ?? Date.now();
	const standing = ((await deps.standingIn?.()) ?? []).map(resolved);
	for (const tree of deps.memory.recall()) {
		const path = resolved(tree.path);
		if (standing.some((one) => one === path || one.startsWith(`${path}/`))) {
			continue;
		}
		const roots = dropIdleDevShellRoots(tree.path, now);
		if (roots > 0) outcome.dropped.push({ path: tree.path, roots });
	}
}

/**
 * Each repository's main checkout, with its ended trees, and the trees
 * whose repository went with finished work.
 */
async function byRepository(
	deps: SweepDeps,
	trees: readonly HeldTree[],
	outcome: SweepOutcome,
): Promise<{ byMain: Map<string, HeldTree[]>; orphans: HeldTree[] }> {
	const repositories = new Map<string, HeldTree[]>();
	const orphans: HeldTree[] = [];
	for (const tree of trees) {
		const found = await checkoutOf(deps.exec, tree.path);
		if ("unread" in found) {
			const gitDir = goneGitDir(tree.path);
			if (gitDir !== undefined && deps.wentWithFinishedWork?.(gitDir)) {
				orphans.push(tree);
			} else {
				outcome.kept.push({
					path: tree.path,
					why: unreadWhy(found.unread, gitDir),
				});
				// Only where the refusal is the reason said: a tree whose
				// repository is gone is refused too, and is said as gone.
				if (found.unread === "refused" && gitDir === undefined) {
					outcome.gitWouldntRun = [
						...(outcome.gitWouldntRun ?? []),
						{ path: tree.path, said: found.said },
					];
				}
			}
			continue;
		}
		const { main } = found;
		repositories.set(main, [...(repositories.get(main) ?? []), tree]);
	}
	return { byMain: repositories, orphans };
}

/**
 * What idle rules may take of `idleMayTake`, the trees holders let them
 * take as the run began. Holders chose before the trees above went, and
 * minutes may pass before the idle phase: a tree they kept from those
 * rules may go meanwhile, taken or stuck aside by this run, or released
 * by its own session, and leave an older tree its only one. So holders
 * that can be asked again always are, and only what both answers name
 * may go, since a holder judges again by what stands. Claims that are a
 * list, which can't be asked again, let none go once this run took or
 * refused a tree they kept, and an ask that fails lets none go.
 */
async function stillLetGo(
	claims: SweepDeps["claims"],
	ask: () => Promise<SweepClaims>,
	untilSpent: readonly string[],
	idleMayTake: ReadonlySet<string>,
	outcome: SweepOutcome,
): Promise<ReadonlySet<string>> {
	const keptFromIdle = new Set(
		untilSpent.filter((path) => !idleMayTake.has(path)).map(resolved),
	);
	const touched = [...outcome.taken, ...outcome.refused].some((tree) =>
		keptFromIdle.has(resolved(tree.path)),
	);
	if (idleMayTake.size === 0) return idleMayTake;
	if (typeof claims !== "function") {
		if (!touched) return idleMayTake;
		outcome.idleLetGoNone =
			"this run took or refused a tree a list of claims kept, and a list can't be asked again";
		return new Set();
	}
	try {
		const again = await ask();
		const fresh = new Set("held" in again ? again.idleMayTake : []);
		const both = new Set([...idleMayTake].filter((path) => fresh.has(path)));
		if (both.size === 0) {
			outcome.idleLetGoNone = "asked again, the holders let none of them go";
		}
		return both;
	} catch (error) {
		// Nobody answered again, so nobody let anything go again.
		outcome.idleLetGoNone = `asking the holders again failed: ${messageOf(error)}`;
		return new Set();
	}
}

/**
 * The trees holders claim and keep from idle rules that stand as the
 * idle phase begins. Holders let an older tree go because its quest's
 * newest stood; the phase takes one tree after another for minutes,
 * and that newest may go meanwhile, released by its own session. So
 * once any of these is gone, no tree a holder let go is taken in this
 * run, and the next run asks the holders afresh.
 */
function keptStanding(
	untilSpent: readonly string[],
	letGo: ReadonlySet<string>,
): string[] {
	if (letGo.size === 0) return [];
	return untilSpent.filter((path) => !letGo.has(path) && existsSync(path));
}

/**
 * Why a tree whose repository git couldn't name is kept. Its repository
 * is gone only when the git folder its `.git` file names, `goneGitDir`,
 * is gone along with the repository holding it: pi's git refuses such a
 * tree too, as no worktree names it back, so the code git answered can't
 * say. A pruned entry in a standing repository is told apart. Where the
 * folder stands, a refusal, as in a tree whose repository the fence
 * doesn't guard, is told from git failing, as it does when it times out,
 * and the sweep log says which.
 */
function unreadWhy(
	unread: "refused" | "failed",
	lostGitDir: string | undefined,
): string {
	if (lostGitDir !== undefined) {
		const repository = standingRepository(lostGitDir);
		return repository === undefined
			? "its repository is gone"
			: `git's entry for it in ${repository} is gone, though the repository stands`;
	}
	return unread === "refused"
		? "pi won't run git there, so it can't be judged"
		: "git couldn't name its repository";
}

/**
 * When the tree at `path` was last asked for, by any record there, since
 * the removal marks and takes them all: World files one tree under two
 * keys. A marked record's file was rewritten by the mark, which is no
 * ask, so it counts the time its mark kept, or none; a run killed
 * mid-removal would otherwise leave its tree kept a day as just asked
 * for. Nothing when no record is there any more.
 *
 * The `records` are the run's own listing, read once, rather than the
 * directory read again for each shareable tree, which cost a whole
 * reading of every record per tree. An ask since the listing touches
 * its record's file, which `askedAt` reads now; a record filed since
 * under a new key is not in it, so a tree that would go is asked again
 * of every record, just before it goes.
 */
function lastAsked(
	memory: TreeMemory,
	records: readonly HeldTree[],
	path: string,
): number | undefined {
	const times = records
		.filter((one) => one.path === path)
		.map((one) =>
			one.going === undefined
				? memory.askedAt(path, one.identity.key)
				: (one.going.asked ?? 0),
		)
		.filter((at) => at !== undefined);
	return times.length === 0 ? undefined : Math.max(...times);
}

/**
 * Take a tree another provider cut, through that provider, once it says
 * nothing would be lost.
 *
 * Such a tree can't be moved aside first: its provider finds it by
 * where it stands, and may have more to undo than the folder, as World
 * resets a tree's processes and datastores. So instead this session
 * becomes its only holder under the record's lock and marks it as
 * going, which makes the broker hand it to nobody else, a shareable one
 * included: a session asking meanwhile waits for the record to go and
 * cuts it afresh. The removal runs after. The mark is tied to this run's
 * lock, so a run that stops partway, killed or failing, leaves it
 * reading as stopped, and the next session asking for the tree finishes
 * the removal through the provider before cutting it afresh. A shareable tree goes only
 * once nobody has asked for it for {@link PUSHED_SETTLE_MS}, since a
 * snapshot is read, which leaves its folder unmoved, and another round
 * at the same commit reuses one left a moment ago.
 *
 * A tree that moved within {@link PUSHED_SETTLE_MS} is kept without
 * asking, as a pushed git worktree is: on 13 November a provider called
 * a live World tree spent, clean on its branch, and the sweep took it
 * while the session working there stood in another folder.
 */
async function releaseThroughProvider(
	deps: SweepDeps,
	facts: ProcessFacts,
	lock: RemovalLock,
	listed: HeldTree,
	listing: readonly HeldTree[],
	remembered: readonly string[],
	untilSpent: readonly string[],
	outcome: SweepOutcome,
	slow: SlowKeeps,
	unended: (path: string) => string | undefined,
): Promise<void> {
	let tree = listed;
	const keep = (why: string): void => {
		outcome.kept.push({ path: tree.path, why });
	};
	// Another provider's rules know nothing of a quest's claim, so a tree
	// a live quest lists is held for good, as the one its session reopens
	// in may be. A snapshot is not: it is pinned to a commit and cut
	// again for the asking, a quest lists every one a review round of its
	// cut, and on 6 December those lists alone kept 131 of one machine's
	// 140 World snapshots, each as it was cut. So it is judged as any
	// other is: by when it was asked for, and by what its provider says.
	// Every record of its folder must say so, as the idle rules ask of
	// one: a record is a file anybody may edit, and one folder may be
	// filed under two keys.
	const questLists = covered(resolved(tree.path), untilSpent);
	const pinned = listing
		.filter((one) => one.path === tree.path)
		.every((one) => pinnedCommit(one.identity) !== undefined);
	if (covered(resolved(tree.path), remembered) || (questLists && !pinned)) {
		keep("something still holds it");
		return;
	}
	const provider = deps.providers?.().find((one) => one.id === tree.providerId);
	// A removal that stopped partway was judged spent before it began, and
	// no session has taken the tree up since, since a marked tree is
	// refused to all of them. Judged again, what it took out reads as the
	// tree moving, or as changes its provider would keep, and what is left
	// waits a day or for good.
	if (tree.going !== undefined) {
		if (provider === undefined) {
			keep(`${tree.providerId} isn't loaded to finish its removal`);
			return;
		}
		// Unless a session from before marks joined it since, which the
		// judgement covers no more than it covers what that session left:
		// finished unjudged, that would go. So its mark is cleared, and it is
		// judged through every gate now, as any tree is.
		let reopened: Reopened;
		try {
			reopened = await deps.memory.reopenWorked(tree, facts);
		} catch (error) {
			if (!keptUnjudged(tree, error, outcome)) throw error;
			return;
		}
		if (reopened === "in-use") {
			keep(
				"a session joined it since its removal stopped and still works in it",
			);
			return;
		}
		if (reopened === "unworked") {
			await removeMarked(
				deps,
				facts,
				lock,
				tree,
				provider,
				outcome,
				stoppedRemoval(tree.providerId),
			);
			return;
		}
		const { going: _, ...unmarked } = tree;
		tree = unmarked;
	}
	const since = (deps.now?.() ?? Date.now()) - PUSHED_SETTLE_MS;
	/** Keeps a shareable tree some record of `among` says was just asked for. */
	const keptAsAsked = (among: () => readonly HeldTree[]): boolean => {
		if (!tree.identity.shareable) return false;
		const asked = lastAsked(deps.memory, among(), tree.path);
		if (asked !== undefined && asked <= since) return false;
		keep(
			"it is shareable and was asked for within the last day, so a session may join it again",
		);
		return true;
	};
	// Its listed marks, should its removal have been reopened, say only
	// when it was asked for before them: the reading before it goes says
	// the rest.
	if (keptAsAsked(() => listing)) return;
	if (!treeStillSince(tree.path, since)) {
		keep("it moved within the last day, so a session may come back to it");
		return;
	}
	if (provider?.whyKept === undefined) {
		keep(`${tree.providerId} can't say whether it is spent`);
		return;
	}
	// Its provider is told its sessions ended for good only by the word
	// that puts a claimed tree's work aside: its record's owners gone
	// says less, as of a session resumed in a new process, or one parked
	// or carried away, which only the node knows of.
	// Read only where its provider is asked: a tree passed over for a
	// keep remembered costs no reading of the records.
	let ended = false;
	// One kept before after a slow judging, and reading the same, is
	// asked nothing: its provider's read is what cost the time.
	const asks = provider.whyKept.bind(provider);
	const asked = tree;
	// By its record and its last ask alone: its last use as the idle
	// rules read it takes in the index, which the judging's own status
	// may rewrite, and a keep resting on that would never stand.
	const lastAsk = lastAsked(deps.memory, listing, tree.path);
	let why: string | undefined;
	try {
		why = await keptBeforeOrAsked(
			slow,
			{
				path: tree.path,
				usedAt:
					lastAsk === undefined
						? Number.POSITIVE_INFINITY
						: Math.max(tree.usedAt ?? 0, lastAsk),
				providerId: tree.providerId,
			},
			() => {
				ended = unended(resolved(tree.path)) === undefined;
				return ended ? asks(asked, { ended: true }) : asks(asked);
			},
		);
	} catch (error) {
		why = `${tree.providerId} couldn't judge it: ${messageOf(error)}`;
	}
	if (why !== undefined) {
		keep(why);
		return;
	}
	// Told its sessions ended, its provider may have called spent a tree
	// holding work, so the word is read again as it is about to go: a
	// record that gained a session since keeps it.
	if (ended) {
		const regained = unended(resolved(tree.path));
		if (regained !== undefined) {
			keep(`its sessions no longer read as ended for good: ${regained}`);
			return;
		}
	}
	// Its quest's list was all that kept a listed snapshot for a session
	// its record names no more, as one resumed in a new process is, and
	// the run's first reading of who works where may be many minutes old.
	// The hold below reads a record's owners alone, so the same is asked
	// of any tree whose provider is about to be told its sessions ended.
	if (questLists || ended) {
		const again = await takenUpAgain(deps, tree, ended);
		if (again !== "left") {
			keep(
				again === "taken up"
					? "a session or a process works in it"
					: "the machine couldn't say whether a process works in it",
			);
			return;
		}
	}
	// The listing can't know a record a session filed since under a new key
	// and left as it ended, which no spent check refuses, so the hold judges
	// a shareable tree's every ask under the locks it takes.
	await removeMarked(
		deps,
		facts,
		lock,
		tree,
		provider,
		outcome,
		endedByProvider(tree.providerId),
		tree.identity.shareable ? since : undefined,
		ended,
	);
}

/**
 * Mark `tree` as going under this run's `lock` and remove it through its
 * provider, unless a session took it up again, or, given `unaskedSince`,
 * asked for it after that, ending the mark however the removal went.
 * One that went is said to have gone for `why`. Its provider is told
 * its sessions `ended` where its judging was and the word still held
 * a moment ago.
 */
async function removeMarked(
	deps: SweepDeps,
	facts: ProcessFacts,
	lock: RemovalLock,
	tree: HeldTree,
	provider: TreeProvider,
	outcome: SweepOutcome,
	why: string,
	unaskedSince?: number,
	ended = false,
): Promise<void> {
	let before: HeldTree | undefined;
	try {
		// A stopped removal is finished unjudged, so only while every record
		// still carries the mark read as the run listed its trees.
		before = await deps.memory.holdWhileUnheld(
			tree.path,
			lock,
			facts,
			tree.going,
			unaskedSince,
		);
	} catch (error) {
		if (!keptUnjudged(tree, error, outcome)) throw error;
		return;
	}
	if (before === undefined) {
		outcome.kept.push({
			path: tree.path,
			why: whyNotHeld(deps.memory, tree, unaskedSince),
		});
		return;
	}
	await releaseMarked(
		deps,
		lock,
		tree,
		provider,
		outcome,
		{ path: tree.path, why },
		ended,
	);
}

/**
 * Take a snapshot another provider cut that a live session holds and
 * nothing has used since `idle.usedAt`, through its provider, unless a
 * session asks for it meanwhile. Marked going first, under this run's
 * `lock`, since its provider's removal outlasts what a record's lock may
 * be held for: a session asking for it then waits and cuts it afresh.
 * Logged with its sessions and commit, as {@link takeIdle} logs a git
 * snapshot, so the session that asks again can be told why.
 *
 * Answers whether the run may take another. A removal its provider
 * fails leaves the record saying a removal stopped, as an ended tree's
 * does: the folder may be part gone, so whoever asks for it next
 * finishes the removal and cuts it afresh, which a snapshot pinned at a
 * commit and judged to hold nothing of its own loses nothing by. Its
 * session is told nothing until it asks; its listing still names it.
 */
async function takeIdleProvided(
	deps: SweepDeps,
	facts: ProcessFacts,
	lock: RemovalLock,
	idle: IdleProvided,
	now: number,
	outcome: SweepOutcome,
): Promise<boolean> {
	const { tree, commit, usedAt, provider } = idle;
	// What the log says of it, made before the mark, so nothing between
	// the mark and the removal can throw and leave the tree marked.
	const hours = Math.floor((now - usedAt) / 3_600_000);
	const taken: SweptTree = {
		path: tree.path,
		...(Array.isArray(tree.sessions) && tree.sessions.length > 0
			? { sessions: [...tree.sessions] }
			: {}),
		commit,
		why: `unasked for ${hours} h while its session stayed open`,
	};
	// Who works in it is read again just before the mark, since the takes
	// before it may have taken minutes. A reading that can't say keeps it.
	const path = resolved(tree.path);
	const busy = await deps.busyAmong?.([path]);
	if (busy === undefined || busy.has(path)) {
		outcome.kept.push({
			path: tree.path,
			why:
				busy === undefined
					? "the machine couldn't say whether a process works in it"
					: "a process works in it",
		});
		return true;
	}
	// And its folder's and git's own signs of use, which the mark, reading
	// the records alone, can't see.
	if (
		lastUsed(tree, deps.memory.askedAt(tree.path, tree.identity.key)) > usedAt
	) {
		outcome.kept.push({
			path: tree.path,
			why: "it was used since the sweep looked",
		});
		return true;
	}
	let before: HeldTree | undefined;
	try {
		before = await deps.memory.holdWhileUnasked(tree.path, lock, usedAt, facts);
	} catch (error) {
		if (!keptUnjudged(tree, error, outcome)) throw error;
		return true;
	}
	if (before === undefined) {
		outcome.kept.push({
			path: tree.path,
			why: "its records changed since the sweep looked: a session asked for it or filed it again, or a removal of it began",
		});
		return true;
	}
	// A provider whose removal fails would fail the next the same way,
	// whether it left the tree part gone or standing.
	const failedBefore = outcome.refused.length + outcome.kept.length;
	await releaseMarked(deps, lock, tree, provider, outcome, taken);
	return outcome.refused.length + outcome.kept.length === failedBefore;
}

/**
 * Remove through its `provider` a `tree` already marked going under
 * `lock`, and end the mark however the removal went, saying `taken` of
 * one that went. The provider is told the tree's sessions `ended` only
 * for a tree the sweep's word still says so of. A release that fails
 * saying the tree stands has the marks cleared, and the tree kept as
 * it stood before them, whoever held it then holding it again.
 */
async function releaseMarked(
	deps: SweepDeps,
	lock: RemovalLock,
	tree: HeldTree,
	provider: TreeProvider,
	outcome: SweepOutcome,
	taken: SweptTree,
	ended = false,
): Promise<void> {
	let failed: unknown;
	try {
		await (ended
			? provider.release(tree, { ended: true })
			: provider.release(tree));
	} catch (error) {
		failed = error;
	}
	// Ended apart from the release, so a removal that went is taken however
	// its record's end goes. An end that fails, its lock held or the disk
	// out of descriptors, leaves the mark, which stands only while this
	// run's lock does, and the run goes on.
	let unended: string | undefined;
	let end: GoingEnd | undefined;
	try {
		// What a failed removal left may be half a tree, so its mark stays,
		// stopped, and whoever asks for it next finishes the removal first.
		end = await deps.memory.endGoing(
			tree,
			failed !== undefined,
			lock,
			provider,
			saysTreeStands(failed),
		);
	} catch (error) {
		unended = `; its record still says a sweep is removing it, since ending that failed: ${messageOf(error)}`;
	}
	if (failed === undefined) {
		outcome.taken.push(taken);
		return;
	}
	// Its folder gone, its record went as finished, and the log says why,
	// since the provider's failure no longer stops anybody having it.
	if (end === "forgotten") {
		outcome.taken.push({
			path: tree.path,
			why: `its folder was gone when its release failed, so its record went as finished: ${messageOf(failed)}`,
		});
		return;
	}
	// Whole as a tree still, it is kept as the one it was, for the next
	// run to judge, and the log says its release was tried.
	if (end === "cleared") {
		outcome.kept.push({
			path: tree.path,
			why: `its release left it standing: ${messageOf(failed)}`,
		});
		return;
	}
	outcome.refused.push({
		path: tree.path,
		why: `${messageOf(failed)}${unended ?? ""}`,
	});
}

/**
 * Why `tree` couldn't be held for its removal: a session took it up
 * again, or asked for it after `unaskedSince`, or, for a stopped removal,
 * a session finished that removal since, and what stands there may be
 * its fresh cut, which the next run judges through every gate. Its own
 * words for an ask, apart from the listing's, so the log says which
 * check kept it. Read off the records as they stand now,
 * outside their locks, so it names what a reader of the log would find.
 * Records that can't be read only cost the words: the tree is kept
 * either way, and the run goes on.
 */
function whyNotHeld(
	memory: TreeMemory,
	tree: HeldTree,
	unaskedSince: number | undefined,
): string {
	try {
		return whyNotHeldBy(memory.recall(), memory, tree, unaskedSince);
	} catch (error) {
		// A fault reading the records while wording a log line: the hold
		// already refused, so the tree stays. Its cause goes in the words, so
		// a log that keeps saying it shows a reader failing, not sessions.
		return `a session took it up again, asked for it, or finished a removal of it, and its records couldn't be read to say which: ${messageOf(error)}`;
	}
}

/** {@link whyNotHeld}, over `records` read once. */
function whyNotHeldBy(
	records: readonly HeldTree[],
	memory: TreeMemory,
	tree: HeldTree,
	unaskedSince: number | undefined,
): string {
	const read = tree.going;
	if (
		read !== undefined &&
		records.some((one) => one.path === tree.path && !carriesMark(one, read))
	) {
		return "a session finished its stopped removal since, so the next run judges what stands there through every gate";
	}
	const asked = lastAsked(memory, records, tree.path);
	if (
		unaskedSince !== undefined &&
		asked !== undefined &&
		asked > unaskedSince
	) {
		return "a session asked for it since the run listed it, so it may join it again";
	}
	return "a session took it up again";
}

/**
 * Whether a path is one something wants, or inside or around one: a
 * claim may name a tree's checkout where its record names the folder
 * holding it.
 */
function covered(path: string, wanted: readonly string[]): boolean {
	return wanted.some(
		(one) =>
			one === path || one.startsWith(`${path}/`) || path.startsWith(`${one}/`),
	);
}

/**
 * The snapshots among `trees` whose HEAD never left the commit they were
 * cut at, by resolved path, with that commit. Only a tree's own record
 * says what it was cut at. Its HEAD's reflog says where HEAD has been:
 * a commit made there and then left, by checking the pin out again, is
 * held by that reflog alone, which the removal deletes, so a tree whose
 * reflog names any other commit, or that has none to read, is left out.
 * The snapshots whose reflog git didn't read are named apart, as
 * `unread`: one left out for that may still sit at its pin.
 */
async function neverLeftPins(
	exec: Exec,
	trees: readonly HeldTree[],
): Promise<{ pins: Map<string, string>; unread: Set<string> }> {
	const pins = new Map<string, string>();
	const unread = new Set<string>();
	for (const tree of trees) {
		const commit = pinnedCommit(tree.identity);
		if (commit === undefined) continue;
		const reflog = await exec("git", [
			"-C",
			tree.path,
			"reflog",
			"--format=%H",
			"HEAD",
		]);
		if (reflog.code !== 0) {
			unread.add(resolved(tree.path));
			continue;
		}
		const been = reflog.stdout.split("\n").filter((line) => line !== "");
		if (been.length === 0) continue;
		if (been.every((line) => line === commit)) {
			pins.set(resolved(tree.path), commit);
		}
	}
	return { pins, unread };
}

/** Reclaim's rules over one repository's ended trees, and acting on them. */
async function sweepRepository(
	deps: SweepDeps,
	facts: ProcessFacts,
	main: string,
	trees: readonly HeldTree[],
	held: {
		/** Whether the run's moment to stop has come. */
		past: () => boolean;
		/** Why the run stands down now, asked afresh until it has. */
		stoodDown: () => string | undefined;
		/** Whether its time for asking trees their status is up. */
		asksPast: () => boolean;
		/** Says a tree is about to be asked, from the first of which that time runs. */
		asksBegin: () => void;
		/** Says the listing's asking is over, so what follows spends none of it. */
		asksEnd: () => void;
		remembered: readonly string[];
		spendable: readonly string[];
		/** Those of `spendable` the node's word counts as spent. */
		freed: ReadonlySet<string>;
		/** Why one of `freed` no longer counts so, its record read afresh. */
		unspentNow: (path: string) => string | undefined;
		/**
		 * Those of `spendable` whose claim the nodes' whole word counts
		 * spent, whatever the switch says: their work may be put aside.
		 */
		asideSpent: ReadonlySet<string>;
		/** Why one of `asideSpent` no longer counts so, read afresh. */
		asideUnspentNow: (path: string) => string | undefined;
		/** The quests that claim a tree, by where it truly lies. */
		claimedBy: (path: string) => readonly string[];
		unattributed: readonly string[];
		outcome: SweepOutcome;
		/**
		 * The trees earlier sweeps kept for holding more than a branch no
		 * remote holds, or for sitting at a commit only they hold, each
		 * at a stamp of what that rested on.
		 */
		verdicts?: IdleVerdicts;
		/** Hears each tree the run leaves unjudged, by where it truly lies. */
		left: Set<string>;
		/** Hears each tree as its judging begins, by where it truly lies. */
		begins: (path: string) => void;
		/** Where a tree stands in the run's order, the lowest asked first. */
		rank: (path: string) => number;
		/**
		 * How many trees the run has taken that it pauses between, across
		 * every repository and slice, so only the first goes unpaused.
		 */
		paced: { takes: number };
		/** Hears each claimed tree a stash was made on, where it truly lies. */
		stashed: Set<string>;
	},
): Promise<void> {
	const { outcome } = held;
	// Asked before the listing too, which reads every tree's status and can
	// take minutes in a repository of hundreds.
	if (held.past() || held.asksPast()) {
		for (const tree of trees) leftForTheNextRun(tree, outcome, held.left);
		return;
	}
	// The trees whose index is too large to read for one tree: asked
	// nothing, offered nothing and kept, each saying why. Found by one
	// stat a tree, before anything is asked.
	const heavy = new Map<string, string>();
	for (const tree of trees) {
		const why = whyTooHeavy(tree.path, deps.indexBytes);
		if (why === undefined) continue;
		heavy.set(resolved(tree.path), why);
		deps.walked?.({ path: tree.path, passed: why });
	}
	const { pins, unread: pinsUnread } = await neverLeftPins(deps.exec, trees);
	// The trees whose status went unasked, the run having stood down
	// part-way through the listing.
	const unasked = new Set<string>();
	const asksStatus = deps.statusExec ?? deps.exec;
	// Asked before each tree's status rather than once before them all:
	// on 8 December a session's sweep read 532 trees' for fifteen minutes
	// through a switch armed just after it began, nine of them a
	// gigabyte or more of memory each. An unasked tree reads as unread,
	// never as clean. A run past its moment alone asks on: it saves what
	// it remembers of each status, which an unasked tree would lose. It
	// asks of the stand-down afresh, since its moment answers before
	// that is looked at: a call begun past the moment ends the asking.
	// Nor is one asked once the run's time for asking is up, counted
	// from the first tree asked: those asked by then are still judged
	// and taken.
	const stopsAsking = () =>
		(held.past() && held.stoodDown() !== undefined) || held.asksPast();
	// A tree an earlier sweep kept at a commit only it holds, at a stamp
	// that reads the same, is asked no status: nothing a status reads
	// could change that answer. On 9 December a run asked for its two
	// minutes, kept 14 trees that way, as the runs before had, took 2
	// and left 196 unjudged. Only a verdict saying that reason has its
	// stamp read here, so every other tree goes to its status as before,
	// a tree kept for more than its branch among them: the rules ahead
	// of that keep, a landed head or a remote coming to hold it, may
	// still take it, and its stamp reads none of them.
	const byPath = new Map(trees.map((tree) => [resolved(tree.path), tree]));
	const stampOf = (tree: HeldTree) =>
		held.verdicts?.stamp(
			resolved(tree.path),
			lastUsed(tree, deps.memory.askedAt(tree.path, tree.identity.key)),
		);
	const stood = new Map<string, string>();
	// A tree kept for work only it holds has that work put aside whole
	// and goes (sweep-put-aside.ts): only by a runner that paces its
	// removals, as a branch no remote holds is taken; never one a quest
	// claims or nothing recorded the cutting of, which may be wanted
	// still; and only once its HEAD has stood still a day.
	const claimed = new Set(held.spendable);
	const unrecorded = new Set(held.unattributed);
	const asideNow = deps.now?.() ?? Date.now();
	const headStill = (path: string): boolean =>
		headStillSince(path, asideNow - PUSHED_SETTLE_MS);
	// A claimed tree's work goes aside once its claim is spent by the
	// nodes' word, and its record says which quest claimed it.
	const claimStands = (path: string): boolean =>
		claimed.has(path) && !held.asideSpent.has(path);
	// The claimed trees a stash was made on, known once the repository's
	// worktrees are read. A stash lives in no tree, so the ref a tree's
	// work goes under would hold none of it: such a tree stays, spent
	// claim or not, whatever else it holds.
	const stashedAt = new Set<string>();
	const mayAside = (path: string): boolean =>
		deps.betweenIdleTakes !== undefined &&
		!claimStands(path) &&
		!stashedAt.has(path) &&
		!unrecorded.has(path) &&
		headStill(path);
	// A keep that putting the work aside would lift, saying every
	// reason this run puts none of it aside, so whoever reads the keep
	// need not work out which it was, nor wait on a run that paces its
	// takes for a tree a claim keeps too. Said only: what a run
	// remembers of a keep is the keep alone, which is what it is
	// matched by.
	const keptUnaside = (path: string, why: string): string => {
		const not = [
			deps.betweenIdleTakes === undefined ? ASIDE_UNPACED : undefined,
			claimStands(path) ? ASIDE_CLAIMED : undefined,
			// Said only of a spent claim: one that stands is why already.
			!claimStands(path) && stashedAt.has(path) ? CLAIMED_STASHED : undefined,
			unrecorded.has(path) ? ASIDE_UNRECORDED : undefined,
			why === KEPT_UNHELD_COMMIT && pinsUnread.has(path)
				? ASIDE_UNREAD
				: undefined,
			headStill(path) ? undefined : ASIDE_UNSETTLED,
		].filter((one) => one !== undefined);
		return not.length === 0 ? why : `${why}${NOT_ASIDE}${not.join("; and ")}`;
	};
	const standsAsKept = async (path: string): Promise<boolean> => {
		const tree = byPath.get(path);
		const why = held.verdicts?.whyKept(path);
		if (tree === undefined || why === undefined) return false;
		// One whose work may be put aside now is asked its status, and
		// one that couldn't be is kept on that word while it stands.
		const stands = why.startsWith(`${KEPT_UNHELD_COMMIT}${NOT_ASIDE}`)
			? true
			: why === KEPT_UNHELD_COMMIT && !mayAside(path);
		if (!stands) return false;
		const stamp = await stampOf(tree);
		if (stamp === undefined) return false;
		if (held.verdicts?.stands(path, stamp) !== true) return false;
		stood.set(path, why);
		deps.walked?.({
			path: tree.path,
			passed: `an earlier sweep kept it, and nothing that rested on has moved: ${why}`,
		});
		return true;
	};
	const NOT_ASKED = { code: 1, stdout: "", stderr: "not asked" };
	const statusExec: Exec = async (command, args) => {
		held.asksBegin();
		const tree = args[args.indexOf("-C") + 1];
		const path = tree === undefined ? undefined : resolved(tree);
		// Before the runner's look at the machine, which may wait on its
		// load: a stamp is a few small reads, read only for a tree with
		// such a verdict, and a tree passed over costs no more.
		if (path !== undefined && !stopsAsking() && (await standsAsKept(path))) {
			return NOT_ASKED;
		}
		// The runner's look at the machine between trees, which may
		// itself outlast the asking.
		if (!stopsAsking()) await deps.betweenTrees?.();
		if (!stopsAsking()) return asksStatus(command, args);
		if (path !== undefined) unasked.add(path);
		return NOT_ASKED;
	};
	let plan: ReturnType<typeof orphanedTrees>;
	try {
		const trunk = await trunkOf(deps.exec, main);
		// One listing for the repository, not one ask a tree: core.nix's
		// trees alone numbered 397 on 25 November.
		const listing = await deps.mergedHeads?.(
			main,
			trunk.replace(/^origin\//, ""),
		);
		const merged = typeof listing === "string" ? undefined : listing;
		// Said once a repository, however many slices it is walked in.
		const said = outcome.unlisted?.some((one) => one.checkout === main);
		if (typeof listing === "string" && said !== true) {
			outcome.unlisted = [
				...(outcome.unlisted ?? []),
				{ checkout: main, why: listing },
			];
		}
		const spendable = new Set(held.spendable);
		// Only the trees this sweep judges are asked anything: every other
		// worktree beside them, live sessions' and the person's own, is one
		// it takes nothing from, and asking each its status every hour was
		// about 2,000 statuses across three repositories.
		const ours = new Set(trees.map((tree) => resolved(tree.path)));
		const worktrees = await createGitHistory({ exec: deps.exec }).worktrees(
			main,
			trunk,
			{
				claimed: (path) => spendable.has(resolved(path)),
				kept: (path) => !ours.has(resolved(path)) || heavy.has(resolved(path)),
				atOnce: SWEEP_STATUS_AT_ONCE,
				rank: held.rank,
				statusExec,
			},
		);
		for (const tree of worktrees) {
			if (tree.stashed === true) {
				stashedAt.add(resolved(tree.path));
				held.stashed.add(resolved(tree.path));
			}
		}
		// The others were asked nothing, so they would read as clean: the
		// plan sees only this sweep's own, and can offer nothing else.
		plan = orphanedTrees({
			mainPath: resolved(main),
			worktrees: worktrees
				.map((tree) => ({ ...tree, path: resolved(tree.path) }))
				.filter((tree) => ours.has(tree.path) && !heavy.has(tree.path)),
			remembered: held.remembered,
			spendable: held.spendable,
			// A tree the node's word spent stays claimed, less the one keep
			// whose work is read again before it goes (tidy.ts).
			freed: [...held.freed],
			unattributed: held.unattributed,
			settled: (path) =>
				headStillSince(path, (deps.now?.() ?? Date.now()) - PUSHED_SETTLE_MS),
			// Only a runner that paces its removals takes trees no remote holds:
			// the first run meets a backlog of hundreds, which a host's sweep
			// would take back to back on its own thread.
			...(deps.betweenIdleTakes === undefined ? {} : { unpushedToo: true }),
			stillPinned: (path, commit) => pins.get(path) === commit,
			...(merged ? { landed: (commit: string) => merged.get(commit) } : {}),
		});
	} catch (error) {
		for (const tree of trees) {
			held.begins(resolved(tree.path));
			outcome.kept.push({ path: tree.path, why: messageOf(error) });
		}
		return;
	} finally {
		held.asksEnd();
	}
	const offered = (tree: HeldTree) =>
		plan.reclaimable.find((one) => one.path === resolved(tree.path));
	// Put the work of a tree kept for `why` aside and take it, or keep
	// it saying both. A keep time won't lift is remembered at the
	// tree's stamp, so the next run moves nothing to learn it again.
	const takeAside = async (
		tree: HeldTree,
		why: string,
		known: { stamp?: string; paused?: true; unpushed?: true } = {},
	): Promise<void> => {
		const path = resolved(tree.path);
		if (held.past()) return leftForTheNextRun(tree, outcome, held.left);
		// A claimed tree goes aside only by its claim being spent, which
		// is read again under its record's lock and said in what is kept.
		const claim = claimed.has(path)
			? { quests: [...held.claimedBy(path)], by: CLAIM_SPENT_BY_NODE }
			: undefined;
		let regained: string | undefined;
		const stamp = known.stamp ?? (await stampOf(tree));
		const before = held.verdicts?.whyKept(path);
		if (
			stamp !== undefined &&
			before?.startsWith(`${why}${NOT_ASIDE}`) === true &&
			held.verdicts?.stands(path, stamp) === true
		) {
			outcome.kept.push({ path: tree.path, why: before });
			return;
		}
		// Paced as every take of a backlog is, the first alone unpaused.
		if (known.paused !== true && held.paced.takes++ > 0) {
			await deps.betweenIdleTakes?.();
		}
		if (held.past()) return leftForTheNextRun(tree, outcome, held.left);
		let unread = false;
		await takeBack(
			deps,
			facts,
			main,
			tree,
			{
				path: tree.path,
				...(known.unpushed ? { unpushed: true } : {}),
				...(tree.sessions?.length ? { sessions: [...tree.sessions] } : {}),
				why: claim === undefined ? ENDED_PUT_ASIDE : ENDED_CLAIM_PUT_ASIDE,
				// The quests are named where the claims name any.
				...(claim === undefined || claim.quests.length === 0
					? {}
					: { claimedBy: claim.quests }),
			},
			outcome,
			// Its status was read outside the lock, so whoever stands in it
			// is asked again under it, as of an unpushed tree.
			(take) =>
				deps.memory.whileUnheld(
					tree.path,
					async (unheld) => {
						if (claim !== undefined) {
							regained = held.asideUnspentNow(path);
							if (regained !== undefined) return false;
						}
						const again = await takenUpAgain(deps, tree);
						unread = again === "can't say";
						return again === "left" && take(unheld);
					},
					facts,
				),
			{
				keepBranch: true,
				unread: () => unread,
				why: () =>
					regained === undefined
						? undefined
						: `its claim no longer reads as spent: ${regained}`,
				aside: {
					why,
					...(claim === undefined ? {} : { claim }),
					stillSince: asideNow - PUSHED_SETTLE_MS,
					now: asideNow,
					// At its stamp as it stands once back: its record was
					// written again, which the stamp read before it reads.
					kept: async (said, settles) => {
						const back = settles ? undefined : await stampOf(tree);
						if (back !== undefined) held.verdicts?.kept(path, back, said);
					},
				},
			},
		);
	};
	for (const tree of trees) {
		const path = resolved(tree.path);
		held.begins(path);
		const heavyWhy = heavy.get(path);
		if (heavyWhy !== undefined) {
			outcome.kept.push({ path: tree.path, why: heavyWhy });
			continue;
		}
		const offer = offered(tree);
		const stoodFor = stood.get(path);
		if (offer === undefined && stoodFor !== undefined) {
			outcome.kept.push({
				path: tree.path,
				why:
					stoodFor === KEPT_UNHELD_COMMIT
						? keptUnaside(path, stoodFor)
						: stoodFor,
			});
			continue;
		}
		if (offer === undefined && unasked.has(path)) {
			leftForTheNextRun(tree, outcome, held.left);
			continue;
		}
		if (offer === undefined) {
			const retained = plan.retained.find((one) => one.path === path);
			// What a claim alone kept goes aside with the rest once the
			// claim is spent: its branch stays, and the ref holds each
			// commit no remote does.
			const byClaimAlone =
				retained !== undefined &&
				CLAIM_KEEPS.has(retained.why) &&
				held.asideSpent.has(path);
			if (
				(retained?.why === KEPT_UNCOMMITTED ||
					(retained?.why === KEPT_UNHELD_COMMIT && !pinsUnread.has(path)) ||
					byClaimAlone) &&
				mayAside(path)
			) {
				await takeAside(tree, retained.why);
				continue;
			}
			// A keep a claim, a session or time may lift is judged again at
			// every turn, and one made while git didn't read the tree's
			// reflog may be of a snapshot still at its pin. Its stamp is
			// read now, once it is kept, so a tree no run remembers pays
			// for none: one that moved since its status reads as it stands
			// and is kept on that word until it moves again or a week on.
			// A keep a spent claim alone makes is one too, so whichever of
			// a put-aside's own guards kept the tree is said beside it.
			const asideLifts =
				retained?.why === KEPT_UNCOMMITTED ||
				retained?.why === KEPT_UNHELD_COMMIT ||
				byClaimAlone;
			if (retained?.why === KEPT_UNHELD_COMMIT && !pinsUnread.has(path)) {
				const read = await stampOf(tree);
				if (read !== undefined) held.verdicts?.kept(path, read, retained.why);
			}
			const why = retained?.why ?? "git doesn't list it as a worktree";
			outcome.kept.push({
				path: tree.path,
				why: asideLifts ? keptUnaside(path, why) : why,
			});
			continue;
		}
		// Asked before the pause too, so what is left past the moment waits
		// for nothing.
		if (held.past()) {
			leftForTheNextRun(tree, outcome, held.left);
			continue;
		}
		// An unpushed tree an earlier sweep kept, at a stamp that reads the
		// same, is passed over before its pause and its reflog walk: on 1
		// December a run spent its whole bound on 326 ended trees, 74 of
		// them kept this way, and left the idle phase 25 ms. Read before
		// both, so a tree that moves while it is judged reads differently
		// next time and is judged again.
		const stamp = offer.unpushed ? await stampOf(tree) : undefined;
		if (stamp !== undefined && held.verdicts?.stands(path, stamp) === true) {
			// One whose work may be put aside now is read again, and one
			// that couldn't be is kept on that word.
			const before = held.verdicts.whyKept(path);
			const refused = before?.startsWith(`${UNPUSHED_KEPT}${NOT_ASIDE}`);
			if (refused === true || !mayAside(path)) {
				outcome.kept.push({
					path: tree.path,
					why:
						refused === true && before !== undefined
							? before
							: keptUnaside(path, UNPUSHED_KEPT),
				});
				continue;
			}
		}
		const remote = offer.pushed
			? await remoteHolding(deps.exec, tree.path, offer.branch)
			: undefined;
		// Set under the lock, so a keep can say a reading that couldn't tell
		// kept the tree rather than blame a session.
		let unread = false;
		// Set under the lock when a landed tree left its merged head.
		let left = false;
		// Set under the lock when a tree the node's word spent reads
		// otherwise by its record as it stands now.
		let regained: string | undefined;
		const landed = offer.landed !== undefined;
		// A landed tree goes the hour its pull request merged, with no day's
		// settle, and the first run takes the backlog of hundreds, as it does
		// of settled unpushed trees: each but the first waits the runner's
		// pause between removals, which hold the directory locks Joel's
		// windows stalled on.
		if ((landed || offer.unpushed) && held.paced.takes++ > 0) {
			await deps.betweenIdleTakes?.();
		}
		// After the pause, which may itself pass the moment.
		if (held.past()) {
			leftForTheNextRun(tree, outcome, held.left);
			continue;
		}
		// A tree on a branch no remote holds goes only while its branch holds
		// all it has: no ignored or hidden file, no stash, and no commit its
		// HEAD stood at that no branch or remote holds, as one reset away or
		// replaced by a rebase. On 29 November 92 of 191 such trees held a
		// commit of that last kind. Read after the pause and outside its
		// record's lock, which others take over at thirty seconds, as a status
		// and a reflog walk of a large tree may take longer on a loaded
		// machine; under the lock, the tree must still sit where this read it,
		// with nobody in it.
		// A keep git didn't answer for, a read cut off by its clock or never
		// started, is no verdict, so it isn't remembered.
		let silent = false;
		const heard: Exec = async (command, args) => {
			const answer = await deps.exec(command, args);
			if (unanswered(answer)) silent = true;
			return answer;
		};
		const read = offer.unpushed
			? await nothingButItsBranch(heard, tree.path)
			: undefined;
		if (offer.unpushed && read?.branch !== offer.branch) {
			// Paused for above, and read by a git that answered.
			if (!silent && mayAside(path)) {
				await takeAside(tree, UNPUSHED_KEPT, {
					...(stamp === undefined ? {} : { stamp }),
					paused: true,
					unpushed: true,
				});
				continue;
			}
			if (stamp !== undefined && !silent) {
				held.verdicts?.kept(path, stamp, UNPUSHED_KEPT);
			}
			outcome.kept.push({
				path: tree.path,
				why: keptUnaside(path, UNPUSHED_KEPT),
			});
			continue;
		}
		// Where it was read: merged at its HEAD when chosen, or holding only
		// its branch just now. It goes only while it still sits there on the
		// same branch, read again under its record's lock.
		const at = read?.commit ?? offer.commit;
		const stillWhereRead = async () =>
			(!landed && !offer.unpushed) ||
			(offer.branch !== undefined &&
				at !== undefined &&
				(await stillAt(deps.exec, tree.path, offer.branch, at)));
		await takeBack(
			deps,
			facts,
			main,
			tree,
			{
				path: tree.path,
				...(offer.branch ? { branch: offer.branch } : {}),
				...(remote ? { remote } : {}),
				...(offer.unpushed ? { unpushed: true } : {}),
				...(offer.landed === undefined ? {} : { landed: offer.landed }),
				...(tree.sessions?.length ? { sessions: [...tree.sessions] } : {}),
				...(offer.atPin === undefined ? {} : { commit: offer.atPin }),
				why:
					offer.branch !== undefined
						? ENDED_ON_BRANCH
						: offer.atPin === undefined
							? ENDED_AT_HELD_COMMIT
							: ENDED_AT_PIN,
			},
			outcome,
			// A claimed tree is one a session comes back to, as a landed one
			// is just after its merge, and the takes before it may have taken
			// minutes, so who works in it is asked again under its record's
			// lock, just before the move, as an idle snapshot's is. An unpushed
			// one's reading above was made outside the lock, so whoever stands
			// in it is asked there too: a session writing since would be one.
			(take) =>
				deps.memory.whileUnheld(
					tree.path,
					async (unheld) => {
						if (held.freed.has(path)) {
							regained = held.unspentNow(path);
							if (regained !== undefined) return false;
						}
						if (claimed.has(path) || landed || offer.unpushed) {
							const again = await takenUpAgain(deps, tree);
							unread = again === "can't say";
							if (again !== "left") return false;
						}
						left = !(await stillWhereRead());
						return !left && take(unheld);
					},
					facts,
				),
			{
				unread: () => unread,
				left: () => left,
				why: () =>
					regained !== undefined
						? `its quest claims it again: ${regained}`
						: left && offer.unpushed
							? "it left the branch and head it was read at"
							: undefined,
			},
		);
	}
}

/** Keeps an ended tree its rules offered, for a run with time to take it. */
function leftForTheNextRun(
	tree: HeldTree,
	outcome: SweepOutcome,
	left: Set<string>,
): void {
	left.add(resolved(tree.path));
	outcome.kept.push({
		path: tree.path,
		why:
			outcome.stoodDownFor === undefined
				? "the run stopped judging to end inside its unit, so the next run judges it"
				: `the run stood down for ${outcome.stoodDownFor}, so the next run judges it`,
	});
	outcome.endedLeft = (outcome.endedLeft ?? 0) + 1;
}

/**
 * Whether a worktree's HEAD is still `branch`, at `commit`. A tree that
 * can't say is not.
 */
async function stillAt(
	exec: Exec,
	path: string,
	branch: string,
	commit: string,
): Promise<boolean> {
	const git = (...args: string[]) =>
		exec("git", ["-C", path, "--no-optional-locks", ...args]);
	const ref = await git("symbolic-ref", "--quiet", "HEAD");
	const head = await git("rev-parse", "HEAD");
	return (
		ref.code === 0 &&
		head.code === 0 &&
		ref.stdout.trim() === `refs/heads/${branch}` &&
		head.stdout.trim() === commit
	);
}

/**
 * Whether a live session works in a tree a quest claims, asked again
 * just before it goes: the sessions' records and hosts' rosters are read
 * afresh, and so are the processes when the machine has a reader for
 * them. The node is not asked again: it was as the run began, its
 * reader may take longer than a record's lock is left alone, and a
 * session that took the tree up since runs here, where these show it. A reader that can't say keeps the tree, and says so apart from a
 * session's taking it up; with no reader at all, the records and rosters
 * alone decide.
 */
async function takenUpAgain(
	deps: SweepDeps,
	tree: HeldTree,
	everyRecord = false,
): Promise<"taken up" | "left" | "can't say"> {
	// Asked of every record at its path where its provider is about to
	// be told its sessions ended: twins filed under two keys may name
	// different sessions, and the word was judged over them all.
	const records = everyRecord
		? deps.memory.recall().filter((one) => one.path === tree.path)
		: [];
	const asked = records.length > 0 ? records : [tree];
	if ((await treesInUseHere(deps, asked)).length > 0) return "taken up";
	if (deps.busyAmong === undefined) return "left";
	const path = resolved(tree.path);
	const busy = await deps.busyAmong([path]);
	if (busy === undefined) return "can't say";
	return busy.has(path) ? "taken up" : "left";
}

/**
 * The remote-tracking branch of the tree's own `branch` holding its
 * commit, for its log line, when trunk doesn't hold it. Read from the
 * refs the tree already has, never fetched: a fetch costs time and fails
 * inside the agent fence. Only its own branch is asked, never every
 * remote branch: on 3 December a sweep asking World's every remote
 * branch, a tree at a time, read 17 GB from the disk in 11 minutes while
 * Joel worked. A tree with no branch, or held only under another name,
 * is logged with no remote named.
 */
async function remoteHolding(
	exec: Exec,
	path: string,
	branch: string | undefined,
): Promise<string | undefined> {
	if (branch === undefined) return undefined;
	const found = await exec("git", [
		"-C",
		path,
		"for-each-ref",
		"--count=1",
		"--contains=HEAD",
		"--format=%(refname:short)",
		`refs/remotes/*/${branch}`,
	]);
	const name = found.stdout.trim();
	return found.code === 0 && name !== "" ? name : undefined;
}

/**
 * Take a snapshot a live session holds and nothing has used since
 * `idle.usedAt`, as {@link takeBack} does, unless a session asks for it
 * meanwhile. Logged with its sessions and commit, so the session that
 * asks for it again can be told why it is cut afresh.
 */
async function takeIdle(
	deps: SweepDeps,
	facts: ProcessFacts,
	idle: IdleSnapshot,
	now: number,
	outcome: SweepOutcome,
): Promise<void> {
	const { tree, commit, usedAt } = idle;
	const main = await mainCheckoutOf(deps.exec, tree.path);
	if (main === undefined) return;
	const hours = Math.floor((now - usedAt) / 3_600_000);
	const sessions = tree.sessions?.length
		? { sessions: [...tree.sessions] }
		: {};
	const why = `unused for ${hours} h while its session stayed open`;
	let unread = false;
	await takeBack(
		deps,
		facts,
		main,
		tree,
		{ path: tree.path, ...sessions, commit, why },
		outcome,
		// Who works in it, then its git and folder, are read again under the
		// lock just before the move, since the takes before it may have
		// taken minutes. A reading that can't say keeps it. The walk of
		// every process holds the lock for under a second, and lsof on a
		// Mac for about two and a half and never past five, where an ask
		// waits ten.
		(take) =>
			deps.memory.whileUnusedSince(
				tree.path,
				usedAt,
				async () => {
					const path = resolved(tree.path);
					const busy = await deps.busyAmong?.([path]);
					unread = busy === undefined;
					return (
						busy !== undefined &&
						!busy.has(path) &&
						lastUsed(tree, deps.memory.askedAt(tree.path, tree.identity.key)) <=
							usedAt &&
						// Judged by its own record alone, as whileUnusedSince is: one
						// filed beside it under another key isn't its to ask after.
						take(() => true)
					);
				},
				// Its own record only, read and removed by name, so a run of
				// hundreds of takes never lists the records folder for one.
				tree.identity.key,
			),
		{ unread: () => unread },
	);
}

/**
 * Take a worktree a live session left clean, its branch holding all it
 * has, on a remote or only in a checkout with no origin, as
 * {@link takeIdle} takes a snapshot, keeping its branch at its head for
 * as long as a session its record names lives, so asking for it again
 * checks out the same branch and head. Who works in it, its use and what
 * only it holds are read again under its record's lock.
 */
async function takeIdleWorktree(
	deps: SweepDeps,
	facts: ProcessFacts,
	idle: IdleWorktree,
	now: number,
	outcome: SweepOutcome,
	keptDir: string,
): Promise<void> {
	const { tree, branch, commit, remote, copies, usedAt } = idle;
	const main = await mainCheckoutOf(deps.exec, tree.path);
	if (main === undefined) return;
	const hours = Math.floor((now - usedAt) / 3_600_000);
	const sessions = [...(tree.sessions ?? [])];
	const why = `unused for ${hours} h while its session stayed open, its branch ${remote === undefined ? "kept in its checkout, which no remote holds" : `on ${remote}`}`;
	const taken = outcome.taken.length;
	let unread = false;
	// The note goes in first, so a sweep cut off mid-take leaves the branch
	// kept, and comes out again when the tree stays.
	const unkeep = keepBranch(keptDir, {
		checkout: main,
		branch,
		commit,
		path: tree.path,
		sessions,
		takenAt: now,
	});
	try {
		await takeBack(
			deps,
			facts,
			main,
			tree,
			{
				path: tree.path,
				branch,
				...(sessions.length > 0 ? { sessions } : {}),
				commit,
				...(remote === undefined ? { unpushed: true } : { remote }),
				why,
			},
			outcome,
			(take) =>
				deps.memory.whileUnusedSince(
					tree.path,
					usedAt,
					async () => {
						const path = resolved(tree.path);
						const busy = await deps.busyAmong?.([path]);
						unread = busy === undefined;
						return (
							busy !== undefined &&
							!busy.has(path) &&
							lastUsed(
								tree,
								deps.memory.askedAt(tree.path, tree.identity.key),
							) <= usedAt &&
							(await stillNothingOnlyHere(deps.exec, tree.path, {
								branch,
								commit,
								...(remote === undefined ? {} : { remote }),
								...(copies === undefined ? {} : { copies }),
							})) &&
							// Its own record alone, as above.
							take(() => true)
						);
					},
					tree.identity.key,
				),
			{ keepBranch: true, unread: () => unread },
		);
	} finally {
		// Undone only while the tree stands where it was: one moved aside
		// whose leftovers wouldn't all go has left its path all the same,
		// and its session still needs its branch and the telling.
		if (outcome.taken.length === taken && existsSync(tree.path)) unkeep();
	}
}

/**
 * Move a tree aside under its record's lock, then remove it, with no git
 * command that reads every worktree but a merged branch's drop (see
 * `sweep-take.ts`). A removal git
 * would refuse puts the tree and its record back as they were. `guard`
 * runs the move only while the tree may go: by default, while every
 * session its record names has ended.
 */
async function takeBack(
	deps: SweepDeps,
	facts: ProcessFacts,
	main: string,
	tree: HeldTree,
	taken: SweptTree,
	outcome: SweepOutcome,
	guard: (
		take: (unheld: () => boolean) => Promise<boolean>,
	) => Promise<HeldTree | undefined> = (take) =>
		deps.memory.whileUnheld(tree.path, take, facts),
	how: {
		keepBranch?: boolean;
		unread?: () => boolean;
		left?: () => boolean;
		/** Why the guard kept it, when it read a reason of its own. */
		why?: () => string | undefined;
		/**
		 * Set for a tree kept for `why`, work only it holds: that work is
		 * put aside whole once the tree is moved, in git's status' place,
		 * and the tree goes only where it was. `kept` hears why it wasn't,
		 * and whether that is no verdict to remember: time alone lifts
		 * it, or git gave no answer.
		 */
		aside?: {
			why: string;
			stillSince: number;
			now: number;
			/** Set for a tree a quest claimed, as {@link AsideAsk.claim}. */
			claim?: { quests: readonly string[]; by: string };
			kept: (why: string, settles: boolean) => Promise<void>;
		};
	} = {},
): Promise<void> {
	const aside = `${tree.path}.going-${randomBytes(4).toString("hex")}`;
	let moveRefused: string | undefined;
	let moved: MovedAside | undefined;
	let forgotten: HeldTree | undefined;
	try {
		forgotten = await guard(async (unheld) => {
			// Asked again just before the move: the guard may have awaited
			// seconds of readings, and a session may have filed a twin since.
			if (!unheld()) return false;
			const move = moveAside(tree.path, aside, main);
			if (typeof move === "string") moveRefused = move;
			else moved = move;
			return moved !== undefined;
		});
	} catch (error) {
		// A refused move may have left the tree aside, which its refusal
		// says and a kept tree's line, for the locks' fault after it, would
		// hide.
		if (moveRefused !== undefined && unjudged(error)) {
			outcome.refused.push({ path: tree.path, why: moveRefused });
			return;
		}
		if (!keptUnjudged(tree, error, outcome)) throw error;
		return;
	}
	if (forgotten === undefined || moved === undefined) {
		// A refused move that left the tree aside is a refusal still: it
		// says where the tree is, which a kept tree's line would hide.
		if (
			moveRefused !== undefined &&
			how.aside !== undefined &&
			existsSync(tree.path)
		) {
			// It stands where it was, kept as it was before this was tried.
			const why = `${how.aside.why}${NOT_ASIDE}${moveRefused}`;
			await how.aside.kept(why, false);
			outcome.kept.push({ path: tree.path, why });
		} else if (moveRefused !== undefined) {
			outcome.refused.push({ path: tree.path, why: moveRefused });
		} else {
			// A reading that couldn't say, as when lsof is cut at its limit,
			// is told apart from a session at work there, so a log that
			// keeps saying it shows the reader failing, not the sessions.
			outcome.kept.push({
				path: tree.path,
				why:
					how.why?.() ??
					(how.unread?.()
						? "the machine can't say which processes hold it"
						: how.left?.()
							? "it left the merged pull request's head since it was judged"
							: "a session took it up again"),
			});
		}
		return;
	}
	// Noted before its work is touched, so a run that ends from here
	// until the note is cleared has the next one put all of it back.
	const going = dirname(deps.lockPath);
	const away = moved;
	const record = forgotten;
	const asked = how.aside;
	const put =
		asked === undefined
			? undefined
			: await Promise.resolve()
					.then(() => {
						noteGoing(going, { tree: record, moved: away });
						return putAside(deps.exec, {
							tree: away.aside,
							gitDir: away.gitDir,
							main,
							path: tree.path,
							why: asked.why,
							stillSince: asked.stillSince,
							now: asked.now,
							...(asked.claim === undefined ? {} : { claim: asked.claim }),
						});
					})
					// A throw is no verdict on the tree either.
					.catch((error: unknown) => ({
						kept: messageOf(error),
						unanswered: true as const,
					}));
	const kept =
		put === undefined
			? await whyGitKeeps(deps.exec, moved.aside)
			: "kept" in put
				? `${how.aside?.why}${NOT_ASIDE}${put.kept}`
				: undefined;
	if (kept !== undefined) {
		const back = putBack(moved, tree.path);
		const why = back.why === undefined ? kept : `${kept}; ${back.why}`;
		if (!back.home) {
			// Said here, where it is left, so no later run tries again.
			if (asked !== undefined) clearGoing(going);
			outcome.refused.push({ path: tree.path, why });
			return;
		}
		// A tree at its own path keeps its record, whatever else went wrong,
		// so its sessions and the next sweep still know it.
		try {
			deps.memory.remember(forgotten);
			if (asked !== undefined) clearGoing(going);
			// One whose work wasn't put aside is kept as it was before, not
			// refused: nothing of it was to go until its work was held.
			if (put !== undefined && "kept" in put && back.why === undefined) {
				outcome.kept.push({ path: tree.path, why });
				await how.aside?.kept(why, "settles" in put || "unanswered" in put);
			} else {
				outcome.refused.push({ path: tree.path, why });
			}
		} catch (error) {
			if (asked !== undefined) clearGoing(going);
			outcome.refused.push({
				path: tree.path,
				why: `${kept}; it is back, but its record can't be written again: ${messageOf(error)}`,
			});
		}
		return;
	}
	// Read-only module caches refuse a plain removal, as they refuse git's,
	// which forgets the tree all the same: what is left stays aside, as
	// git's remove left it, and the refusal says where.
	// Its work is held, so what is left of it is the remover's alone.
	if (asked !== undefined) clearGoing(going);
	const stays = await removeAside(moved);
	if (stays !== undefined) {
		// What is left aside holds nothing the ref doesn't, which the
		// refusal says, so nobody keeps the leftovers for their work.
		if (put === undefined || "kept" in put) {
			outcome.refused.push({ path: tree.path, why: stays });
			return;
		}
		outcome.refused.push({
			path: tree.path,
			why: `${stays}; its work is held by ${put.ref}`,
			aside: put.ref,
			asideIn: main,
		});
		return;
	}
	const gone =
		taken.branch !== undefined &&
		how.keepBranch !== true &&
		(await dropMergedBranch(deps.exec, main, taken.branch));
	const held =
		put === undefined || "kept" in put
			? taken
			: {
					...taken,
					...(put.branch === undefined
						? { commit: put.head }
						: { branch: put.branch }),
					aside: put.ref,
					asideIn: main,
				};
	outcome.taken.push(gone ? { ...held, branchGone: true } : held);
	// Counted apart from a tree the word took outright.
	if (asked?.claim !== undefined && outcome.node !== undefined) {
		outcome.node.asideClaimSpent = (outcome.node.asideClaimSpent ?? 0) + 1;
	}
}

/**
 * Keep `tree` when `error` is another process holding its record's lock
 * past the wait, or its records unreadable just as they were to say who
 * holds it, saying whether it did. Either keeps that tree alone: ending a
 * run of hundreds there would cost the outside stamp and send the hosts
 * back to sweeping on their own threads, as one did 40 minutes into a
 * run on 22 November.
 */
function keptUnjudged(
	tree: HeldTree,
	error: unknown,
	outcome: SweepOutcome,
): boolean {
	if (!unjudged(error)) return false;
	outcome.kept.push({ path: tree.path, why: messageOf(error) });
	return true;
}

/** Whether `error` left who holds a tree unknown, rather than a bug. */
function unjudged(error: unknown): boolean {
	return isLockHeld(error) || error instanceof RecordsUnreadable;
}

/** The branch trunk is, as the remote names it, else main. */
async function trunkOf(exec: Exec, main: string): Promise<string> {
	const head = await exec("git", [
		"-C",
		main,
		"symbolic-ref",
		"-q",
		"--short",
		"refs/remotes/origin/HEAD",
	]);
	if (head.code === 0 && head.stdout.trim() !== "") return head.stdout.trim();
	const remote = await exec("git", [
		"-C",
		main,
		"rev-parse",
		"-q",
		"--verify",
		"refs/remotes/origin/main",
	]);
	return remote.code === 0 ? "origin/main" : "main";
}

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
