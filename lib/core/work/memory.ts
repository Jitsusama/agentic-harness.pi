/**
 * Remembering the trees a session cut, so the next session can find them.
 *
 * The broker held its trees in an array, which is correct for exactly as long as
 * the process lives. A worktree outlives the process by design, so the next
 * session opened with the trees still on disk, git still tracking them, and
 * every verb answering "no held tree": not merely a listing that forgot, but
 * commits stranded in a directory the tool could no longer reach, releasable
 * only through the `git worktree` call the guide tells you never to make.
 *
 * No test could see it. A test builds a broker and uses it, which is one
 * process; the fault needs two.
 *
 * The directory stays the source of truth for whether a tree exists, and this
 * only supplies the identity a directory name cannot faithfully carry. When the
 * two disagree the directory wins, because somebody who deletes a tree by hand
 * has said something and a stale record has not.
 *
 * A record also says who cut it, which is a later addition and the reason
 * anything is ever reclaimed. Without it "remembered" and "held" were one set,
 * so every tree ever cut answered "something still holds it" forever: measured
 * at 59 records and 649MB on one machine, growing by a snapshot per review
 * round.
 *
 * Long because the records are read two ways, on the thread for a first
 * answer and off it for a host whose conversations share one loop, and both
 * readers parse one record format and judge it by the same rules: a change to
 * what a record holds, or to who still holds it, is a change to both.
 */

import { randomBytes } from "node:crypto";
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { access, readdir, readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { isGone, isPassingFault } from "../../internal/files/errno.ts";
import { processGlobal } from "../../internal/process/process-global.ts";
import {
	askedOnceWithTicks,
	holderStanding,
	inItsSpace,
	type SpacedOwner,
	tickedOwnerNow,
	tickedStanding,
	tickFacts,
} from "../../internal/process-ticks.ts";
import { withFileLock } from "../internal/file-lock.ts";
import {
	isOwner,
	type Owner,
	ownerNow,
	type ProcessFacts,
	sameProcess,
	systemFacts,
} from "../process/index.ts";
import { hosted, sessionOwner } from "../session/index.ts";
import type { HeldTree, TreeProvider } from "./broker.ts";
import type { GoingMark } from "./going.ts";
import { lockRuns, type RemovalLock, removalLock } from "./sweep-lock.ts";
import { saysTreeStands } from "./tree-ended.ts";

/** Somewhere to write down what was cut. */
export interface TreeMemory {
	/** Write a tree down, so a later session can find it. */
	remember(held: HeldTree): void;
	/**
	 * Write a tree down as held by this session.
	 *
	 * Separate from `remember`, which stays exactly as literal as it was: a
	 * caller replaying a record, or a test constructing one, must be able to
	 * write what it means rather than have this process's identity stamped
	 * over it.
	 *
	 * Throws {@link TreeGoing}, writing nothing, while a running sweep is
	 * removing the tree; a mark whose sweep has ended is dropped, since
	 * that removal stopped and the tree may be taken up again.
	 *
	 * Dated as an ask unless `how.asked` is false, as for a listing that
	 * only names the tree: then a record already naming this session is
	 * left unwritten, and one that doesn't gains it with its use and its
	 * file's time kept, so naming a tree never keeps it from an idle sweep.
	 *
	 * What the record says of how the tree `arrived` is the held key's
	 * own record's as read under the lock, never `held`'s: a caller's
	 * copy read before the lock would write an older word back. Only
	 * where no such record stands is `held`'s kept. `how.arrived`
	 * changes it there: handed what that record says, or nothing, it
	 * answers what is written, and nothing writes none. It is asked
	 * only where a record is written, so never of a tree only named
	 * whose record is left as it is.
	 */
	rememberHeldByUs(
		held: HeldTree,
		facts?: ProcessFacts,
		how?: { asked?: boolean; arrived?: (was: unknown) => unknown },
	): Promise<void>;
	/** Forget one, once it has genuinely gone. */
	forget(path: string): void;
	/**
	 * Every tree written down that is still on disk, and any a sweep is
	 * removing, marked as going, until that sweep ends the removal.
	 */
	recall(): readonly HeldTree[];
	/**
	 * Those a running session still holds.
	 *
	 * Distinct from `recall`, which must keep returning a dead session's
	 * trees: reusing the snapshot a finished round left behind is the point
	 * of a shareable tree, and it is what lets six reviewers of one commit
	 * share one directory. This is the narrower question tidy asks, and only
	 * tidy: whether taking the directory away would pull it out from under
	 * somebody.
	 *
	 * `untold` is told each tree held though no holder of it was seen
	 * running, since one couldn't be told ended; `spaceless` where that
	 * is only because a holder's record names no pid namespace and this
	 * reader, outside the machine's first, can't say whether it ended.
	 */
	heldNow(
		facts?: ProcessFacts,
		untold?: (tree: HeldTree, spaceless: boolean) => void,
	): Promise<readonly HeldTree[]>;
	/**
	 * Those whose record does not say who cut them.
	 *
	 * A subset of what `heldNow` returns, since an unattributable tree is
	 * counted as held: this names them so a caller can report them as the
	 * decision they are rather than as a claim somebody made.
	 */
	unattributed(): readonly HeldTree[];
	/**
	 * Who else is standing in this tree, this session excluded.
	 *
	 * Only holders still running count, since a dead one is not
	 * somebody a release has to be careful of. Empty for a tree nobody
	 * else holds and for one whose record names nobody, which is right
	 * for a release: the caller asked to take its own tree down, and
	 * only another live session is a reason not to.
	 */
	otherHolders(path: string, facts?: ProcessFacts): Promise<readonly Owner[]>;
	/**
	 * The paths of those trees whose records name this session as a
	 * holder, read from the trees as given rather than from disk, so a
	 * listing pays one identity probe however long it is. A session
	 * resumed after a restart is named again by `reownSession`, so its
	 * own trees are found here though this process cut none of them.
	 */
	heldByUs(
		trees: readonly HeldTree[],
		facts?: ProcessFacts,
	): Promise<ReadonlySet<string>>;
	/**
	 * The paths of those trees whose own records, in one reading of the
	 * folder made now, stand, are marked by no removal, and already name
	 * this session as a listing would write them: this holder among their
	 * owners and each session it carries among theirs. A listing has
	 * nothing to write for these and nothing to read again, so it reads
	 * the folder once for them all, where holding each read it three
	 * times.
	 */
	namingUs(
		trees: readonly HeldTree[],
		facts?: ProcessFacts,
	): Promise<ReadonlySet<string>>;
	/** Take this session off a tree's record, leaving the record. */
	forgetUsAsHolder(path: string, facts?: ProcessFacts): Promise<void>;
	/**
	 * Run `take` on a tree this session gives back, but only while no
	 * other running session holds it, and forget its record once `take`
	 * has run; while one does, take this session off the record instead
	 * and leave the tree. Answers how many others hold it, 0 once taken.
	 *
	 * Judged under the record's lock, as {@link whileUnheld} judges, so a
	 * session that joined the tree since the caller looked is seen, and
	 * `take` must be as quick: a move, never a removal. A `take` that
	 * throws keeps the record, and the throw goes on to the caller. A
	 * tree with no record names nobody else, so `take` runs as it is; one
	 * whose record went while this waited for its lock was given back by
	 * another session, and what stands there now may be a new cut's, so
	 * `take` doesn't run and this throws {@link RecordWent}.
	 */
	whileHeldAlone(
		path: string,
		take: () => Promise<void>,
		facts?: ProcessFacts,
	): Promise<number>;
	/**
	 * Run `take`, a provider's removal, on a tree this session gives back,
	 * but only while no other running session holds it, and forget its
	 * records once `take` has run; while one does, take this session off
	 * the record instead and leave the tree. Answers how many others hold
	 * it, 0 once taken.
	 *
	 * Judged under the locks of every record at the path, which are then
	 * marked as going before the locks are let go, so a session asking for
	 * the tree while `take` runs waits or is refused rather than taking it
	 * up and having it removed from under it: judged and then acted on
	 * outside the lock, as a release once was, that stayed open. `take`
	 * runs outside the locks, since a removal can take minutes. One that
	 * throws puts the records back as they stood, and the throw goes on. A
	 * tree with no record, one another removal has marked, or one this
	 * process can't mark, as when the machine won't say when it started,
	 * has `take` run as it is and its records forgotten after.
	 */
	releaseHeldAlone(
		path: string,
		take: () => Promise<void>,
		facts?: ProcessFacts,
	): Promise<number>;
	/**
	 * Run `take` on a tree only while every session each of its records
	 * names has ended, and forget them once `take` says the tree is out of
	 * the way.
	 *
	 * Judged again under the locks of every record at the path, the ones a
	 * session taking the tree up writes its claim under, so a session that
	 * took it up since the caller looked, under any key, is seen and the
	 * tree is left alone. A record filed under a key not locked here, while
	 * the records were judged, is a session's whose write this can't hold
	 * off, so the tree is left too; `take` is handed `unheld`, which says
	 * whether none has come, for a take that awaits anything to ask again
	 * just before its move. Only that record's own lock could close the
	 * last moments, and its key can't be known ahead. Those locks are
	 * held for milliseconds by everyone else and taken over at thirty
	 * seconds, so `take` must be quick: a move, never a removal. A record
	 * that names nobody is never taken, since nothing can say it is spent.
	 * Answers the record it forgot, so a caller whose next step fails can
	 * write it back, or nothing when `take` didn't run or didn't take it.
	 * Throws {@link RecordsUnreadable} when the system faults listing the
	 * records, or reading one with a fault that passes, in any of its
	 * readings, `unheld`'s included, since none can then say who holds it,
	 * or taking the records' locks, or giving them back when nothing was
	 * taken. Once `take` took it, a fault forgetting its records or giving
	 * back their locks leaves the take standing.
	 * A record file that can't be read for good reads as no record, as
	 * everywhere records are read.
	 */
	whileUnheld(
		path: string,
		take: (unheld: () => boolean) => Promise<boolean>,
		facts?: ProcessFacts,
	): Promise<HeldTree | undefined>;
	/**
	 * Mark a tree's records going, as {@link holdWhileUnheld} does, whoever
	 * holds it, but only while no session has asked for it after `since`:
	 * no record at its path used or written after it, and none already
	 * marked by another removal. For a snapshot another provider cut that a
	 * live session pinned and left, which can't be moved aside and whose
	 * removal takes longer than a record's lock may be held: marked, a
	 * session asking for it waits for the removal and cuts afresh. Answers
	 * and throws as {@link holdWhileUnheld} does.
	 */
	holdWhileUnasked(
		path: string,
		lock: RemovalLock,
		since: number,
		facts?: ProcessFacts,
	): Promise<HeldTree | undefined>;
	/**
	 * Make this session a tree's only holder, but only while every session
	 * its record names has ended, judged under the record's lock as
	 * {@link whileUnheld} judges it.
	 *
	 * For a tree that can't be moved aside before it is removed: every
	 * record at the path is marked as going under `lock`, the sweep's own,
	 * so while that lock stands nobody takes the tree up, a shareable one
	 * included, and a removal that takes minutes can run outside the
	 * records' locks. Answers the first record as it was, unmarked, or
	 * nothing when the tree is held, or when the machine won't say when
	 * this session started.
	 *
	 * Given the `stopped` mark the caller read, as a sweep finishing a
	 * removal that stopped does, every record at the path must still carry
	 * it (see {@link carriesMark}), or nothing is taken: a session may have
	 * finished that removal since and cut the tree afresh, and a fresh cut
	 * is a new tree, which only every gate may judge spent.
	 *
	 * Given `unaskedSince`, nothing is taken once any record at the path
	 * was asked for after it, read under the same locks: a session that
	 * filed a twin and ended since the caller last looked leaves only that
	 * ask behind, which no other gate sees. A marked record's ask is the
	 * one its mark kept, as for the marks written here.
	 *
	 * Throws {@link RecordsUnreadable}, marking nothing, when the system
	 * faults reading the records or their ask times, or taking or giving
	 * back their locks, as {@link whileUnheld} does.
	 */
	holdWhileUnheld(
		path: string,
		lock: RemovalLock,
		facts?: ProcessFacts,
		stopped?: GoingMark,
		unaskedSince?: number,
	): Promise<HeldTree | undefined>;
	/**
	 * End a removal {@link holdWhileUnheld} began: forget the tree's
	 * records, or for a removal that `failed`, leave them marked without
	 * their lock, dated as last asked for before the mark, so the mark
	 * reads as stopped and the tree is removed again before anybody takes
	 * up what the failure left. Only records still marked are touched,
	 * under their locks, since once the folder went a session may have cut
	 * the tree afresh at the same path, and that record is the new cut's.
	 * Given the lock the removal ran `under`, only the marks made under it:
	 * a mark another removal made since, after this one's lock was taken
	 * over, is that removal's to end.
	 *
	 * A removal through a `provider` whose release needs the folder (see
	 * {@link TreeProvider.releaseNeedsFolder}) that failed with the tree's
	 * folder gone is forgotten as finished all the same: nothing more can
	 * be undone from here, as git's `worktree remove` fails on a folder
	 * that is gone, so a mark left stopped would fail every finish for
	 * good. Any other removal that failed stays stopped, folder or none,
	 * since its release may undo more than the folder and finish without
	 * it, and so does one whose release never reached its provider.
	 *
	 * A removal that failed with the tree left `whole`, as its provider
	 * says of a release that removed nothing of it, has its marks
	 * cleared and each record written back naming whom it named before
	 * its mark: nothing of it is half gone, so it is the tree it was,
	 * judged through every gate by the next run, where a mark left
	 * stopped would have it released again unjudged by every sweep and
	 * every ask. That nothing of it went, by this release or by one
	 * before it, is its provider's to know before it says so.
	 *
	 * Answers whether the marked records were `forgotten`, left `stopped`
	 * or `cleared` of their marks, or none was marked.
	 */
	endGoing(
		tree: HeldTree,
		failed?: boolean,
		under?: RemovalLock,
		provider?: Pick<TreeProvider, "releaseNeedsFolder">,
		whole?: boolean,
	): Promise<GoingEnd>;
	/**
	 * Finish a removal that stopped partway, through `release`, so `tree`
	 * can be cut afresh: its records are marked as going under a lock this
	 * process makes beside them, released, and forgotten, or left marked
	 * as stopped when `release` throws, which goes on to the caller. A
	 * `release` through a `provider` whose release needs the folder that
	 * throws once the folder is gone forgets the records as
	 * {@link endGoing} does, throwing nothing, so the caller cuts the tree
	 * afresh. One that throws saying the tree stands
	 * ({@link saysTreeStands}) throws nothing either: the records are
	 * cleared of their marks, naming whom they named before the removal
	 * began, and the caller takes the tree up as it stands, unless a
	 * mark doesn't say whom it replaced, which stays stopped and throws
	 * on. Throws {@link TreeGoing} when another removal of it runs, and
	 * {@link TreeInUse}, releasing nothing, while a session that joined it
	 * since the mark still runs, or one holding a record at its path left
	 * unmarked; does nothing when none stopped. A tree a session worked in
	 * since the mark, one that joined it and has ended or one that left a
	 * record there unmarked, is reopened as {@link reopenWorked} does, and
	 * nothing is released, leaving an ordinary tree the caller takes up.
	 */
	finishGoing(
		tree: HeldTree,
		release: () => Promise<void>,
		facts?: ProcessFacts,
		provider?: Pick<TreeProvider, "releaseNeedsFolder">,
	): Promise<void>;
	/**
	 * Clear the stopped mark from every record at `tree`'s path when a
	 * session worked in the tree since the mark: one joined a marked record,
	 * or wrote a record there unmarked. The removal's judgement covered the
	 * tree as it stood when it began, not what that session left, which
	 * finished unjudged would go; so each record's mark goes, keeping its
	 * holders and ask time, and the tree is an ordinary one again, judged
	 * through every gate. Answers `reopened` when it cleared them, `in-use`,
	 * clearing nothing, while such a session still runs, and `unworked` when
	 * none stopped there, another removal of it runs, or nobody worked there
	 * since. Throws {@link RecordsUnreadable}, clearing nothing, when the
	 * system faults reading the records, or taking or giving back their
	 * locks, as {@link whileUnheld} does.
	 */
	reopenWorked(tree: HeldTree, facts?: ProcessFacts): Promise<Reopened>;
	/**
	 * Whether `tree`'s record is gone, marked as going by a removal still
	 * running, or standing otherwise, read from its own file alone, so a
	 * session waiting out a removal can look every second without reading
	 * every record on the thread. Every record at a path is marked alike,
	 * so its own file says what all of them do. A mark whose removal
	 * stopped reads as standing, which taking the tree up then refuses
	 * with {@link TreeHalfGone}.
	 */
	goingState(
		tree: HeldTree,
		facts?: ProcessFacts,
	): Promise<"gone" | "going" | "standing">;
	/**
	 * Run `take` on a tree whatever sessions hold it, but only while none
	 * has asked for it since `since`, in milliseconds since the epoch, and
	 * forget the record once `take` says the tree is out of the way.
	 *
	 * For a snapshot a live session pinned and left: judged under the
	 * record's lock, where a session asking for the tree writes its use,
	 * so one that asked since the caller looked is seen and the tree is
	 * left alone, and one asking after finds no record and cuts afresh.
	 * Its use is the later of its `usedAt` and when its record was last
	 * written (see {@link askedAt}), since code from before the dating
	 * carries a stale `usedAt` but rewrites the record on every ask.
	 * `take` must be quick, as for {@link whileUnheld}. Answers the record
	 * it forgot, or nothing when `take` didn't run or didn't take it.
	 * Given the tree's `key`, only its record's own file is read and
	 * removed, as for {@link askedAt}: listing every record three times a
	 * take, with a stat of every tree, cost a sweep taking hundreds of trees
	 * millions of reads in the folders Joel's windows wait on. A record
	 * written under another name then reads as none, which keeps its tree.
	 * Another record naming the same path is left: none names a git
	 * snapshot (the paths two records share are World's, under its two
	 * keys), and one would read as live again only were the path cut anew.
	 */
	whileUnusedSince(
		path: string,
		since: number,
		take: () => Promise<boolean>,
		key?: string,
	): Promise<HeldTree | undefined>;
	/**
	 * When the record of the tree at `path` was last written, in
	 * milliseconds since the epoch: every session's every ask rewrites
	 * it, on whatever code it runs. Nothing when there is no record, or
	 * its file can't be read. Given the tree's `key`, its record's own
	 * file is read and no other: a sweep dates every held snapshot, and
	 * listing every record for each read the folder hundreds of
	 * thousands of times on the host's thread. A record written under
	 * another name then reads as undated, which keeps its tree.
	 */
	askedAt(path: string, key?: string): number | undefined;
	/**
	 * Make `session` the holder of every tree a record says it holds, as
	 * the process it runs in now, and answer how many records changed.
	 *
	 * A session outlives its process: resumed after a restart, it runs in
	 * a new one while its records still name the old, which reads as
	 * ended to anything judging by owners. Each record with an owner
	 * naming this session drops the owners naming it and those whose
	 * process is gone, and gains this one, under the record's lock. A
	 * record already naming only live holders and this one is left as it
	 * is. Plain pi names no session on an owner, so only hosted records
	 * follow. A record that can't be rewritten keeps its old owner while
	 * the rest follow, and then the answer rejects, saying how many were
	 * left and why the first was.
	 */
	reownSession(session: string, facts?: ProcessFacts): Promise<number>;
}

/**
 * How {@link TreeMemory.endGoing} left a removal's records: forgotten,
 * left marked as stopped, cleared of their marks, or none was marked
 * to end.
 */
export type GoingEnd = "forgotten" | "stopped" | "cleared" | "unmarked";

/** What {@link TreeMemory.reopenWorked} found of a stopped removal. */
export type Reopened = "reopened" | "in-use" | "unworked";

/** How many times a listing the directory changed under is read again. */
const LISTING_TRIES = 8;

/** How many records a reading off the thread reads at once. */
const READS_AT_ONCE = 16;

/**
 * A tree whose record went while its lock was awaited: another session
 * gave it back first, and what stands there now may be a new cut's, so
 * it is left untouched.
 */
export class RecordWent extends Error {
	constructor() {
		super(
			"its record went while this waited for its lock, so another session gave it back first, and what stands there now may be a new cut's",
		);
		this.name = "RecordWent";
	}
}

/**
 * A take whose tree's records couldn't be read to say whether a session
 * holds it, so it didn't run: a caller keeps the tree for a later sweep,
 * in the fault's own words, as it keeps one whose lock is held.
 */
export class RecordsUnreadable extends Error {
	constructor(cause: unknown) {
		super(
			`its records couldn't be read to say whether a session holds it: ${cause instanceof Error ? cause.message : String(cause)}`,
			{ cause },
		);
		this.name = "RecordsUnreadable";
	}
}

/**
 * Whether `error` is one the system raised, as a failed read of a folder
 * or a file is, rather than a bug's: only those carry an errno number.
 * Node's own errors for a bad call carry an ERR_ code but no errno.
 */
function isSystemFault(error: unknown): boolean {
	return (
		error instanceof Error &&
		typeof (error as NodeJS.ErrnoException).code === "string" &&
		typeof (error as NodeJS.ErrnoException).errno === "number"
	);
}

/**
 * What `read` answers, a reading of a tree's records that says whether a
 * session holds it: a fault the system raised in it throws
 * {@link RecordsUnreadable}, for the caller to keep the tree. Anything
 * else, a bug's, is thrown as it came.
 */
function holdersRead<T>(read: () => T): T {
	try {
		return read();
	} catch (error) {
		if (isSystemFault(error)) throw new RecordsUnreadable(error);
		throw error;
	}
}

/**
 * A tree a running sweep is removing, which no session may take up: the
 * asker waits for its record to go and cuts it afresh.
 */
export class TreeGoing extends Error {
	/** The tree being removed. */
	readonly path: string;

	constructor(path: string) {
		super(
			`${path} is being removed by a sweep, so it is cut afresh once its record goes`,
		);
		this.name = "TreeGoing";
		this.path = path;
	}
}

/**
 * A tree whose removal stopped partway, by a sweep that ended mid-way or
 * a release that failed: what stands there may be half undone, so it is
 * removed again before anybody takes it up.
 */
export class TreeHalfGone extends Error {
	/** The tree left part-removed. */
	readonly path: string;

	constructor(path: string) {
		super(
			`${path} was left part-removed by a sweep that stopped, so it is removed and cut afresh`,
		);
		this.name = "TreeHalfGone";
		this.path = path;
	}
}

/**
 * A tree whose removal stopped partway that a session from before marks
 * joined since and still works in: finishing the removal would pull the
 * tree out from under it, so it is left until that session ends.
 */
export class TreeInUse extends Error {
	/** The tree left part-removed and joined. */
	readonly path: string;
	/** The processes of the sessions working in it. */
	readonly pids: readonly number[];

	constructor(path: string, pids: readonly number[]) {
		super(
			`${path} was left part-removed, and a session joined it since and still works there (pid ${pids.join(", ")}), so it is finished only once that session ends`,
		);
		this.name = "TreeInUse";
		this.path = path;
		this.pids = pids;
	}
}

/**
 * A tree a sweep was still removing when a session's wait for it ran
 * out. Asking again at once under the same identity waits on the same
 * removal, so a caller with another way to the work takes it instead.
 */
export class TreeStillGoing extends Error {
	/** The tree still being removed. */
	readonly path: string;

	constructor(path: string, waitedMs: number) {
		const span =
			waitedMs < 60_000
				? `${Math.round(waitedMs / 1000)} seconds`
				: `${Math.round(waitedMs / 60_000)} minutes`;
		super(
			`${path} is still being removed by a sweep after ${span}, so ask for it again once that ends`,
		);
		this.name = "TreeStillGoing";
		this.path = path;
	}
}

/**
 * Whether `error` is a {@link TreeStillGoing}, told by its name. An
 * extension holds its own copy of this module while the broker that throws
 * comes over the event bus from another, so `instanceof` would miss it.
 */
export function isTreeStillGoing(error: unknown): boolean {
	return error instanceof Error && error.name === "TreeStillGoing";
}

/** Whether a value read off disk names a removal's lock. */
function isRemovalLock(lock: unknown): lock is RemovalLock {
	return (
		typeof lock === "object" &&
		lock !== null &&
		"path" in lock &&
		typeof lock.path === "string" &&
		"id" in lock &&
		typeof lock.id === "string"
	);
}

/**
 * Whether a record's mark, read off disk, where anybody may write, is
 * one this code wrote whose removal's lock still stands, held by the
 * process that marked it. Its age counts for nothing: a sweep's lock
 * lives in time the machine is awake, and a mark dated by the clock
 * ended mid-removal across a long sleep. A mark with no lock is one a
 * failed removal left, which stands no longer.
 */
function markStands(going: unknown): going is GoingMark {
	if (typeof going !== "object" || going === null) return false;
	const at = "at" in going ? going.at : undefined;
	const by = "by" in going ? going.by : undefined;
	const lock = "lock" in going ? going.lock : undefined;
	if (typeof at !== "number" || !Number.isFinite(at) || !isOwner(by)) {
		return false;
	}
	return isRemovalLock(lock) && lockRuns(lock, by.pid);
}

/**
 * Whether a record is marked as going by a removal still running: its
 * lock stands, held by the process that marked it, judged by its start
 * too, so a pid used again isn't taken for it. Any other mark was left
 * by a removal that stopped partway.
 */
async function goingNow(
	tree: HeldTree | undefined,
	facts: ProcessFacts,
): Promise<boolean> {
	const going: unknown = tree?.going;
	if (!markStands(going)) return false;
	const once = askedOnceWithTicks(facts === systemFacts ? tickFacts : facts);
	return (await tickedStanding(going.by, once)) !== "gone";
}

/**
 * Refuse to take up the tree at `path` while any of `records` there is
 * marked: with {@link TreeGoing} while its removal runs, or with
 * {@link TreeHalfGone} once it stopped. Every record at a path is judged,
 * since World keeps two under two keys for one tree.
 */
async function refuseWhileMarked(
	records: readonly HeldTree[],
	path: string,
	facts: ProcessFacts,
): Promise<void> {
	const marked = records.filter(
		(tree) => tree.path === path && tree.going !== undefined,
	);
	for (const tree of marked) {
		if (await goingNow(tree, facts)) throw new TreeGoing(path);
	}
	if (marked.length > 0) throw new TreeHalfGone(path);
}

/**
 * Whether `tree` still carries the mark `read`, made by the same removal:
 * dated alike, or made by the same process. One removal marks a path's
 * twins one after another, so their dates may differ by a millisecond,
 * while their remover is the same. A record unmarked, or marked by
 * another removal, carries none of it.
 */
export function carriesMark(tree: HeldTree, read: GoingMark): boolean {
	const going: unknown = tree.going;
	if (typeof going !== "object" || going === null) return false;
	if ("at" in going && going.at === read.at) return true;
	const by = "by" in going ? going.by : undefined;
	return (
		isOwner(by) &&
		isOwner(read.by) &&
		by.pid === read.by.pid &&
		sameProcess(by.startedAt, read.by.startedAt)
	);
}

/**
 * `tree` marked as going under `lock` by the process `by`, held by `us`
 * alone, and knowing when it was last `asked` for before the mark.
 */
function markedGoing(
	tree: HeldTree,
	us: Owner,
	by: Owner,
	lock: RemovalLock,
	asked: number | undefined,
): HeldTree {
	const { going: before, sessions, ...rest } = tree;
	const at = Date.now();
	// Whom an earlier mark replaced stands: marked over, as a stopped
	// removal is to be finished, the record names only that remover.
	// A mark from before this was kept says nobody, and none is made
	// up for it: its record names whoever finishes it, never whom the
	// first mark replaced.
	const was =
		before === undefined
			? {
					owners: Array.isArray(tree.owners) ? [...tree.owners] : [],
					...(Array.isArray(sessions) ? { sessions: [...sessions] } : {}),
				}
			: before.was;
	const going: GoingMark = {
		at,
		by,
		holder: us,
		...(asked === undefined ? {} : { asked }),
		...(was === undefined ? {} : { was }),
		lock,
	};
	return { ...rest, owners: [us], going };
}

/**
 * Those a marked record names who joined it since the mark: anyone but
 * its remover, whether by process, by the holder the mark wrote, or by
 * that holder's conversation, which a host resumed after a restart
 * names again under a new process. This code refuses a marked tree to
 * every session, so only code from before marks wrote these, joining a
 * tree it took to be free.
 */
function joinedSinceMark(tree: HeldTree): readonly Owner[] {
	const going: unknown = tree.going;
	if (typeof going !== "object" || going === null) return [];
	const by = "by" in going && isOwner(going.by) ? going.by : undefined;
	const holder =
		"holder" in going && isOwner(going.holder) ? going.holder : undefined;
	return named(tree).filter(
		(owner) =>
			!(by !== undefined && sameOwner(owner, by)) &&
			!(holder !== undefined && sameOwner(owner, holder)) &&
			!(holder?.session !== undefined && owner.session === holder.session),
	);
}

/**
 * Whether a session that joined a marked record since its mark still
 * runs, asked through `once`, so a caller judging many records asks of
 * each process once.
 */
async function joinerStands(
	tree: HeldTree,
	once: ProcessFacts,
): Promise<boolean> {
	for (const owner of joinedSinceMark(tree)) {
		if ((await holderStanding(owner, once)) !== "gone") return true;
	}
	return false;
}

/**
 * The processes of sessions still running that work in the tree a
 * stopped removal marked, asked through `once`: any that joined one of
 * its marked records since the mark, and any owner of a record at its
 * path left unmarked. The removal marks every record at the path, so an
 * unmarked one there was written since, by a session from before marks
 * that filed the tree under another key, as World files one tree under
 * two, and its owner may be working in it.
 */
async function workingSinceMark(
	trees: readonly HeldTree[],
	once: ProcessFacts,
): Promise<number[]> {
	const working = new Set<number>();
	for (const one of trees) {
		const since = one.going === undefined ? named(one) : joinedSinceMark(one);
		for (const owner of since) {
			if ((await tickedStanding(owner, once)) !== "gone") {
				working.add(owner.pid);
			}
		}
	}
	return [...working];
}

/**
 * Whether a session worked in the tree a stopped removal marked since
 * the mark: one joined a marked record, running or not, or wrote a
 * record at its path left unmarked.
 */
function workedSinceMark(trees: readonly HeldTree[]): boolean {
	return trees.some(
		(one) => one.going === undefined || joinedSinceMark(one).length > 0,
	);
}

/** What changes about a directory when an entry in it does. */
function stamp(dir: string): string | undefined {
	try {
		return stampOf(statSync(dir, { bigint: true }));
	} catch {
		return undefined;
	}
}

/** `stamp`, read off the thread. */
async function stampOff(dir: string): Promise<string | undefined> {
	try {
		return stampOf(await stat(dir, { bigint: true }));
	} catch {
		return undefined;
	}
}

/**
 * What changes about a record's file whenever what it holds does: which
 * file it is, its size and its times, with when it last changed. The
 * file is the one reading it would open, a link followed. A record is
 * never written in place, only renamed over, so a new record is a new
 * file; and a time put back by hand, as a write that isn't an ask puts
 * back when the record was last asked for, still moves the change time,
 * which nothing can set. Throws where the file can't be seen, as
 * reading it would.
 */
function fileStamp(at: string): { stamp: string; changedMs: number } {
	const seen = statSync(at, { bigint: true });
	return {
		stamp: `${seen.dev}:${seen.ino}:${seen.size}:${seen.mtimeNs}:${seen.ctimeNs}`,
		changedMs: Number(seen.ctimeNs / 1_000_000n),
	};
}

/**
 * How long a record's file must have stood unchanged before what it
 * holds is kept: past any disk's clock tick, which on some is seconds,
 * so a record written twice within one tick is never kept between the
 * two and read as the first. Git keeps its index's entries by the same
 * rule.
 */
const KEPT_ONCE_STILL_MS = 3000;

/** A directory's stamp from its stat. */
function stampOf(seen: {
	readonly ino: bigint;
	readonly mtimeNs: bigint;
	readonly ctimeNs: bigint;
}): string {
	return `${seen.ino}:${seen.mtimeNs}:${seen.ctimeNs}`;
}

/** A record this process wrote, or forgot when it holds none. */
export interface RecordWrite {
	/** Where it lands among this process's writes, counting from one. */
	readonly seq: number;
	readonly held?: HeldTree;
	/**
	 * The records this process wrote of the same tree under other keys
	 * since any reading held them, which this write stands over: one
	 * write is kept for a tree, the latest, and whoever asks what every
	 * record of a folder says needs the others too.
	 */
	readonly beside?: readonly HeldTree[];
}

// The records this process wrote or forgot, by directory and then by
// tree, the latest for each, counted in the order they landed. A reader
// that keeps a listing and refreshes it off the thread lays these over
// whatever reading it swaps in, so a reading that started before a cut
// can't hide it from the session that made it (85PKB2, 21 November).
// Process-wide because the records are the machine's, and a reader in
// any conversation answers for every one; a reader lets go of what a
// reading already holds, and what nothing reads stays one per tree.
// Beside them, each directory as the disk names it, by how a caller
// spelled it, so a writer and a reader naming one directory two ways
// (the fence asks by its real path) find the same writes.
const ourWrites = processGlobal(
	"agentic-harness.core/work/memory/written.v2",
	() => ({
		seq: 0,
		byDir: new Map<string, Map<string, RecordWrite>>(),
		canonical: new Map<string, string>(),
	}),
);

/**
 * `dir` as the disk names it, links followed, the one name its record
 * writes and listings are kept under whichever way a caller spells it.
 * Asked of the disk once a spelling; a directory not there yet is named
 * as written, and asked again once it is.
 */
export function recordDirKey(dir: string): string {
	const known = ourWrites.canonical.get(dir);
	if (known !== undefined) return known;
	try {
		const real = realpathSync(dir);
		ourWrites.canonical.set(dir, real);
		return real;
	} catch {
		// Not there yet, or not ours to see: as written, until it is.
		return resolve(dir);
	}
}

/** Note a write to the record of the tree at `path` once it has landed. */
function noteWrite(dir: string, path: string, held?: HeldTree): void {
	const at = recordDirKey(dir);
	let paths = ourWrites.byDir.get(at);
	if (paths === undefined) {
		paths = new Map();
		ourWrites.byDir.set(at, paths);
	}
	ourWrites.seq += 1;
	const beside = held === undefined ? [] : writtenBeside(paths.get(path), held);
	paths.delete(path);
	paths.set(path, {
		seq: ourWrites.seq,
		...(held ? { held } : {}),
		...(beside.length > 0 ? { beside } : {}),
	});
}

/**
 * The records `before`, the write `held` replaces, stood for that
 * `held` is not a rewrite of: those filed under another key. A write
 * that forgot the tree stood for none.
 */
function writtenBeside(
	before: RecordWrite | undefined,
	held: HeldTree,
): HeldTree[] {
	if (before?.held === undefined) return [];
	return [...(before.beside ?? []), before.held].filter(
		(one) => one.identity?.key !== held.identity?.key,
	);
}

/**
 * How many record writes this process has landed so far: a reading of
 * the directory started now finds every one of them.
 */
export function recordWritesSoFar(): number {
	return ourWrites.seq;
}

/**
 * The records this process wrote or forgot in `dir` after its write
 * `after`, by tree path, in the order they landed.
 */
export function recordWritesSince(
	dir: string,
	after: number,
): ReadonlyMap<string, RecordWrite> {
	const paths = ourWrites.byDir.get(recordDirKey(dir));
	if (paths === undefined) return new Map();
	return new Map([...paths].filter(([, write]) => write.seq > after));
}

// The writes each reading under way still lays over, by directory, as
// the last write before it began: a reading that lands meanwhile lets go
// of none after it, since the other may have listed the folder before
// they landed. Its own key, so a process holding the writes' older shape
// still finds this.
const heldWrites = processGlobal(
	"agentic-harness.core/work/memory/held-writes.v1",
	() => new Map<string, Map<symbol, number>>(),
);

/**
 * Keep this process's writes to `dir` after its write `after` until the
 * answer's call, for a reading that began then and lays them over once
 * it lands, whatever another reading lets go of meanwhile.
 */
export function holdRecordWrites(dir: string, after: number): () => void {
	const at = recordDirKey(dir);
	const held = heldWrites.get(at) ?? new Map<symbol, number>();
	heldWrites.set(at, held);
	const reading = Symbol("reading");
	held.set(reading, after);
	return () => {
		held.delete(reading);
		if (held.size === 0 && heldWrites.get(at) === held) heldWrites.delete(at);
	};
}

/**
 * Let go of the writes to `dir` up to `upTo`, which a reading now holds,
 * but for those a reading still under way holds (holdRecordWrites).
 */
export function recordWritesRead(dir: string, upTo: number): void {
	const at = recordDirKey(dir);
	const paths = ourWrites.byDir.get(at);
	if (paths === undefined) return;
	const through = Math.min(upTo, ...(heldWrites.get(at)?.values() ?? []));
	for (const [path, write] of paths) {
		if (write.seq <= through) paths.delete(path);
	}
	if (paths.size === 0) ourWrites.byDir.delete(at);
}

/** A record as it sits on disk. */
interface Written {
	identity?: HeldTree["identity"];
	path?: string;
	providerId?: string;
}

/**
 * The holders a record names, ignoring anything malformed.
 *
 * Checks that it is an array before filtering it. A record is a file
 * anybody can edit, and `owners: {}` on one of them would otherwise
 * throw out of here and take tidy and reclaim down with it: one bad
 * file, and the whole cleanup path stops for every repo.
 */
function named(tree: HeldTree): readonly Owner[] {
	const owners: unknown = tree.owners;
	if (!Array.isArray(owners)) return [];
	return owners.filter(isOwner);
}

/**
 * Whether a record names somebody and every session it names has ended.
 * A record that names nobody is never spent, since nothing can say so.
 * One a removal still runs on is its remover's, whoever else it names,
 * since in a host the conversation that marked it may close meanwhile;
 * one whose removal stopped is spent, so the next sweep finishes it,
 * unless a session that joined it since still runs.
 */
async function spent(tree: HeldTree, facts: ProcessFacts): Promise<boolean> {
	const once = askedOnceWithTicks(facts === systemFacts ? tickFacts : facts);
	if (tree.going !== undefined) {
		return !(await goingNow(tree, facts)) && !(await joinerStands(tree, once));
	}
	const owners = named(tree);
	if (owners.length === 0) return false;
	const stands = await Promise.all(
		owners.map((owner) => holderStanding(owner, once)),
	);
	return stands.every((one) => one === "gone");
}

/** Whether two records name the same conversation or plain pi process. */
function sameOwner(one: SpacedOwner, two: SpacedOwner): boolean {
	return (
		one.pid === two.pid &&
		sameProcess(one.startedAt, two.startedAt) &&
		// Two seats started in one second are each pid 2 at that start.
		(one.pidSpace === undefined ||
			two.pidSpace === undefined ||
			one.pidSpace === two.pidSpace) &&
		one.host === two.host &&
		one.session === two.session
	);
}

/** Keep plain pi fact injection while a host supplies the conversation owner. */
async function holderNow(
	facts: ProcessFacts,
	session?: string,
): Promise<Owner | undefined> {
	// Its start in ticks beside the one in milliseconds, which moves
	// with the boot clock and would end a holder across enough suspends.
	const owner = hosted()
		? await sessionOwner(session)
		: await tickedOwnerNow(facts === systemFacts ? tickFacts : facts);
	// A fence and a cloud room's seat count their own pids, so the
	// record says which namespace counted this one, a host's as a
	// plain pi's.
	return owner && inItsSpace(owner, facts);
}

/** Whether a record read back off disk says enough to be useful. */
function usable(written: Written): written is Required<Written> {
	return (
		typeof written.path === "string" &&
		typeof written.providerId === "string" &&
		typeof written.identity?.key === "string"
	);
}

/**
 * The record `written` holds, with its mark read as one: only a `going`
 * naming the owner that wrote it reads as a mark, and anything else, a
 * bare time among them, reads as none. A record is a file anybody may
 * edit, and every reader past here takes a mark for an object:
 * `"going": null` threw out of the sweep the moment it read the mark's
 * ask time, ending the whole run. A mark with no owner is one no code
 * that ships wrote; read as a stopped removal, it was finished unjudged,
 * past every gate that keeps a tree, so `"going": 0` beside a tree's
 * uncommitted work would have it released. So is one with no date, as
 * every mark this code writes is dated: its owner alone made it read as
 * a stopped removal and finished it unjudged just the same.
 */
function heldOf(written: Written): HeldTree {
	const held = written as unknown as HeldTree;
	const going: unknown = held.going;
	if (going === undefined) return held;
	if (
		typeof going === "object" &&
		going !== null &&
		!Array.isArray(going) &&
		"by" in going &&
		isOwner(going.by) &&
		"at" in going &&
		typeof going.at === "number" &&
		Number.isFinite(going.at)
	) {
		return held;
	}
	const { going: _, ...unmarked } = held;
	return unmarked;
}

/** A record found at `at` holding `text`. */
interface Found {
	readonly at: string;
	readonly held: HeldTree;
}

/**
 * The record `text` read from `at` holds, or none when it doesn't parse
 * or says too little.
 */
function parsedRecord(at: string, text: string): Found | undefined {
	try {
		const written: Written = JSON.parse(text);
		// A record we cannot read is worse than no record, because it
		// would mean a tree reported with a broken identity. Skip it and
		// leave it alone: deleting somebody's file to tidy a listing is not
		// this function's decision.
		return usable(written) ? { at, held: heldOf(written) } : undefined;
	} catch {
		// Half-written, which a concurrent write can produce. The tree is
		// still on disk and still reachable by path; only its identity is
		// lost, and next cut rewrites it.
		return undefined;
	}
}

/**
 * `fn` over each of `items`, `atOnce` running at a time, in order. Once
 * one fails, no lane takes another item: the whole is failed, and a
 * process out of descriptors opens no more for an answer thrown away.
 */
async function eachAtOnce<T, R>(
	items: readonly T[],
	atOnce: number,
	fn: (item: T) => Promise<R>,
): Promise<R[]> {
	const out: R[] = new Array(items.length);
	let next = 0;
	let failed = false;
	const lane = async (): Promise<void> => {
		while (!failed && next < items.length) {
			const at = next;
			next += 1;
			try {
				out[at] = await fn(items[at] as T);
			} catch (error) {
				failed = true;
				throw error;
			}
		}
	};
	await Promise.all(
		Array.from({ length: Math.min(atOnce, items.length) }, lane),
	);
	return out;
}

/**
 * The records a reading has read, by file name: a listing the directory
 * moved under is listed again, and only the names it holds no record
 * for are read. A file that held no record when read, gone or half
 * written, stays out, so a later listing that names it reads it again:
 * a record removed and written again at its key during one reading is
 * still found.
 */
type ReadSoFar = Map<string, Found>;

/** The names of the records in `dir`, listed off the thread. */
async function namesOff(dir: string): Promise<string[]> {
	try {
		return (await readdir(dir)).filter((name) => name.endsWith(".json"));
	} catch (error) {
		// No directory yet is no records; anything else fails the reading,
		// so a reader keeps what it had rather than swapping in none.
		if (isGone(error)) return [];
		throw error;
	}
}

/** Each of `names` that `read` lacks, read off the thread into it. */
async function readNewOff(
	dir: string,
	names: readonly string[],
	read: ReadSoFar,
): Promise<void> {
	const fresh = names.filter((name) => !read.has(name));
	const found = await eachAtOnce(fresh, READS_AT_ONCE, async (name) => {
		const at = join(dir, name);
		try {
			return parsedRecord(at, await readFile(at, "utf8"));
		} catch (error) {
			return unreadRecord(error);
		}
	});
	for (const [at, name] of fresh.entries()) {
		const one = found[at];
		if (one) read.set(name, one);
	}
}

/**
 * The records `names` name, from what was read: the last listing's
 * names when it held still, else every name any listing found.
 */
function recordsNamed(names: Iterable<string>, read: ReadSoFar): Found[] {
	return [...names].flatMap((name) => {
		const one = read.get(name);
		return one ? [one] : [];
	});
}

/**
 * What a record that failed to read counts as, read on the thread or off
 * it alike, so the two readers of one folder never disagree. A fault of
 * the moment, the process out of descriptors, fails the whole reading,
 * so a reader keeps what it had rather than a listing a tree is missing
 * from. A record gone since the listing, or one wrong in itself, a
 * folder named as a record, one nobody may read, a loop, is no record:
 * failing on it would fail every reading for as long as it stays.
 */
function unreadRecord(error: unknown): undefined {
	if (isPassingFault(error)) throw error;
	return undefined;
}

/** Whether something stands at `path`, asked off the thread. */
async function standsOff(path: string): Promise<boolean> {
	try {
		await access(path);
		return true;
	} catch {
		// Not there, or not ours to see: as existsSync answers.
		return false;
	}
}

/**
 * Every tree written down in `dir` that is still on disk, as `recall`
 * answers, read off the thread: a directory of thousands of records
 * read on it held every session in a host while it was read. Read again
 * while the directory moves, as `recall` is. A record whose tree is gone
 * is passed over but left on disk: removed here, holding no lock, after a
 * wait as long as a reading of thousands, it could be a record cut again
 * at the same key since, so removing is left to `recall` and the sweep.
 * A listing that fails rejects rather than answering none. A listing the
 * directory moved under lists its names again, as `all` says why, but
 * reads only the records no listing found before. One reading of 3,870
 * records took 26 s on a machine at load 85, timed by hand; how many
 * listings it made went uncounted. Reading each record once bounds a
 * reading to one pass of reads plus its listings. A record
 * rewritten while one reading runs is seen as it was when first read,
 * and as rewritten by the next, since the kept listing is stamped from
 * before this one began; a caller reading once lays this process's own
 * writes over it (holdRecordWrites). Given `keep`, only the trees it keeps are
 * looked for on disk: a caller that wants a session's few of thousands
 * waits on a look for each of those alone.
 */
export async function recallOff(
	dir: string,
	keep: (held: HeldTree) => boolean = () => true,
): Promise<HeldTree[]> {
	return standingOf((await recordsOff(dir)).trees.filter(keep));
}

/**
 * What {@link recordsOff} read: every record's tree, whether it stands
 * or not, and the folder as it held still, when it did.
 */
export interface RecordsRead {
	readonly trees: readonly HeldTree[];
	/**
	 * Set only when the folder's stamp stood the same from the reading's
	 * first look to its last, so every record was read as the folder
	 * stood at that stamp. A reading the folder moved under lists again
	 * but reads only the names it lacks, so a record rewritten after it
	 * was read stays as it was read, and such a reading vouches for none.
	 */
	readonly heldStill?: HeldStill;
}

/** The folder a reading held still through, as its first look saw it. */
export interface HeldStill {
	/** The folder's stamp, as {@link recordsStampOff} reads it. */
	readonly stamp: string;
	/**
	 * How long before the first look the folder was last written. A
	 * stamp comes from a coarse clock, so a write in the tick of the
	 * first look can leave it standing: only a look clear of the last
	 * write by more than a tick can say no write since went unseen.
	 */
	readonly clearOfWriteMs: number;
}

/** `dir`'s stamp, looked at off the thread; none when it can't be looked at. */
export async function recordsStampOff(
	dir: string,
): Promise<string | undefined> {
	return await stampOff(dir);
}

/**
 * Every tree written down in `dir`, standing or not, read off the thread
 * as {@link recallOff} reads them: what several callers asking at once
 * can share, each looking on disk for its own trees alone. `firstTried`
 * hears, as its first try ends, how the folder held still through it,
 * or that it didn't: only that try can vouch for the reading, so one
 * waiting on it to vouch need wait no longer than that.
 */
export async function recordsOff(
	dir: string,
	firstTried?: (held: HeldStill | undefined) => void,
): Promise<RecordsRead> {
	const read: ReadSoFar = new Map();
	const seen = new Set<string>();
	let settled: string[] | undefined;
	let heldStill: HeldStill | undefined;
	for (let tries = 0; tries < LISTING_TRIES; tries += 1) {
		const lookedAt = Date.now();
		const before = await lookOff(dir);
		const names = await namesOff(dir);
		await readNewOff(dir, names, read);
		if (before !== undefined && before.stamp === (await stampOff(dir))) {
			settled = names;
			if (tries === 0) {
				heldStill = {
					stamp: before.stamp,
					clearOfWriteMs: lookedAt - before.writtenAtMs,
				};
				firstTried?.(heldStill);
			}
			break;
		}
		if (tries === 0) firstTried?.(undefined);
		for (const name of names) seen.add(name);
	}
	const trees = recordsNamed(settled ?? seen, read).map(({ held }) => held);
	return heldStill === undefined ? { trees } : { trees, heldStill };
}

/** `dir`'s stamp and when it was last written, looked at off the thread. */
async function lookOff(
	dir: string,
): Promise<{ stamp: string; writtenAtMs: number } | undefined> {
	try {
		const seen = await stat(dir, { bigint: true });
		return { stamp: stampOf(seen), writtenAtMs: Number(seen.mtimeMs) };
	} catch {
		// A folder that can't be looked at holds no stamp, as stampOff says.
		return undefined;
	}
}

/** Those of `trees` still on disk, looked for off the thread. */
export async function standingOf(
	trees: readonly HeldTree[],
): Promise<HeldTree[]> {
	const stands = await standingOff(trees.map((held) => held.path));
	return trees.filter((_, at) => stands[at]);
}

/** Whether each of `paths` still stands, asked off the thread. */
export async function standingOff(
	paths: readonly string[],
): Promise<boolean[]> {
	return eachAtOnce(paths, READS_AT_ONCE, standsOff);
}

/**
 * What a record written now says of how its tree arrived, as a field
 * to spread: what the held key's `own` record says as it was read
 * under the lock, `changed` where its writer asks, and `held`'s only
 * where no such record stands. Nothing writes none.
 */
function arrivedNow(
	held: HeldTree,
	own: HeldTree | undefined,
	changed: ((was: unknown) => unknown) | undefined,
): { arrived?: unknown } {
	const was = own === undefined ? held.arrived : own.arrived;
	const now = changed === undefined ? was : changed(own?.arrived);
	return now === undefined ? {} : { arrived: now };
}

/**
 * Remember trees in a directory of small files, one per tree.
 *
 * A file per tree rather than one index, for the same reason the attachment
 * store is shaped this way: two sessions cutting trees at once both write, and
 * the loser of a read-modify-write race on a single index is a tree nobody can
 * find. Separate files cannot collide, since the name is the tree's own key.
 *
 * Given `sessions`, each tree this session takes up names them by pi
 * session id too: its own, and in a subagent the session that ran it. The
 * sweep reads them to keep a tree any of them still holds.
 */
export function createTreeMemory(
	dir: string,
	known: {
		sessions?: () => readonly string[];
		/** The time now, in milliseconds since the epoch; the clock's, by default. */
		now?: () => number;
	} = {},
): TreeMemory {
	/** The record's sessions, with ours added or, `leaving`, taken out. */
	function sessionsWith(
		tree: HeldTree | undefined,
		leaving = false,
	): { sessions?: string[] } {
		const ours = known.sessions?.() ?? [];
		const before = (Array.isArray(tree?.sessions) ? tree.sessions : []).filter(
			(one): one is string => typeof one === "string" && !ours.includes(one),
		);
		const after = leaving ? before : [...before, ...ours];
		return after.length > 0 ? { sessions: after } : {};
	}

	const fileFor = (key: string): string =>
		join(dir, `${key.replaceAll("/", "-")}.json`);

	/** A record file's times, to put back after a write that isn't an ask. */
	const fileTimes = (
		file: string,
	): { atime: Date; mtime: Date } | undefined => {
		try {
			const { atime, mtime } = statSync(file);
			return { atime, mtime };
		} catch {
			// No record under that key yet: a new one has no ask to keep.
			return undefined;
		}
	};

	/**
	 * The times `held`'s record file keeps through a write that isn't an
	 * ask: its own, or, a key with no file of its own, its twin `found`'s,
	 * or its last use, so writing it anew dates no ask.
	 */
	const keptTimes = (
		held: HeldTree,
		found: HeldTree | undefined,
		usedAt: number | undefined,
	): { atime: Date; mtime: Date } | undefined =>
		fileTimes(fileFor(held.identity.key)) ??
		(found === undefined
			? undefined
			: fileTimes(fileFor(found.identity.key))) ??
		(usedAt === undefined
			? undefined
			: { atime: new Date(usedAt), mtime: new Date(usedAt) });

	/** Whether `tree` is `held`'s own record: its key's, at its path. */
	const isRecordOf = (tree: HeldTree, held: HeldTree): boolean =>
		tree.path === held.path && tree.identity.key === held.identity.key;

	/**
	 * The record filed under `key`, when it names the tree at `path` and
	 * that tree stands, read from its one file. A rename over it is atomic,
	 * so the old record or the new one is read, never neither.
	 */
	function recordAt(key: string, path: string): HeldTree | undefined {
		let written: Written;
		try {
			written = JSON.parse(readFileSync(fileFor(key), "utf8"));
		} catch {
			// No record, or one half-written: either reads as no record.
			return undefined;
		}
		return usable(written) && written.path === path && existsSync(path)
			? heldOf(written)
			: undefined;
	}

	/**
	 * The record filed under `key`, as `recordAt` reads it, but a passing
	 * fault such as running out of descriptors throws rather than reading
	 * as no record.
	 */
	function recordAgainAt(key: string, path: string): HeldTree | undefined {
		let written: Written;
		try {
			written = JSON.parse(readFileSync(fileFor(key), "utf8"));
		} catch (error) {
			return unreadRecord(error);
		}
		return usable(written) && written.path === path && existsSync(path)
			? heldOf(written)
			: undefined;
	}

	/** Run a rewrite of one record with every other session held off it. */
	async function underLock(
		key: string,
		fn: () => Promise<void>,
	): Promise<void> {
		mkdirSync(dir, { recursive: true });
		await withFileLock(fileFor(key), fn);
	}

	/**
	 * When the record filed under `key` was last asked for, by its file's
	 * time, or undefined once a take or a release forgot it. Any other
	 * fault is thrown, as the time it would have said is unknown.
	 */
	function askedOrGone(key: string): number | undefined {
		try {
			return statSync(fileFor(key)).mtimeMs;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
			throw error;
		}
	}

	/**
	 * The key `held` is filed under and every other record's at its path,
	 * the locks a write must hold to be judged beside a sweep's mark.
	 */
	function keysAt(held: HeldTree): string[] {
		return [
			held.identity.key,
			...all()
				.filter((one) => one.held.path === held.path)
				.map((one) => one.held.identity.key),
		];
	}

	/**
	 * Run `fn` under every record's lock in `keys`, taken in one order, so
	 * two callers locking the same records never wait on each other.
	 */
	async function underLocks(
		keys: readonly string[],
		fn: () => Promise<void>,
	): Promise<void> {
		const [first, ...rest] = [...new Set(keys)].sort();
		if (first === undefined) return await fn();
		await underLock(first, () => underLocks(rest, fn));
	}

	/**
	 * Run `judge` under the locks of `keys`, as {@link underLocks} does, for
	 * a judgement of whether a session holds a tree, telling a fault the
	 * system raised around the locks from one the judgement raised.
	 *
	 * Once `acted` says the judgement did what it was for, a system fault
	 * forgetting or rewriting records, or giving back the locks, leaves it
	 * standing: the next reading drops records naming a folder gone, and a
	 * writer takes over a lock file once this process has gone or it is
	 * stale. Before that, one taking the locks, or giving them back after a
	 * judgement that did nothing, leaves who holds the tree unknown, as a
	 * reading's does, so it throws {@link RecordsUnreadable} for the caller
	 * to keep the tree. Any fault the judgement itself raised before acting,
	 * and any bug's, is thrown as it came, even when giving the locks back
	 * then faults too: the locks are given back in a `finally`, whose fault
	 * would otherwise stand in for the judgement's own.
	 */
	async function judgedUnderLocks(
		keys: readonly string[],
		judge: () => Promise<void>,
		acted: () => boolean,
	): Promise<void> {
		// Held apart from the fault the lock's `finally` may raise after it,
		// so the judgement's own is the one thrown.
		let judged: { readonly error: unknown } | undefined;
		try {
			await underLocks(keys, async () => {
				try {
					await judge();
				} catch (error) {
					judged = { error };
					throw error;
				}
			});
		} catch (error) {
			const own = judged?.error;
			if (judged !== undefined && !(isSystemFault(own) && acted())) throw own;
			if (!isSystemFault(error)) throw error;
			if (acted()) return;
			throw new RecordsUnreadable(error);
		}
	}

	/**
	 * Write each of `trees` again without its stopped mark, keeping who
	 * holds it, through `remember`. Its file's time is when it was last
	 * asked for, so it is dated as the mark says, or left as it stood when
	 * the mark says nothing: written as now, a tree no session asked for
	 * would read as just asked for and be kept a day.
	 *
	 * A stopped removal whose holders nobody joined keeps none, so cleared
	 * as it stands, its record would name nobody, which is never spent,
	 * and the sweep would keep the tree for good. Its remover was its last
	 * holder, so it is named again, and the record reads as spent once
	 * that process has ended, to be judged through every gate.
	 */
	function unmark(
		trees: readonly HeldTree[],
		remember: (held: HeldTree) => void,
	): void {
		for (const one of trees) {
			if (one.going === undefined) continue;
			const file = fileFor(one.identity.key);
			const { asked } = one.going;
			const when =
				typeof asked === "number" && Number.isFinite(asked)
					? new Date(asked)
					: statSync(file).mtime;
			const { going, ...unmarked } = one;
			remember(
				named(unmarked).length > 0
					? unmarked
					: { ...unmarked, owners: [going.holder ?? going.by] },
			);
			utimesSync(file, when, when);
		}
	}

	/**
	 * Every record the directory named once it held still, or every one any
	 * listing named when it never did. A record is read once a reading, so
	 * one rewritten meanwhile is handed back as first read. The broker's
	 * own read-modify-writes read again under the record's lock, and
	 * `otherHolders` reads its one record again, so neither judges from a
	 * holder list a reading went past. That narrows a race without closing
	 * it: nothing holds a record still between `otherHolders` and what its
	 * caller then does.
	 *
	 * A listing taken while another session renamed a record over itself
	 * left that record out on btrfs, though the file was there throughout:
	 * 43 times in 1.5 million reads beside six sessions rewriting one
	 * record, each during a listing the directory's change time moved
	 * across. A missed record reads as a tree nobody else holds, which a
	 * release takes down and a holder rewriting the owners drops everyone
	 * from. So a listing the directory changed under is read again, and
	 * when it never holds still, every record any listing found is kept,
	 * since a record seen once is a tree somebody may be standing in. For
	 * the same reason a record the disk fails to hand over for now, out
	 * of descriptors, fails the whole reading rather than reading as none
	 * (`unreadRecord`). A listing read again lists only names, reading
	 * just the records it hadn't read, as `recallOff` says why.
	 */
	function all(): readonly { at: string; held: HeldTree }[] {
		if (!existsSync(dir)) return [];
		const read: ReadSoFar = new Map();
		const seen = new Set<string>();
		for (let tries = 0; tries < LISTING_TRIES; tries += 1) {
			const before = stamp(dir);
			const names = namesNow();
			readNew(names, read);
			if (before !== undefined && before === stamp(dir)) {
				return recordsNamed(names, read);
			}
			for (const name of names) seen.add(name);
		}
		return recordsNamed(seen, read);
	}

	/** The names of the records in the directory, listed on the thread. */
	function namesNow(): string[] {
		if (!existsSync(dir)) return [];
		const names = readdirSync(dir).filter((name) => name.endsWith(".json"));
		// What a record gone from the folder held is kept no longer.
		if (texts.size > names.length) {
			const listed = new Set(names);
			for (const name of texts.keys())
				if (!listed.has(name)) texts.delete(name);
		}
		return names;
	}

	/**
	 * What each record's file held when last opened, by its name, with the
	 * file's stamp then. Every call here reads the whole folder, several
	 * times over: a release read it eleven times and a listing three times
	 * for each tree listed, so at the 2,600 records one Mac held on 5
	 * December, where opening a file costs about two milliseconds, one
	 * release took 58 seconds and a listing half an hour. A file whose
	 * stamp hasn't moved holds what it held, so it is asked for its stamp
	 * and not opened again; its text is parsed afresh each reading, so no
	 * two readings share a record a caller could change under the other.
	 *
	 * Every judgement reads through this, those made under a record's
	 * lock among them, so a text kept wrongly would be judged from. Two
	 * rules keep one from being kept. The stamp is read before the file,
	 * so text read from a record written between the two is kept under
	 * the older stamp and read again next time, never the other way. And
	 * a text is kept only once its file has stood unchanged for
	 * {@link KEPT_ONCE_STILL_MS}: a record written since is a file
	 * changed since, whose stamp differs however coarse the disk's clock,
	 * unless the machine's clock is set back across it.
	 */
	const texts = new Map<string, { stamp: string; text: string }>();
	const clock = known.now ?? Date.now;

	/** What the record file `name` holds, opened only when it changed. */
	function textOf(name: string): string {
		const at = join(dir, name);
		const { stamp, changedMs } = fileStamp(at);
		const kept = texts.get(name);
		if (kept?.stamp === stamp) return kept.text;
		const text = readFileSync(at, "utf8");
		if (clock() - changedMs >= KEPT_ONCE_STILL_MS)
			texts.set(name, { stamp, text });
		else texts.delete(name);
		return text;
	}

	/** Each of `names` that `read` lacks, read on the thread into it. */
	function readNew(names: readonly string[], read: ReadSoFar): void {
		for (const name of names) {
			if (read.has(name)) continue;
			let text: string;
			try {
				text = textOf(name);
			} catch (error) {
				texts.delete(name);
				// A passing fault fails the reading; anything else is no record.
				unreadRecord(error);
				continue;
			}
			const one = parsedRecord(join(dir, name), text);
			if (one) read.set(name, one);
		}
	}

	/**
	 * Mark every record at `path` as going under `lock`, as
	 * `holdWhileUnheld` and `holdWhileUnasked` say: while every session
	 * its records name has ended, or, `whoever` holds it, while none of
	 * them asked for it after `unaskedSince`.
	 */
	async function holdMarked(
		memory: TreeMemory,
		path: string,
		lock: RemovalLock,
		facts: ProcessFacts,
		stopped: GoingMark | undefined,
		unaskedSince: number | undefined,
		whoever: boolean,
	): Promise<HeldTree | undefined> {
		// Every reading here says whether a session holds the tree.
		const records = (): readonly HeldTree[] =>
			holdersRead(() => memory.recall());
		const found = records().filter((one) => one.path === path);
		if (found.length === 0) return undefined;
		const locked = new Set(found.map((one) => one.identity.key));
		const us = await holderNow(facts);
		// The process marks it, not the conversation: in a host the
		// conversation a sweep runs in may close while it removes the tree.
		const by = await ownerNow(facts);
		if (us === undefined || by === undefined) return undefined;
		let before: HeldTree | undefined;
		await judgedUnderLocks(
			found.map((one) => one.identity.key),
			async () => {
				const trees = records().filter((one) => one.path === path);
				const first = trees[0];
				if (first === undefined) return;
				// One under a key not locked here came since the read above,
				// a session's, whose write this can't hold off: left for now.
				if (trees.some((tree) => !locked.has(tree.identity.key))) return;
				// A record no longer carrying the stopped mark the caller read
				// was finished by a session since, and may be its fresh cut,
				// whose uncommitted work only the gates the caller skipped see.
				if (
					stopped !== undefined &&
					trees.some((tree) => !carriesMark(tree, stopped))
				) {
					return;
				}
				if (whoever) {
					// Whoever holds it: only its last ask is judged, below and
					// here, and a removal already under way is its own to end.
					if (unaskedSince === undefined) return;
					if (
						trees.some(
							(tree) =>
								tree.going !== undefined || (tree.usedAt ?? 0) > unaskedSince,
						)
					) {
						return;
					}
				} else {
					for (const tree of trees) {
						if (!(await spent(tree, facts))) return;
					}
				}
				// A stopped mark's file was rewritten by the mark, which is no
				// ask, so the time it kept stands; read off the file, each
				// interrupted removal would date the tree's last ask later.
				// Read strictly: a fault taken for a record gone would read as no
				// ask, and let a tree a session asked for since the listing go.
				const asks = trees.map((tree) =>
					tree.going === undefined
						? holdersRead(() => askedOrGone(tree.identity.key))
						: tree.going.asked,
				);
				if (
					unaskedSince !== undefined &&
					asks.some((asked) => asked !== undefined && asked > unaskedSince)
				) {
					return;
				}
				// Asked again after the awaited judgements, just before the
				// marks: a twin filed while they ran is left as one filed
				// before them is.
				if (
					records().some(
						(tree) => tree.path === path && !locked.has(tree.identity.key),
					)
				) {
					return;
				}
				trees.forEach((tree, at) => {
					memory.remember(markedGoing(tree, us, by, lock, asks[at]));
				});
				const { going: _, ...unmarked } = first;
				before = unmarked;
			},
			() => before !== undefined,
		);
		return before;
	}

	return {
		remember(held) {
			mkdirSync(dir, { recursive: true });
			const file = fileFor(held.identity.key);
			// Written beside the record and renamed over it, so another
			// session reading at the same moment finds the old record or the
			// new one. A half-written one reads as no record, and a holder
			// rewriting the owners from no record drops everybody else. The
			// name does not end in .json, so a listing never reads one.
			const staging = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
			try {
				writeFileSync(staging, JSON.stringify(held, null, 2), "utf8");
				renameSync(staging, file);
			} catch (error) {
				rmSync(staging, { force: true });
				throw error;
			}
			noteWrite(dir, held.path, held);
		},

		async rememberHeldByUs(held, facts = systemFacts, how = {}) {
			const asked = how.asked ?? true;
			// Stamped here rather than by the caller, so a tree cannot be
			// written down without the identity that lets it be released
			// later. The holder is the calling conversation in a host, or
			// the calling process on plain pi.
			const us = await holderNow(facts);
			if (us === undefined) {
				// The machine will not say when we started, so we cannot write
				// an identity anybody could check later. Recording the tree
				// without one is right: it reads as unattributable, which is
				// held, and a tree wrongly held costs disk where a tree
				// wrongly reclaimed costs work.
				// Under the lock all the same, since a sweep judges a record's
				// use under it.
				await underLocks(keysAt(held), async () => {
					const records = this.recall();
					await refuseWhileMarked(records, held.path, facts);
					// Naming it adds no holder that could be checked, so a listing
					// writes only a key with no record of its own, which would
					// otherwise read as fallen, and keeps its use.
					if (!asked && records.some((tree) => isRecordOf(tree, held))) return;
					const found = records.find((tree) => tree.path === held.path);
					// Who holds it is taken from this reading, as below: a caller's
					// copy read before the lock would write out whoever joined since.
					const {
						sessions: _____,
						going: _,
						usedAt: __,
						owners: ___,
						arrived: ____,
						...rest
					} = held;
					const own = records.find((tree) => isRecordOf(tree, held));
					// The key's own record's, never a twin's: written onto this key
					// they would stay there once the twin is gone, and a twin whose
					// holders have all ended would have this record read as ended
					// too, where one that names nobody is held. Nor the copy's where
					// the key's own record stands: one that names nobody by now says
					// so, and a holder taken off since the copy was read stays off.
					const owners = own === undefined ? held.owners : own.owners;
					const usedAt = asked ? Date.now() : (found?.usedAt ?? held.usedAt);
					const filed = asked ? undefined : keptTimes(held, found, usedAt);
					this.remember({
						...rest,
						...(owners === undefined ? {} : { owners }),
						...sessionsWith(own ?? held),
						...(usedAt === undefined ? {} : { usedAt }),
						...arrivedNow(held, own, how.arrived),
					});
					const file = fileFor(held.identity.key);
					if (filed !== undefined) utimesSync(file, filed.atime, filed.mtime);
				});
				return;
			}
			// Added to whoever else holds it rather than replacing them. A
			// snapshot is shareable, so two sessions can hold one tree, and
			// the one that wrote last is not the only one that would miss it.
			// Dead holders are left to be filtered on the way out rather than
			// probed here, since this is on the path of every cut. Read and
			// written under the record's lock, since another session adding
			// itself between the two would otherwise be written out again.
			// Every record's at the path, not this key's alone, since a sweep
			// marks them all under theirs: a twin's mark landing between this
			// read and this write would remove a tree this session works in.
			await underLocks(keysAt(held), async () => {
				const records = this.recall();
				await refuseWhileMarked(records, held.path, facts);
				const found = records.find((tree) => tree.path === held.path);
				const owners = found?.owners ?? held.owners ?? [];
				// A listing every few hours that dated each tree it named kept
				// a session's every snapshot from the idle sweep: on 30 November
				// one listing dated 265 records at once. Written still when it
				// lacks a session this process carries, since the fence and the
				// carry read who holds a tree from its sessions. Only the held
				// key's own record counts: a twin's, or none, leaves that key's
				// file to write, or the tree reads as fallen to whoever next
				// looks it up.
				const own = records.find((tree) => isRecordOf(tree, held));
				const named = Array.isArray(own?.sessions) ? own.sessions : [];
				const ours = known.sessions?.() ?? [];
				if (
					!asked &&
					(own?.owners ?? []).some((one) => sameOwner(one, us)) &&
					ours.every((one) => named.includes(one))
				)
					return;
				const before = owners.filter(
					(one) => isOwner(one) && !sameOwner(one, us),
				);
				const {
					sessions: _,
					going: __,
					usedAt: ___,
					arrived: ____,
					...rest
				} = held;
				const usedAt = asked ? Date.now() : (found?.usedAt ?? held.usedAt);
				const file = fileFor(held.identity.key);
				const filed = asked ? undefined : keptTimes(held, found, usedAt);
				this.remember({
					...rest,
					owners: [...before, us],
					...sessionsWith(found ?? held),
					...(usedAt === undefined ? {} : { usedAt }),
					...arrivedNow(held, own, how.arrived),
				});
				// The file's time dates an ask too, so naming it keeps that.
				if (filed !== undefined) utimesSync(file, filed.atime, filed.mtime);
			});
		},

		forget(path) {
			for (const { at, held } of all()) {
				if (held.path === path) rmSync(at, { force: true });
			}
			noteWrite(dir, path);
		},

		recall() {
			const found: HeldTree[] = [];
			for (const { at, held } of all()) {
				// The directory is the truth. A record whose tree has been
				// removed by hand is dropped and its record with it, which is
				// how somebody who cleaned up by hand stops being nagged about
				// it forever. A record marked as going stays until its sweep
				// ends the removal, its folder gone or not: while it runs a
				// session asking waits rather than cutting afresh beside it,
				// and once it stopped, what the provider had still to undo
				// past the folder is finished before a fresh cut.
				if (existsSync(held.path) || held.going !== undefined) {
					found.push(held);
					continue;
				}
				rmSync(at, { force: true });
				noteWrite(dir, held.path);
			}
			return found;
		},

		unattributed() {
			return this.recall().filter((tree) => named(tree).length === 0);
		},

		async otherHolders(path, facts = systemFacts) {
			// Every record at the path, a twin filed under another key
			// among them: a holder named only on a twin still stands in the
			// tree. Each read again now: a reading hands each record back as
			// first read, and a release judging from that would miss a
			// session that took the tree up since. A passing fault throws
			// rather than falling back to the first read.
			const trees = this.recall()
				.filter((one) => one.path === path)
				.map((one) => recordAgainAt(one.identity.key, path) ?? one);
			if (trees.length === 0) return [];
			const once = askedOnceWithTicks(
				facts === systemFacts ? tickFacts : facts,
			);
			const us = await holderNow(once);
			const others: Owner[] = [];
			for (const owner of trees.flatMap(named)) {
				if (us !== undefined && sameOwner(owner, us)) continue;
				if (others.some((one) => sameOwner(one, owner))) continue;
				if ((await tickedStanding(owner, once)) !== "gone") others.push(owner);
			}
			return others;
		},

		async heldByUs(trees, facts = systemFacts) {
			const us = await holderNow(facts);
			if (us === undefined) return new Set();
			return new Set(
				trees
					.filter((tree) => named(tree).some((one) => sameOwner(one, us)))
					.map((tree) => tree.path),
			);
		},

		async namingUs(trees, facts = systemFacts) {
			const us = await holderNow(facts);
			if (us === undefined || trees.length === 0) return new Set();
			const ours = known.sessions?.() ?? [];
			const records = new Map(
				this.recall().map((one) => [`${one.identity.key}\n${one.path}`, one]),
			);
			return new Set(
				trees
					.filter((held) => {
						const own = records.get(`${held.identity.key}\n${held.path}`);
						if (own === undefined || own.going !== undefined) return false;
						const sessions = Array.isArray(own.sessions) ? own.sessions : [];
						return (
							named(own).some((one) => sameOwner(one, us)) &&
							ours.every((one) => sessions.includes(one))
						);
					})
					.map((held) => held.path),
			);
		},

		async forgetUsAsHolder(path, facts = systemFacts) {
			const found = this.recall().find((one) => one.path === path);
			if (found === undefined) return;
			const us = await holderNow(facts);
			if (us === undefined) return;
			// Read again under the locks: what was found above may already
			// be missing a holder that arrived since. Us off every twin, so
			// none still names us holding it.
			await underLocks(keysAt(found), async () => {
				for (const tree of this.recall().filter((one) => one.path === path)) {
					const { sessions: _, ...rest } = tree;
					this.remember({
						...rest,
						owners: named(tree).filter((owner) => !sameOwner(owner, us)),
						...sessionsWith(tree, true),
					});
				}
			});
		},

		async whileHeldAlone(path, take, facts = systemFacts) {
			const found = this.recall().find((one) => one.path === path);
			if (found === undefined) {
				await take();
				return 0;
			}
			let kept = 0;
			await underLock(found.identity.key, async () => {
				const tree = this.recall().find((one) => one.path === path);
				if (tree === undefined) throw new RecordWent();
				const others = await this.otherHolders(path, facts);
				if (others.length > 0) {
					kept = others.length;
					const us = await holderNow(facts);
					if (us === undefined) return;
					const { sessions: _, ...rest } = tree;
					this.remember({
						...rest,
						owners: named(tree).filter((owner) => !sameOwner(owner, us)),
						...sessionsWith(tree, true),
					});
					return;
				}
				await take();
				this.forget(path);
			});
			return kept;
		},

		async releaseHeldAlone(path, take, facts = systemFacts) {
			const found = this.recall().find((one) => one.path === path);
			if (found === undefined) {
				await take();
				return 0;
			}
			const us = await holderNow(facts);
			const by = await ownerNow(facts);
			if (us === undefined || by === undefined) {
				// Unmarkable, so judged as a release was before marks.
				const others = await this.otherHolders(path, facts);
				if (others.length > 0) {
					await this.forgetUsAsHolder(path, facts);
					return others.length;
				}
				await take();
				this.forget(path);
				return 0;
			}
			/** Write `was` back as it stood, dated as it was last asked for. */
			const restore = (was: HeldTree, asked: number | undefined): void => {
				this.remember(was);
				if (asked === undefined) return;
				const when = new Date(asked);
				utimesSync(fileFor(was.identity.key), when, when);
			};
			/**
			 * Write back each record `before` names that still carries the
			 * mark made under `lock`, so a removal that failed leaves the tree
			 * held as it stood.
			 */
			const putBackUnmarked = (
				keys: readonly string[],
				before: readonly HeldTree[],
				asks: readonly (number | undefined)[],
				lock: RemovalLock,
			): Promise<void> =>
				underLocks([...keys], async () => {
					const now = this.recall().filter((one) => one.path === path);
					before.forEach((was, at) => {
						const stands = now.find((one) => isRecordOf(one, was));
						if (stands?.going?.lock?.id !== lock.id) return;
						restore(was, asks[at]);
					});
				});
			/**
			 * One pass under every record's lock at the path: kept for others,
			 * marked going, or why it couldn't mark. `going` is another
			 * removal under way, `joined` a twin filed since the keys were
			 * read, and `gone` no record left at the path.
			 */
			const markOnce = async (): Promise<
				| { readonly kind: "kept"; readonly kept: number }
				| { readonly kind: "going" | "joined" | "gone" }
				| {
						readonly kind: "marked";
						readonly keys: readonly string[];
						readonly lock: RemovalLock;
						readonly end: () => void;
						readonly before: readonly HeldTree[];
						readonly asks: readonly (number | undefined)[];
				  }
			> => {
				const now = this.recall().find((one) => one.path === path);
				if (now === undefined) return { kind: "gone" };
				const keys = keysAt(now);
				let result: Awaited<ReturnType<typeof markOnce>> = { kind: "gone" };
				await underLocks(keys, async () => {
					const trees = this.recall().filter((one) => one.path === path);
					if (trees.length === 0) return;
					const others = await this.otherHolders(path, facts);
					if (others.length > 0) {
						// Us off every twin, so none still names us holding it.
						for (const tree of trees) {
							const { sessions: _, ...rest } = tree;
							this.remember({
								...rest,
								owners: named(tree).filter((owner) => !sameOwner(owner, us)),
								...sessionsWith(tree, true),
							});
						}
						result = { kind: "kept", kept: others.length };
						return;
					}
					// Another removal's mark is its own to end while its process
					// runs; one stopped is marked over and finished here, as a
					// release took a tree before marks.
					for (const tree of trees) {
						if (await goingNow(tree, facts)) {
							result = { kind: "going" };
							return;
						}
					}
					// One filed under a key not locked here came since the read
					// above, a write this can't hold off.
					const locked = new Set(keys);
					if (trees.some((tree) => !locked.has(tree.identity.key))) {
						result = { kind: "joined" };
						return;
					}
					const made = removalLock(`${fileFor(now.identity.key)}.removing`);
					if (made === undefined) {
						result = { kind: "going" };
						return;
					}
					const asks = trees.map((tree) =>
						this.askedAt(path, tree.identity.key),
					);
					let written = 0;
					try {
						for (const [at, tree] of trees.entries()) {
							this.remember(markedGoing(tree, us, by, made.lock, asks[at]));
							written += 1;
						}
					} catch (error) {
						// The marks already written put back, so a fault partway
						// leaves no twin marked by a removal that never ran.
						try {
							for (const [at, was] of trees.slice(0, written).entries()) {
								restore(was, asks[at]);
							}
						} finally {
							made.end();
						}
						throw error;
					}
					result = {
						kind: "marked",
						keys,
						lock: made.lock,
						end: made.end,
						before: trees,
						asks,
					};
				});
				return result;
			};
			// A twin filed meanwhile is read again once; joined twice, it is
			// left to whoever filed it, as held.
			let removal = await markOnce();
			if (removal.kind === "joined") removal = await markOnce();
			switch (removal.kind) {
				case "kept":
					return removal.kept;
				case "gone":
					await take();
					return 0;
				case "going":
					// Never taken under another's mark or busy lock: we drop
					// out, and the removal under way is its owner's to finish.
					await this.forgetUsAsHolder(path, facts);
					return 0;
				case "joined":
					await this.forgetUsAsHolder(path, facts);
					return 1;
				default:
					break;
			}
			try {
				await take();
			} catch (error) {
				try {
					await putBackUnmarked(
						removal.keys,
						removal.before,
						removal.asks,
						removal.lock,
					);
				} catch {
					// The mark stays, read as stopped once its lock ends, so the
					// sweep finishes it; the provider's error is the one said.
				} finally {
					removal.end();
				}
				throw error;
			}
			try {
				await this.endGoing(found, false, removal.lock);
			} catch {
				// The tree is taken; a record left marked reads as stopped once
				// its lock ends, and the sweep forgets it.
			} finally {
				removal.end();
			}
			return 0;
		},

		async whileUnheld(path, take, facts = systemFacts) {
			// Every reading here says whether a session holds the tree.
			const records = (): readonly HeldTree[] =>
				holdersRead(() => this.recall());
			const found = records().find((one) => one.path === path);
			if (found === undefined) return undefined;
			let taken: HeldTree | undefined;
			const keys = holdersRead(() => keysAt(found));
			const locked = new Set(keys);
			const unlocked = (): boolean =>
				records().some(
					(one) => one.path === path && !locked.has(one.identity.key),
				);
			// Every record at the path, under all their locks, as a write takes
			// them: the take forgets them all, so a twin a running session
			// filed would go with the one judged.
			await judgedUnderLocks(
				keys,
				async () => {
					const trees = records().filter((one) => one.path === path);
					const [tree] = trees;
					if (tree === undefined) return;
					for (const one of trees) if (!(await spent(one, facts))) return;
					// One under a key not locked here came while the records were
					// judged, or since the read above, a session's, whose write this
					// can't hold off: left for now, as a removal's hold leaves it.
					if (unlocked()) return;
					if (!(await take(() => !unlocked()))) return;
					taken = tree;
					this.forget(path);
				},
				() => taken !== undefined,
			);
			return taken;
		},

		async whileUnusedSince(path, since, take, key) {
			const find = (): HeldTree | undefined =>
				key === undefined
					? this.recall().find((one) => one.path === path)
					: recordAt(key, path);
			const found = find();
			if (found === undefined) return undefined;
			let taken: HeldTree | undefined;
			await underLock(found.identity.key, async () => {
				const tree = find();
				const asked = this.askedAt(path, found.identity.key);
				if (
					tree === undefined ||
					asked === undefined ||
					Math.max(asked, tree.usedAt ?? 0) > since
				)
					return;
				if (!(await take())) return;
				if (key === undefined) this.forget(path);
				// One filed under another name names a tree now gone, which the
				// next listing drops.
				else {
					rmSync(fileFor(key), { force: true });
					noteWrite(dir, path);
				}
				taken = tree;
			});
			return taken;
		},

		askedAt(path, key) {
			const at =
				key === undefined
					? all().find(({ held }) => held.path === path)?.at
					: fileFor(key);
			if (at === undefined) return undefined;
			try {
				return statSync(at).mtimeMs;
			} catch {
				// Gone since the listing: a take or a release forgot it.
				return undefined;
			}
		},

		holdWhileUnheld(path, lock, facts = systemFacts, stopped, unaskedSince) {
			return holdMarked(this, path, lock, facts, stopped, unaskedSince, false);
		},

		holdWhileUnasked(path, lock, since, facts = systemFacts) {
			return holdMarked(this, path, lock, facts, undefined, since, true);
		},

		async endGoing(
			tree,
			failed = false,
			under = undefined,
			provider = undefined,
			whole = false,
		) {
			const keys = this.recall()
				.filter((one) => one.path === tree.path)
				.map((one) => one.identity.key);
			let end: GoingEnd = "unmarked";
			await underLocks([tree.identity.key, ...keys], async () => {
				const trees = this.recall().filter(
					(one) =>
						one.path === tree.path &&
						one.going !== undefined &&
						(under === undefined || one.going.lock?.id === under.id),
				);
				if (trees.length === 0) return;
				// A release that finds a tree by its folder, which went as far as
				// the folder before it failed, or ran again on a tree whose folder
				// an earlier one took, has nothing left it could find: kept
				// stopped, the tree is released again by every sweep and every
				// ask, and fails each time, so nobody could ever have it again.
				// Any other may still have more to undo, so it stays stopped.
				const unfindable =
					provider?.releaseNeedsFolder === true && !existsSync(tree.path);
				if (!failed || unfindable) {
					// The marked ones alone: a twin under another key may already
					// be a fresh cut's.
					for (const one of trees) {
						rmSync(fileFor(one.identity.key), { force: true });
					}
					noteWrite(dir, tree.path);
					end = "forgotten";
					return;
				}
				// Only where every mark says whom it replaced: one from
				// before that was kept would be cleared to a record naming
				// its remover and no session, a tree nobody is ever told
				// ended again, and what its first release took is unknown.
				const replaced = trees.every((one) =>
					Array.isArray(one.going?.was?.owners),
				);
				if (whole && replaced) {
					// As it stood before the mark: named so, its remover
					// would read as working in it while its run lasts, and
					// its sessions, gone, could never be told ended again.
					// Whoever joined since the mark is kept beside them, as
					// a removal left stopped keeps one.
					unmark(
						trees.map((one) => {
							const was = one.going?.was;
							if (was === undefined || !Array.isArray(was.owners)) {
								return one;
							}
							const { sessions: since, ...rest } = one;
							const sessions = [
								...new Set([
									...(Array.isArray(was.sessions) ? was.sessions : []),
									...(Array.isArray(since) ? since : []),
								]),
							];
							return {
								...rest,
								owners: [...was.owners, ...joinedSinceMark(one)],
								...(sessions.length === 0 ? {} : { sessions }),
							};
						}),
						(held) => this.remember(held),
					);
					end = "cleared";
					return;
				}
				end = "stopped";
				for (const one of trees) {
					if (one.going === undefined) continue;
					const { lock: _, ...going } = one.going;
					// The mark made the removing session its only holder. Kept, a
					// live sweep or host would read as another session working in
					// it, and the tree be refused rather than finished. One that
					// joined since is kept, so the tree isn't finished under it.
					const { owners: __, ...left } = one;
					const joined = joinedSinceMark(one);
					this.remember(
						joined.length === 0
							? { ...left, going }
							: { ...left, owners: [...joined], going },
					);
					// Its file's time is when it was last asked for, and the mark
					// and this write aren't asks: left as written, a failed
					// removal would keep a tree a day as if just asked for.
					const { asked } = going;
					if (typeof asked === "number" && Number.isFinite(asked)) {
						const when = new Date(asked);
						utimesSync(fileFor(one.identity.key), when, when);
					}
				}
			});
			return end;
		},

		async finishGoing(tree, release, facts = systemFacts, provider) {
			const by = await ownerNow(facts);
			const us = await holderNow(facts);
			if (by === undefined || us === undefined) {
				throw new Error(
					`${tree.path} was left part-removed, and this machine won't say when this process started, so it can't mark the removal as its own to finish it`,
				);
			}
			const keys = this.recall()
				.filter((one) => one.path === tree.path)
				.map((one) => one.identity.key);
			let ending: (() => void) | undefined;
			let marked: RemovalLock | undefined;
			await underLocks([tree.identity.key, ...keys], async () => {
				const trees = this.recall().filter((one) => one.path === tree.path);
				const stopped = trees.filter((one) => one.going !== undefined);
				if (stopped.length === 0) return;
				for (const one of stopped) {
					if (await goingNow(one, facts)) throw new TreeGoing(tree.path);
				}
				// A session from before marks may have joined it since, or filed
				// it again under another key, which the removal would pull it out
				// from under.
				const once = askedOnceWithTicks(
					facts === systemFacts ? tickFacts : facts,
				);
				const working = await workingSinceMark(trees, once);
				if (working.length > 0) throw new TreeInUse(tree.path, working);
				// A session that joined since and ended, or an unmarked record
				// there, which may be an older host's fresh cut holding real work,
				// says a session worked in the tree since the removal stopped, so
				// the judgement the removal began under no longer holds. Finished,
				// what it left would go unjudged; refused, the tree would be
				// refused to every ask for good. So the marks are cleared, and it
				// is an ordinary tree again, which an asker takes up and the sweep
				// judges through every gate.
				if (workedSinceMark(trees)) {
					unmark(stopped, (held) => this.remember(held));
					return;
				}
				// Beside the records, under their locks, so only one session
				// finishes a removal at a time.
				const made = removalLock(`${fileFor(tree.identity.key)}.removing`);
				if (made === undefined) throw new TreeGoing(tree.path);
				// Until the removal below owns it, the lock is ended here when
				// marking throws, as on a full disk: left, it would read as a
				// removal that runs, refusing the tree to every ask until this
				// process ends. A record already marked under it then reads as
				// stopped, as it was before.
				try {
					for (const one of trees) {
						const asked =
							one.going?.asked ?? this.askedAt(tree.path, one.identity.key);
						this.remember(markedGoing(one, us, by, made.lock, asked));
					}
				} catch (error) {
					made.end();
					throw error;
				}
				ending = made.end;
				marked = made.lock;
			});
			if (ending === undefined) return;
			try {
				await release();
				await this.endGoing(tree, false, marked, provider);
			} catch (error) {
				// With the folder gone, a provider that finds a tree by its folder
				// can't finish, so the records are forgotten as finished and the
				// tree cut afresh rather than refused by its failing on what is no
				// longer there. And one whose provider says it stands, nothing
				// of it gone, is an ordinary tree again, its marks cleared: its
				// asker takes it up as it stands, where refused it could be had
				// by nobody until a sweep reached it.
				const end = await this.endGoing(
					tree,
					true,
					marked,
					provider,
					saysTreeStands(error),
				);
				if (end !== "forgotten" && end !== "cleared") throw error;
			} finally {
				ending();
			}
		},

		async reopenWorked(tree, facts = systemFacts) {
			// Every reading here says whether a session works in the tree.
			const records = (): readonly HeldTree[] =>
				holdersRead(() => this.recall());
			const keys = records()
				.filter((one) => one.path === tree.path)
				.map((one) => one.identity.key);
			let reopened: Reopened = "unworked";
			await judgedUnderLocks(
				[tree.identity.key, ...keys],
				async () => {
					const trees = records().filter((one) => one.path === tree.path);
					const stopped = trees.filter((one) => one.going !== undefined);
					if (stopped.length === 0 || !workedSinceMark(trees)) return;
					for (const one of stopped) {
						if (await goingNow(one, facts)) return;
					}
					const once = askedOnceWithTicks(
						facts === systemFacts ? tickFacts : facts,
					);
					if ((await workingSinceMark(trees, once)).length > 0) {
						reopened = "in-use";
						return;
					}
					unmark(stopped, (held) => this.remember(held));
					reopened = "reopened";
				},
				() => reopened === "reopened",
			);
			return reopened;
		},

		async goingState(tree, facts = systemFacts) {
			let written: Written;
			try {
				written = JSON.parse(readFileSync(fileFor(tree.identity.key), "utf8"));
			} catch (error) {
				// No record, or one half-written, is gone; a passing fault throws.
				unreadRecord(error);
				return "gone";
			}
			if (!usable(written) || written.path !== tree.path) return "gone";
			const found = heldOf(written);
			if (await goingNow(found, facts)) return "going";
			// A stopped mark stands with its folder gone too, since what the
			// provider had still to undo is finished before a fresh cut.
			return existsSync(tree.path) || found.going !== undefined
				? "standing"
				: "gone";
		},

		async heldNow(facts = systemFacts, untold) {
			const held: HeldTree[] = [];
			// One question per process, not per record. Every reviewer of
			// one round shares a session, so the same handful of pids
			// recurs across the whole directory: without this, tidy forked
			// `ps` once per record, serially, which is 59 spawns on the
			// machine this was found on.
			//
			// The fact is cached, never the verdict. A standing compares
			// the pid's real start time against the one a given record
			// wrote down, so it belongs to the record and not to the pid:
			// held per pid, one stale record answers for a live session
			// wearing the same number, which is the exact confusion this
			// module exists to prevent.
			const once = askedOnceWithTicks(
				facts === systemFacts ? tickFacts : facts,
			);

			for (const tree of this.recall()) {
				// A marked record is its remover's while the removal runs, and
				// nobody's once it stopped: a failed removal leaves it naming
				// nobody, and read as held below, no sweep would finish it. A
				// session from before marks that joined it since holds it while
				// it runs, the remover named or not.
				if (tree.going !== undefined) {
					if (
						(await goingNow(tree, facts)) ||
						(await joinerStands(tree, once))
					) {
						held.push(tree);
					}
					continue;
				}
				const owners = named(tree);
				// Nobody recorded means nobody can say, and every record
				// written before owners existed is one of these. Reading it as
				// nobody's would offer a live session's trees for reclaiming on
				// the first run of this code, which is worse than the leak it
				// fixes.
				if (owners.length === 0) {
					held.push(tree);
					continue;
				}
				// Any one of them is enough. A shared snapshot outlives the
				// first holder to finish with it.
				// A holder whose record names no pid namespace is not ended
				// from outside the machine's first on a guess.
				const guessed = new Set<Owner>();
				const stands = await Promise.all(
					owners.map((owner) =>
						holderStanding(owner, once, () => guessed.add(owner)),
					),
				);
				if (stands.every((one) => one === "gone")) continue;
				held.push(tree);
				// Held with nobody seen running: said, and whether only for
				// the records that name no namespace.
				if (!stands.includes("running")) {
					untold?.(
						tree,
						owners.every(
							(owner, at) => stands[at] === "gone" || guessed.has(owner),
						),
					);
				}
			}
			return held;
		},

		async reownSession(session, facts = systemFacts) {
			// Only a tree the session itself held: an owner names it. A tree
			// a subagent cut lists the session that ran it too, and re-owning
			// that would make the runner a holder of its lane's tree and turn
			// the lane's next job away from it.
			const names = (tree: HeldTree) =>
				named(tree).some((owner) => owner.session === session);
			// Listed off the thread, and each record read again alone: every
			// session starting in a host runs this. Read on the thread, the
			// whole folder was read once and again for each of the session's
			// own records, holding every conversation in the host meanwhile.
			// On 25 November one reading of 2,958 took 1.7 to 3.3 s, and one
			// session owned 175.
			const ours = (await recallOff(dir)).filter(names);
			if (ours.length === 0) return 0;
			const us = await holderNow(facts, session);
			// The machine won't say when we started: the records stay as they
			// are, since an owner nobody can check is worse than an old one.
			if (us === undefined) return 0;
			const once = askedOnceWithTicks(
				facts === systemFacts ? tickFacts : facts,
			);
			let changed = 0;
			const left: unknown[] = [];
			for (const found of ours) {
				// Read again under the lock, so a holder that arrived since the
				// listing is kept.
				const reowned = underLock(found.identity.key, async () => {
					const tree = recordAgainAt(found.identity.key, found.path);
					if (tree === undefined || !names(tree)) return;
					const owners = named(tree);
					const kept: Owner[] = [];
					for (const owner of owners) {
						if (sameOwner(owner, us) || owner.session === session) continue;
						if ((await tickedStanding(owner, once)) === "gone") continue;
						kept.push(owner);
					}
					const already =
						owners.some((owner) => sameOwner(owner, us)) &&
						kept.length === owners.length - 1;
					if (already) return;
					// A sweep reads the record's last write as the last ask (see
					// askedAt), and a restart asks for nothing: written with a new
					// stamp, every tree a resumed session holds read as used that
					// moment, and a host roll kept them all from going for a day.
					const lastAsked = this.askedAt(tree.path, tree.identity.key);
					this.remember({ ...tree, owners: [...kept, us] });
					if (lastAsked !== undefined) {
						const at = new Date(lastAsked);
						try {
							utimesSync(fileFor(tree.identity.key), at, at);
						} catch {
							// The tree then reads as just used, which only keeps it.
						}
					}
					changed += 1;
				});
				try {
					await reowned;
				} catch (error) {
					// One record that can't be rewritten keeps its old owner, as
					// before; the rest of the session's trees still follow it, and
					// the failure is said once they have.
					left.push(error);
				}
			}
			if (left.length > 0) {
				const first = left[0];
				const why = first instanceof Error ? first.message : String(first);
				throw new Error(
					`${left.length} of its ${ours.length} records kept the old owner, since rewriting failed (${why})`,
					{ cause: first },
				);
			}
			return changed;
		},
	};
}
