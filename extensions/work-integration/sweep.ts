/**
 * Sweeping ended sessions' trees, a few minutes after a session starts
 * and every hour after.
 *
 * At a session's start rather than its end, since a session that is
 * killed never runs its end, and any later start sees every owner that
 * has ended since. A few minutes in, so a session's first turns don't
 * share the disk with a removal, and every hour, since a session can run
 * for days. Off the turn, and never waited on: what it did goes to a log
 * beside the trees' records, one JSON line a sweep, naming the trees
 * taken and those whose dev-shell roots were dropped. A sweep that
 * rests, since one ended within the last ninety minutes, writes none.
 *
 * Where a machine sweeps outside its hosts, as scripts/pi-sweep.ts does
 * from a timer, no session sweeps: each stands down for a week after any
 * start of that sweeper that loaded every provider the session has,
 * whether or not the run swept, so a host's one thread never carries a
 * sweep's work and a run stood down or missed waits for the next. The
 * two hours after a run of it that reached its end, which stood them
 * down before the sweeper said its starts, still do.
 *
 * Long because a host's sweep is one run from its timer to its log line:
 * the claims it asks, the stand-down beside the outside sweep, and what
 * it tells quests it took all read the same run's state, which split
 * files would pass back and forth.
 */

import { appendFileSync, mkdirSync } from "node:fs";
import { readdir, readlink } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { sessionSlot, withSession } from "../../lib/core/session/index.ts";
import {
	type SweptAside,
	type SweptTrees,
	type TreeClaims,
	WORK_TREE_CLAIMS,
	WORK_TREES_SWEPT,
} from "../../lib/core/work/events.ts";
import { resolvedPath, type UseSigns } from "../../lib/core/work/in-use.ts";
import { createTreeMemory } from "../../lib/core/work/memory.ts";
import { mergedPullHeads } from "../../lib/core/work/merged-branch.ts";
import { listTreeProviders } from "../../lib/core/work/register.ts";
import {
	type SweepOutcome,
	sweepEndedTrees,
} from "../../lib/core/work/sweep.ts";
import { armedAct } from "../../lib/core/work/sweep-armed.ts";
import type { Walked } from "../../lib/core/work/sweep-light.ts";
import { sweepLine } from "../../lib/core/work/sweep-line.ts";
import { keptForGit } from "../../lib/core/work/sweep-refused.ts";
import {
	SWEEP_REST_MS,
	sweeperHereSince,
	sweptOutsideSince,
	unsweptToSay,
} from "../../lib/core/work/sweep-rest.ts";
import {
	cgroupReads,
	createTally,
	talliedExec,
} from "../../lib/core/work/sweep-tally.ts";
import {
	type Booted,
	machineBooted,
} from "../../lib/internal/machine/booted.ts";
import { everyRealmsDir, stateDir } from "../../lib/internal/paths.ts";
import { MACHINES_OWN } from "../../lib/internal/process/pid-namespace.ts";
import { discoverQuests } from "../../lib/internal/quest/discovery/discovery.ts";
import {
	foldersOfSessionsNobodyClosed,
	sessionsNobodyClosed,
} from "../../lib/internal/quest/sessions/loaded.ts";
import { questWorkspacesRoot } from "../../lib/internal/quest/workspace/workspace-root.ts";
import { unattendedExec } from "../../lib/internal/sandbox/unattended-exec.ts";
import { rosterFolders } from "../../lib/internal/session/host-holds.ts";
import { cutTreeDir, treeRecordDir } from "../../lib/internal/work-records.ts";
import { census } from "../../lib/mesh/liveness.ts";
import { createPresences, type Presence } from "../../lib/mesh/presence.ts";
import { endedHereSign } from "./ended-here.ts";
import { nodeSigns } from "./node-stands.ts";
import { listedOpenFiles } from "./open-files.ts";
import { rememberStatuses } from "./status-memory.ts";
import {
	ON_A_CALL,
	SWEEP_ASKS_WITHIN_MS,
	SWEEP_JUDGES_WITHIN_MS,
	standsDownNow,
	sweepCallWatch,
} from "./sweep-call.ts";

/** How long after a session starts its first sweep runs. */
const FIRST_SWEEP_MS = 3 * 60 * 1000;

/** How often a session sweeps after its first. */
const SWEEP_EVERY_MS = 60 * 60 * 1000;

/**
 * How long a host's sweep goes on judging trees, in awake time from its
 * start. Unbounded, a host's sweep that began while the sweep outside the
 * hosts had missed two runs took other providers' ended trees one at a
 * time for hours, holding the machine's one lock, so every run outside
 * skipped: on 2 December one held it from 05:00 to past 08:30 while the
 * work trees rose from 1,407 to 1,419. The run outside waits up to half
 * an hour for the lock, so a host's sweep that stops judging well inside
 * that, its last take aside, hands the lock over within the wait. Since
 * a run judges for five minutes from its turn (`sweep-call.ts`), that
 * binds first; this still ends one whose wait for its turn was long.
 */
const HOST_SWEEP_JUDGES_FOR_MS = 20 * 60 * 1000;

/**
 * How long a session a crash or a signal took away keeps its trees:
 * a day, the time a restore after a reboot or a crash takes to be
 * noticed. A reopen after that finds its folder gone and starts in a
 * fallback one, and the sweep's log line names the branch to recut.
 * A session parked before a boot keeps its trees as long past the
 * boot, since the boot ended the marker the mesh knew it by. Every
 * later boot starts that day again for a park nobody has woken, so on
 * a machine booted each day such a session holds until its record is
 * pruned.
 */
const LOST_HOLDS_FOR_MS = 24 * 60 * 60 * 1000;

/** How many of the commonest reasons for keeping a tree a log line names. */
const KEPT_REASONS_NAMED = 8;

/** How many trees a log line names that a lock kept, each with its lock. */
const HELD_NAMED = 10;

/**
 * A tree's record lock held past the wait, in file-lock's words, the
 * lock's path before them, which may hold spaces.
 */
const LOCK_HELD = /^.+ has been held for over (\d+)s by .*$/s;

/**
 * A tree's record lock that changed hands too often to let the sweep in,
 * in file-lock's words, the lock's path before them.
 */
const LOCK_BUSY = /^.+ changed hands \d+ times in the (\d+)s since .*$/s;

/**
 * One conversation's sweep timers. In a session slot rather than module
 * state, since a host runs several conversations in one process: B's
 * start must not stop A's sweeps, nor B's close leave A sweeping never.
 * On plain pi the slot is one process symbol, as the module's were.
 */
interface Sweeps {
	first?: ReturnType<typeof setTimeout>;
	every?: ReturnType<typeof setInterval>;
}

const SWEEPS = "agentic-harness.work.sweeps.v1";

function sweeps(id: string | undefined): Sweeps {
	return sessionSlot<Sweeps>(SWEEPS, id, () => ({}));
}

/** Sweep a while after each session starts and hourly, until it ends. */
export function registerTreeSweeps(pi: ExtensionAPI): void {
	pi.on("session_start", (_event, ctx) => {
		const id = ctx.sessionManager.getSessionId();
		const own = sweeps(id);
		stopSweeps(own);
		// A timer fires outside any hook, so each sweep enters its own
		// conversation again: what it runs reads that conversation's state,
		// as the queue does, and a host refuses a call that names none.
		const sweep = () => void withSession(id, () => sweepOnce(pi));
		own.first = setTimeout(sweep, FIRST_SWEEP_MS);
		own.every = setInterval(sweep, SWEEP_EVERY_MS);
		// Neither keeps a pi that is otherwise done from exiting.
		own.first.unref();
		own.every.unref();
	});
	pi.on("session_shutdown", (_event, ctx) =>
		stopSweeps(sweeps(ctx.sessionManager.getSessionId())),
	);
}

function stopSweeps(own: Sweeps): void {
	if (own.first !== undefined) clearTimeout(own.first);
	if (own.every !== undefined) clearInterval(own.every);
	own.first = undefined;
	own.every = undefined;
}

/**
 * One sweep in a host, unless a sweeper outside every host starts here
 * and loads every provider this host has, or has lately judged the trees
 * of each, either of which stands it down before it reads anything.
 */
async function sweepOnce(pi: ExtensionAPI): Promise<void> {
	const lock = sweepLockPath();
	const judged = judgedProviders();
	const now = Date.now();
	const here = sweeperHereSince(lock, now, judged);
	if (here !== undefined) {
		// A sweeper that starts and never sweeps leaves a line here too.
		const unswept = unsweptToSay(lock, now);
		if (unswept !== undefined) {
			logSweep({ unsweptOutside: true, stoodDownFor: here, ...unswept }, now);
		}
		return;
	}
	if (sweptOutsideSince(lock, now, judged) !== undefined) return;
	// Held as the outside runner's is (`sweep-call.ts`): none begins
	// under a call, one begun since stands it down at its next tree, and
	// it asks and judges for minutes from its turn. On 8 December a
	// session's sweep walked 564 trees for twenty minutes.
	let unasked = false;
	const call = sweepCallWatch((trouble) => {
		if (unasked) return;
		unasked = true;
		logSweep({ callUnasked: trouble.why });
	});
	if (await call.look()) {
		logSweep({ ms: 0, stoodDownFor: ON_A_CALL }, now);
		return;
	}
	call.start();
	await sweepAndLog({
		// Asked only by a sweep that runs, as the sweep says why, and
		// waited on, so a quest answers from its tree as it stands now.
		claimed: async () => {
			const claims: TreeClaims = {
				paths: [],
				untilSpent: [],
				idleMayTake: [],
				claimedBy: new Map(),
				answering: [],
			};
			pi.events.emit(WORK_TREE_CLAIMS, claims);
			await Promise.all(claims.answering ?? []);
			return {
				held: claims.paths,
				untilSpent: claims.untilSpent ?? [],
				idleMayTake: claims.idleMayTake ?? [],
				claimedBy: claims.claimedBy ?? new Map(),
			};
		},
		// Whoever listed a tree it took stops listing a folder that is gone.
		// pi's bus reports a listener's error itself, never to the emitter.
		swept: (paths, branchesGone, asides) => {
			const swept: SweptTrees = {
				paths: [...paths],
				branchesGone: [...branchesGone],
				asides: [...asides],
			};
			pi.events.emit(WORK_TREES_SWEPT, swept);
		},
		restMs: SWEEP_REST_MS,
		stopsJudgingAt: performance.now() + HOST_SWEEP_JUDGES_FOR_MS,
		standsDownFor: () => standsDownNow(call),
		asksWithinMs: SWEEP_ASKS_WITHIN_MS,
		judgesWithinMs: SWEEP_JUDGES_WITHIN_MS,
	}).finally(() => call.stop());
}

/** Where every sweep on the machine takes its turn. */
export function sweepLockPath(): string {
	return join(stateDir("work"), "sweep.lock");
}

/**
 * The providers whose trees a sweep here judges: git's, which the sweep
 * judges itself, and each loaded provider that says whether a tree is
 * spent. Another provider's trees are kept whatever their state.
 */
export function judgedProviders(): string[] {
	const judged = new Set(["git-worktree"]);
	for (const provider of listTreeProviders()) {
		if (typeof provider.whyKept === "function") judged.add(provider.id);
	}
	return [...judged].sort();
}

/**
 * How a sweep ended: run to its end, run to its end without judging
 * every tree, rested after another, turned away by another holding the
 * lock, or failed.
 */
export type SweepEnd = "ran" | "partly" | "rested" | "skipped" | "failed";

/**
 * The trees held for good, those held only until spent, of those the
 * ones their holders let idle rules take while they live, and the ids
 * of the quests that list each.
 */
export interface SweepHolds {
	held: string[];
	untilSpent: string[];
	idleMayTake?: string[];
	claimedBy?: ReadonlyMap<string, readonly string[]>;
}

/** What a sweep asks of whoever runs it. */
export interface SweepAsks {
	/** The trees held for good, and those held only until spent. */
	claimed(): SweepHolds | Promise<SweepHolds>;
	/**
	 * Told the trees a sweep took, when it took any, the branches it
	 * deleted and where it put the work of each tree that held any, and
	 * waited on, so a process of its own doesn't end before its holders
	 * have forgotten the trees and said where their work went.
	 */
	swept(
		paths: readonly string[],
		branchesGone: readonly string[],
		asides: readonly SweptAside[],
	): void | Promise<void>;
	/** How long the machine rests after any sweep ends, if at all. */
	restMs?: number;
	/** Told why a sweep rested, for a runner that says so; nothing by default. */
	rested?(why: string): void;
	/**
	 * How many idle snapshots a live session holds the sweep may take, for
	 * a runner off every host's thread; the sweep's own few by default.
	 */
	idleTakes?: number;
	/**
	 * How long, in milliseconds of awake time from when it reaches them, the
	 * sweep may go on judging them past a host's share; no limit by default.
	 */
	idleWithinMs?: number;
	/**
	 * How long, in milliseconds of awake time, the sweep judges the other
	 * providers' ended trees before the idle phase, the rest after it; none
	 * before it by default.
	 */
	othersFirstWithinMs?: number;
	/**
	 * The moment on the sweep's awake clock, `performance.now`, past which
	 * it takes no more ended worktrees, idle trees or other providers'
	 * trees, for a runner its unit stops at a set time; no limit by default.
	 */
	stopsJudgingAt?: number;
	/**
	 * Why the sweep should take nothing more now, asked before every take;
	 * by default the act the machine has armed, read from this process's
	 * environment (`sweep-armed.ts`).
	 */
	standsDownFor?: () => string | undefined;
	/**
	 * How long the sweep asks ended trees their status, and how long it
	 * judges and takes, each in milliseconds of awake time from when its
	 * turn came; no limit by default (`sweep-call.ts`).
	 */
	asksWithinMs?: number;
	judgesWithinMs?: number;
	/** Waited on before each ended tree's status; nothing by default. */
	betweenTrees?: () => Promise<void>;
	/** Hears each tree as its status is asked or it is passed over. */
	walked?: (tree: Walked) => void;
	/**
	 * Waited on once between idle takes, before the next is judged or
	 * taken; nothing by default.
	 * Given, it marks a runner that paces its removals, the only one that
	 * finishes removals stopped part way.
	 */
	betweenIdleTakes?: () => Promise<void>;
	/**
	 * How long a sweep that finds another running waits its turn for the
	 * lock, in milliseconds of awake time; a host's stands down at once.
	 */
	lockWaitMs?: number;
	/**
	 * Whether it asks GitHub, once a repository, which pull requests merged
	 * at which heads, so a clean ended tree at one goes: for the runner
	 * outside every host, since a listing goes over the network with the
	 * machine's one sweep lock held.
	 */
	listsMerged?: boolean;
	/**
	 * Whether its git holds to the fence's guard in every repository, as
	 * a fenced session's does, whatever this process's own sandbox.
	 */
	fencedGit?: boolean;
	/**
	 * Told how each sweep that had its turn ended, in one line of counts,
	 * and why one failed or left trees unjudged, beside its line in the
	 * log, for a runner with a journal of its own. On 5 December a
	 * runner's journal held nothing of runs that took 80 minutes each,
	 * and what they did had to be asked of whoever could read the log.
	 */
	told?(why: string): void;
	/**
	 * Whether it counts where its reads went, by step, and tells that
	 * line after what it did or why it failed
	 * (lib/core/work/sweep-tally.ts): for the runner outside every host
	 * as its unit starts it, whose cgroup is its own. A host's holds
	 * every conversation's reads beside the sweep's, and a run by hand
	 * sits in its starter's unless a unit of its own started it
	 * (`readsAsked`, sweep-call.ts).
	 */
	readsTallied?: boolean;
	/**
	 * Asked once its reads are told, where they were tallied: whether
	 * the cgroup they were read from is still the run's alone. A no is
	 * told after them, since what joined may have read too.
	 */
	readsStillOwn?: () => boolean;
}

/** Told after a run's reads, where its cgroup was no longer its own. */
const READS_SHARED_BY_END =
	"its cgroup held more than this run by its end, so the reads above may count another program's";

/** One sweep, logged, which never throws, saying how it ended. */
export async function sweepAndLog(asks: SweepAsks): Promise<SweepEnd> {
	const started = Date.now();
	let line: Record<string, unknown>;
	// What a run that fails had counted, told as it fails.
	let reached:
		| Pick<SweepOutcome, "stepsMs" | "readBytes" | "idleMs">
		| undefined;
	let taken: string[] = [];
	let branchesGone: string[] = [];
	let asides: SweptAside[] = [];
	let end: SweepEnd = "failed";
	let swept: SweepOutcome | undefined;
	const reads = asks.readsTallied ? cgroupReads() : undefined;
	const tally = reads === undefined ? undefined : createTally(reads);
	try {
		// A quest holds trees the broker knows nothing of, and says so
		// when asked, as it does for reclaim. A live quest's trees are held
		// only until spent: once every session that used one has ended, and
		// no live session works in it by its own record, a host's roster
		// included, reclaim's rules take it, never with a stash on it or a
		// commit no remote holds. On 11 November, before sessions' folders
		// counted as in use, one sweep so took 154 trees, among them the
		// folder a hosted conversation worked in; on 19 November 280 claimed
		// trees whose sessions had ended held 5.6 GiB.
		const plain = unattendedExec(undefined, {
			fenced: asks.fencedGit === true,
		});
		const exec = tally === undefined ? plain : talliedExec(plain, tally);
		const statuses = rememberStatuses(
			exec,
			join(stateDir("work"), "sweep-status.json"),
		);
		const outcome = await sweepEndedTrees({
			exec,
			statusExec: statuses.exec,
			memory: createTreeMemory(treeRecordDir()),
			claims: () => asks.claimed(),
			lockPath: sweepLockPath(),
			...(reads === undefined ? {} : { readBytes: reads.readBytes }),
			failedWith: (one) => {
				reached = one;
			},
			...(asks.restMs === undefined ? {} : { restMs: asks.restMs }),
			...(asks.idleTakes === undefined ? {} : { idleTakes: asks.idleTakes }),
			...(asks.idleWithinMs === undefined
				? {}
				: { idleWithinMs: asks.idleWithinMs }),
			...(asks.othersFirstWithinMs === undefined
				? {}
				: { othersFirstWithinMs: asks.othersFirstWithinMs }),
			...(asks.stopsJudgingAt === undefined
				? {}
				: { stopsJudgingAt: asks.stopsJudgingAt }),
			standsDownFor:
				asks.standsDownFor ?? (() => armedAct(process.env, Date.now())),
			...(asks.asksWithinMs === undefined
				? {}
				: { asksWithinMs: asks.asksWithinMs }),
			...(asks.judgesWithinMs === undefined
				? {}
				: { judgesWithinMs: asks.judgesWithinMs }),
			...(asks.betweenTrees === undefined
				? {}
				: { betweenTrees: asks.betweenTrees }),
			...(asks.walked === undefined ? {} : { walked: asks.walked }),
			// By chance, and only among trees judged equally long ago, as
			// all are where no turns are kept yet: the turns give every
			// tree its run, and chance keeps one tree that ends each run
			// before anything is remembered from being first for good.
			walkFrom: Math.floor(Math.random() * 2 ** 31),
			...(asks.betweenIdleTakes === undefined
				? {}
				: { betweenIdleTakes: asks.betweenIdleTakes }),
			...(asks.lockWaitMs === undefined ? {} : { lockWaitMs: asks.lockWaitMs }),
			...(asks.listsMerged
				? {
						mergedHeads: (checkout: string, base: string) =>
							mergedPullHeads(exec, checkout, base),
					}
				: {}),
			wentWithFinishedWork: inFinishedQuest,
			providers: listTreeProviders,
			// Stopped removals are finished only by a runner that paces its
			// removals, off every host's thread: ten recursive removals back
			// to back, one of 1.3 GiB, would fill a host's file pool while
			// its sessions wait on it.
			...(asks.betweenIdleTakes === undefined
				? {}
				: { treesDir: cutTreeDir() }),
			...useSigns(),
		});
		// Only a sweep that asked saves: one that rested or found another
		// running asked nothing. One that stood down part way saves too:
		// what it learnt of the trees it asked is kept, and the memory
		// carries the rest over, so the run after the call asks neither.
		if (outcome.rested === undefined && outcome.skipped === undefined) {
			statuses.save(outcome.refused.map((tree) => tree.path));
		}
		// A sweep that rested did nothing, and the one before it said what
		// it did: a line for each filled the log at one every 3 seconds on
		// 18 November. One that found another running still says so, as
		// the only sign of a sweep that holds the lock and never ends.
		if (outcome.rested !== undefined) {
			asks.rested?.(outcome.rested);
			return "rested";
		}
		line = said(outcome);
		swept = outcome;
		taken = outcome.taken.map((tree) => tree.path);
		// A tree whose leftovers wouldn't go is refused, yet its folder
		// has left its path and its work is under a ref all the same.
		asides = [...outcome.taken, ...outcome.refused].flatMap((tree) =>
			tree.aside === undefined || tree.asideIn === undefined
				? []
				: [{ path: tree.path, ref: tree.aside, checkout: tree.asideIn }],
		);
		branchesGone = [
			...outcome.taken.flatMap((tree) =>
				tree.branchGone && tree.branch !== undefined ? [tree.branch] : [],
			),
			...outcome.branches.flatMap((checkout) =>
				checkout.went.map((went) => went.branch),
			),
		];
		end =
			outcome.skipped !== undefined
				? "skipped"
				: outcome.idleUnjudged !== undefined ||
						outcome.othersUnjudged !== undefined
					? "partly"
					: "ran";
		if (outcome.idleUnjudged !== undefined) {
			asks.told?.(`left idle snapshots unjudged: ${outcome.idleUnjudged}`);
		}
		if (outcome.othersUnjudged !== undefined) {
			asks.told?.(
				`left other providers' ended trees unjudged before the idle phase: ${outcome.othersUnjudged}`,
			);
		}
	} catch (error) {
		// What it had counted when it failed, which its outcome can't say.
		line = {
			failed: messageOf(error),
			...(reached?.stepsMs === undefined ? {} : { stepsMs: reached.stepsMs }),
			...(reached?.readBytes === undefined
				? {}
				: { readMb: megabytesBy(reached.readBytes) }),
			...(reached?.idleMs === undefined ? {} : { idleMs: reached.idleMs }),
		};
		asks.told?.(`failed: ${messageOf(error)}`);
	}
	// Dated and timed from its turn, not from the wait for it.
	const waited = typeof line.waitedMs === "number" ? line.waitedMs : 0;
	const ms = Math.max(0, Date.now() - started - waited);
	logSweep({ ms, ...line }, started + waited);
	if (swept !== undefined) {
		const [keptMostFor] = Object.entries(
			commonest(swept.kept.map((one) => one.why)),
		);
		try {
			asks.told?.(
				sweepLine(swept, {
					end,
					ms,
					...(keptMostFor === undefined ? {} : { keptMostFor }),
				}),
			);
		} catch {
			// A journal that takes no line: the log holds it, and the holders
			// are still told what was taken.
		}
	}
	try {
		// Said of a sweep that failed too, which may have read the most.
		const reads = tally?.said();
		if (reads !== undefined) asks.told?.(reads);
		if (reads !== undefined && asks.readsStillOwn?.() === false) {
			asks.told?.(READS_SHARED_BY_END);
		}
	} catch {
		// A journal that takes no line: the count is lost and nothing else.
	}
	// A branch deleted with no tree taken is said too: a holder still
	// keeping its alias from an earlier take lets it go.
	if (taken.length > 0 || branchesGone.length > 0 || asides.length > 0) {
		try {
			await asks.swept(taken, branchesGone, asides);
		} catch (error) {
			// The trees are gone either way, and a holder that still lists
			// one lists a path to nothing, which holds nothing; the line says
			// how many trees and deleted branches it couldn't be told of.
			logSweep({
				unforgotten: taken.length,
				unforgottenBranches: branchesGone.length,
				why: messageOf(error),
			});
		}
	}
	return end;
}

/** What an error says, whatever was thrown. */
function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/**
 * Write one line to the sweep's log, dated `at`, in milliseconds since
 * the epoch: a sweep's outcome, or a tree a sweep took being cut afresh.
 */
export function logSweep(line: Record<string, unknown>, at = Date.now()): void {
	const dir = stateDir("work");
	try {
		mkdirSync(dir, { recursive: true });
		appendFileSync(
			join(dir, "sweep.log"),
			`${JSON.stringify({ at: new Date(at).toISOString(), pid: process.pid, ...line })}\n`,
		);
	} catch {
		// The log is for reading afterwards; a sweep that can't write it
		// has still done what it did, and a timer has nobody to tell.
	}
}

/** The statuses a quest has once its work is done. */
const FINISHED = new Set(["concluded", "retired"]);

/**
 * Whether a git folder lay in the scratch folder of a quest that has
 * concluded or retired. Conclude takes the whole scratch folder, and a
 * clone in it goes too, leaving the trees cut from it with nothing.
 */
function inFinishedQuest(gitDir: string): boolean {
	const within = relative(questWorkspacesRoot(), gitDir);
	if (within.startsWith("..") || isAbsolute(within)) return false;
	const id = within.split(sep)[0] ?? "";
	// Scratch folders are the machine's, and their quest may be any realm's.
	for (const dir of everyRealmsDir("data", "quest-workflow")) {
		const { index } = discoverQuests(join(dir, "quests"));
		const status = index.quests.get(id)?.doc.frontMatter.status;
		if (status !== undefined) return FINISHED.has(status);
	}
	return false;
}

/**
 * What tells a tree is in use on this machine beyond its record's
 * owners, for whatever takes trees whose owners have ended.
 */
export function useSigns(booted: Booted = machineBooted): UseSigns {
	// One census for both signs, since each asks every presence again,
	// and one reading of every process's folder for the sweep.
	let present: Promise<readonly Presence[]> | undefined;
	let standing: Promise<string[]> | undefined;
	const onTheMesh = () => {
		present ??= presentNow();
		return present;
	};
	return {
		liveSessions: () => liveSessions(onTheMesh, booted),
		sessionFolders: () => sessionFolders(onTheMesh),
		standingIn: () => {
			standing ??= standingIn();
			return standing;
		},
		busyAmong,
		...bootedAt(),
		...nodeSigns(),
		...endedHereSign(() => liveSessions(onTheMesh, booted)),
	};
}

/** The sessions on the mesh now, in every realm: trees are the machine's. */
async function presentNow(): Promise<readonly Presence[]> {
	const everyone = everyRealmsDir("state", "mesh-workflow").flatMap((dir) =>
		createPresences(join(dir, "presence")).all(),
	);
	return (await census(everyone)).present;
}

/**
 * The folders live sessions work in, wherever they run: those on the
 * mesh now, those nobody closed or that are parked, and those a host
 * keeps for its resume, whose folder is no process's working folder.
 */
async function sessionFolders(
	onTheMesh: () => Promise<readonly Presence[]>,
): Promise<string[]> {
	const [present, recorded] = await Promise.all([
		onTheMesh(),
		Promise.all(
			everyRealmsDir("state", "quest-workflow").map((dir) =>
				foldersOfSessionsNobodyClosed(
					join(dir, "sessions"),
					Date.now() - LOST_HOLDS_FOR_MS,
				),
			),
		),
	]);
	return [
		...present.flatMap((one) => (one.cwd === undefined ? [] : [one.cwd])),
		...recorded.flat(),
		...everyRealmsDir("state", "host-rosters").flatMap((dir) =>
			rosterFolders(dir),
		),
	];
}

/**
 * The sessions that still hold their trees, by session id: those on
 * the mesh now, those nobody closed, which restore brings back, and
 * those parked before the machine `booted`, which a wake brings back.
 */
async function liveSessions(
	onTheMesh: () => Promise<readonly Presence[]>,
	booted: Booted,
): Promise<ReadonlySet<string>> {
	const [present, unclosed] = await Promise.all([
		onTheMesh(),
		// A session the machine's shutdown or a closed window took away is
		// one restore brings back, and it comes back to the trees it had;
		// so does one a boot found parked, once it is woken.
		Promise.all(
			everyRealmsDir("state", "quest-workflow").map((dir) =>
				sessionsNobodyClosed(
					join(dir, "sessions"),
					Date.now() - LOST_HOLDS_FOR_MS,
					booted,
				),
			),
		),
	]);
	return new Set([
		...present.map((one) => one.session),
		...unclosed.flatMap((ids) => [...ids]),
	]);
}

/**
 * The working folder of every process the kernel lists, which on a
 * machine without `/proc` is none. Each is read off the event loop,
 * which reading a thousand at once in one step held for 469 ms in a
 * shared host (OSPHT4, 14 November 2026).
 */
async function standingIn(): Promise<string[]> {
	let pids: string[];
	try {
		pids = (await readdir("/proc")).filter((name) => /^\d+$/.test(name));
	} catch {
		// No /proc, as on macOS: the other guards still stand.
		return [];
	}
	const folders = await Promise.all(
		pids.map((pid) =>
			readlink(join("/proc", pid, "cwd")).catch(
				// Ended since the listing, or another user's: nothing to read.
				() => undefined,
			),
		),
	);
	return folders.filter((folder) => folder !== undefined);
}

/**
 * How many processes' links are read at once. Each read waits its turn
 * on libuv's few threads, which a shared host's other conversations need
 * too, and a machine's processes hold tens of thousands of descriptors.
 */
const PROCESSES_AT_ONCE = 64;

/**
 * Whether this process sees the machine's own processes, rather than a
 * namespace's share of them as in a container or the fence.
 */
export async function seesEveryProcess(
	link: (path: string) => Promise<string> = readlink,
): Promise<boolean> {
	try {
		return (await link("/proc/self/ns/pid")) === MACHINES_OWN;
	} catch {
		// No /proc, as on macOS.
		return false;
	}
}

/**
 * Whether `/proc` lists the machine's first process, as it does to a
 * reader who sees everyone's, and not where it is mounted to hide other
 * users' processes.
 */
export async function listsFirstProcess(
	list: (path: string) => Promise<string[]> = (path) => readdir(path),
): Promise<boolean> {
	try {
		return (await list("/proc")).includes("1");
	} catch {
		// No /proc, as on macOS.
		return false;
	}
}

/**
 * Errors that mean a process has nothing to read: it ended since the
 * listing, or it is another user's or keeps itself unreadable, as an
 * agent holding keys does. Any other, such as running out of files or
 * memory, means the reading can't be trusted.
 */
const NOTHING_TO_READ = new Set(["ENOENT", "ESRCH", "EACCES", "EPERM"]);

/** The error a read of a process's links can't trust, or nothing. */
function untrusted(error: unknown): unknown {
	const code =
		error instanceof Error && "code" in error ? error.code : undefined;
	return typeof code === "string" && NOTHING_TO_READ.has(code)
		? undefined
		: error;
}

/**
 * Which of `paths` a process running now works in or holds a file open
 * in, or a live session's folder lies in, read afresh from the kernel's
 * links (its folder, its program and its open files; not its mapped
 * files) and the sessions' records, or on macOS, which has no `/proc`,
 * from what lsof lists of this account's processes. Nothing when this
 * process sees only a namespace's share of `/proc`, as in a container,
 * when lsof fails, or when a read fails for any reason but its process
 * having nothing to read, so a tree a session still open holds is never
 * taken on a reading that may have missed what holds it.
 */
function busyAmong(
	paths: readonly string[],
): Promise<ReadonlySet<string> | undefined> {
	return busyAmongBy(paths, {
		readdir: (path) => readdir(path),
		readlink,
		sessionFolders: () => sessionFolders(presentNow),
		...(process.platform === "darwin"
			? { openFiles: () => listedOpenFiles() }
			: {}),
	});
}

/** Where {@link busyAmongBy} reads the kernel's links and the sessions. */
export interface ProcessReads {
	readlink(path: string): Promise<string>;
	readdir(path: string): Promise<string[]>;
	sessionFolders(): Promise<readonly string[]>;
	/**
	 * On a machine with no `/proc`, what lsof lists of the processes'
	 * files, one field a line, whole, or nothing when it can't say it
	 * listed them all.
	 */
	openFiles?(): Promise<string | undefined>;
}

/**
 * {@link busyAmong}, reading through `reads`, so a test can hand it a
 * machine whose reads fail as a real one's can.
 */
export async function busyAmongBy(
	paths: readonly string[],
	reads: ProcessReads,
): Promise<ReadonlySet<string> | undefined> {
	const asked = new Set(paths);
	const busy = new Set<string>();
	// Up a link's folders rather than across every path, since a sweep
	// asks of hundreds of trees and a machine holds tens of thousands.
	const mark = (link: string) => {
		for (let at = link; at.startsWith("/"); at = dirname(at)) {
			if (asked.has(at)) busy.add(at);
			if (at === "/") break;
		}
	};
	const whole =
		reads.openFiles === undefined
			? await readProcesses(reads, mark, () => busy.size >= asked.size)
			: markListed(await reads.openFiles(), mark);
	if (!whole) return undefined;
	// A session's folder may name a link; the kernel's are real paths.
	for (const folder of await reads.sessionFolders()) {
		mark(resolvedPath(folder));
	}
	return busy;
}

/**
 * Marks each file lsof `listed` names, its name fields alone (`n` and a
 * path; a socket or pipe names none), and says whether there was a
 * listing at all.
 */
function markListed(
	listed: string | undefined,
	mark: (path: string) => void,
): boolean {
	if (listed === undefined) return false;
	for (const line of listed.split("\n")) {
		if (line.startsWith("n/")) mark(line.slice(1));
	}
	return true;
}

/**
 * Marks the folder, program and open files of each process `/proc` lists,
 * until `done` says every tree asked of is marked, and says whether the
 * reading was whole.
 */
async function readProcesses(
	reads: ProcessReads,
	mark: (link: string) => void,
	done: () => boolean,
): Promise<boolean> {
	const { readlink, readdir } = reads;
	let pids: string[];
	try {
		if (!(await seesEveryProcess(readlink))) return false;
		pids = (await readdir("/proc")).filter((name) => /^\d+$/.test(name));
	} catch {
		return false;
	}
	// A /proc mounted to hide other users' processes leaves them out of
	// the listing without an error, so the reading would count as whole
	// when it isn't. The machine's first process is listed to a reader
	// who sees everyone, and hidden from one who doesn't. This says only
	// that the listing is whole: another user's links still refuse to be
	// read on any /proc, and are passed over, as the sweep's notes say.
	if (!pids.includes("1")) return false;
	// A read failing for any other reason than the process having nothing
	// to read makes the whole reading unknown, so a tree is never taken
	// on a walk that missed what held it.
	let failed: unknown;
	const read = async <T>(what: Promise<T>, none: T): Promise<T> => {
		try {
			return await what;
		} catch (error) {
			failed ??= untrusted(error);
			return none;
		}
	};
	let next = 0;
	const reader = async () => {
		while (next < pids.length && !done() && failed === undefined) {
			const proc = join("/proc", pids[next++] ?? "");
			mark(await read(readlink(join(proc, "cwd")), ""));
			mark(await read(readlink(join(proc, "exe")), ""));
			const fds = join(proc, "fd");
			for (const fd of await read(readdir(fds), [] as string[])) {
				mark(await read(readlink(join(fds, fd)), ""));
			}
		}
	};
	await Promise.all(
		Array.from({ length: Math.min(PROCESSES_AT_ONCE, pids.length) }, reader),
	);
	return failed === undefined;
}

/** When this boot began, where the machine will say. */
function bootedAt(): { bootedAt?: number } {
	const at = machineBooted();
	return at === undefined ? {} : { bootedAt: at };
}

/** Bytes by name as whole megabytes by name. */
function megabytesBy(bytes: Readonly<Record<string, number>>) {
	return Object.fromEntries(
		Object.entries(bytes).map(([name, read]) => [
			name,
			Math.round(read / (1024 * 1024)),
		]),
	);
}

/** A sweep's outcome as its log line holds it. */
function said(outcome: SweepOutcome): Record<string, unknown> {
	// A wait is said apart, so a run's own time reads without it.
	const waited =
		outcome.waitedMs === undefined ? {} : { waitedMs: outcome.waitedMs };
	if (outcome.skipped !== undefined) {
		return { skipped: outcome.skipped, ...waited };
	}
	return {
		// Each says why, from where it was taken (sweep-why.ts).
		taken: outcome.taken,
		refused: outcome.refused,
		kept: outcome.kept.length,
		keptFor: commonest(outcome.kept.map((one) => one.why)),
		// keptFor counts a lock as one reason, so which trees it kept, and
		// which lock and pid to look at, are said here.
		...held(outcome.kept),
		// keptFor counts a refused git as one reason too, so which kinds of
		// refusal kept trees, and one tree of each, are said here.
		...keptForGit(outcome.gitWouldntRun),
		dropped: outcome.dropped,
		// Each named with its commit, so a wrong one can be put back; a
		// sweep takes at most 500 a checkout, so a first one's line is long
		// once, not every time.
		...(outcome.branches.length === 0 ? {} : { branches: outcome.branches }),
		...(outcome.idleUnjudged === undefined
			? {}
			: { idleUnjudged: outcome.idleUnjudged }),
		// A run its count or time cut short says how many it left, so it
		// reads apart from one that found no more idle.
		...(outcome.idleLeft === undefined ? {} : { idleLeft: outcome.idleLeft }),
		...(outcome.idleWorktreesLeft === undefined
			? {}
			: { idleWorktreesLeft: outcome.idleWorktreesLeft }),
		...(outcome.idleProvidedLeft === undefined
			? {}
			: { idleProvidedLeft: outcome.idleProvidedLeft }),
		...(outcome.idleProvidedStood === undefined
			? {}
			: { idleProvidedStood: outcome.idleProvidedStood }),
		...(outcome.othersStood === undefined
			? {}
			: { othersStood: outcome.othersStood }),
		// The kept trees it passed over unjudged, as what kept each stood.
		...(outcome.idleStood === undefined
			? {}
			: { idleStood: outcome.idleStood }),
		// What the node's word of sessions kept, or why it wasn't read.
		...(outcome.node === undefined ? {} : { node: outcome.node }),
		...(outcome.endedStood === undefined
			? {}
			: { endedStood: outcome.endedStood }),
		...(outcome.endedLeft === undefined
			? {}
			: { endedLeft: outcome.endedLeft }),
		...(outcome.idlePast ? { idlePast: true } : {}),
		// The trees held with no holder seen running and nothing else
		// keeping them: those whose record names no pid namespace, which
		// only the machine's first can end, and those whose holder the
		// machine's processes couldn't be read well enough to end.
		...(outcome.heldUntold === undefined
			? {}
			: { heldUntold: outcome.heldUntold }),
		...(outcome.heldUnseen === undefined
			? {}
			: { heldUnseen: outcome.heldUnseen }),
		...(outcome.stoodDownFor === undefined
			? {}
			: { stoodDownFor: outcome.stoodDownFor }),
		...(outcome.othersLeft === undefined
			? {}
			: { othersLeft: outcome.othersLeft }),
		// The share before the idle phase: how long it took, what failed in
		// it, and whether the lock was lost by its end.
		...(outcome.othersFirstMs === undefined
			? {}
			: { othersFirstMs: outcome.othersFirstMs }),
		// Which of those trees' turns took longest, so a share past its
		// bound says what held it.
		...(outcome.othersFirstSlowest === undefined
			? {}
			: { othersFirstSlowest: outcome.othersFirstSlowest }),
		...(outcome.othersUnjudged === undefined
			? {}
			: { othersUnjudged: outcome.othersUnjudged }),
		// Which of the two shares of ended trees went first, and how long
		// each step before the idle phase took, so a run that reached none
		// of one share says what spent its moment.
		...(outcome.ledBy === undefined ? {} : { ledBy: outcome.ledBy }),
		...(outcome.ledUnwritten === undefined
			? {}
			: { ledUnwritten: outcome.ledUnwritten }),
		...(outcome.stepsMs === undefined ? {} : { stepsMs: outcome.stepsMs }),
		// What each step and share read off disk, in megabytes, and the
		// two stretches past the idle phase that no step times: a run that
		// reads gigabytes says where, a provider's own programs included.
		...(outcome.readBytes === undefined
			? {}
			: { readMb: megabytesBy(outcome.readBytes) }),
		...(outcome.afterIdleMs === undefined
			? {}
			: { afterIdleMs: outcome.afterIdleMs }),
		...(outcome.rootsMs === undefined ? {} : { rootsMs: outcome.rootsMs }),
		...(outcome.lockLost ? { lockLost: true } : {}),
		// A run whose holders' let-go trees came to none says why, so eight
		// runs taking none of them can't pass unexplained again.
		...(outcome.idleLetGoNone === undefined
			? {}
			: { idleLetGoNone: outcome.idleLetGoNone }),
		// The idle phase's own time, so a slow run says whether its snapshots
		// or the ended trees before them took it.
		...(outcome.idleMs === undefined ? {} : { idleMs: outcome.idleMs }),
		...(outcome.unlisted === undefined ? {} : { unlisted: outcome.unlisted }),
		...waited,
	};
}

/** The first trees a lock kept, with its words, or nothing when none. */
function held(kept: SweepOutcome["kept"]): {
	held?: { path: string; why: string }[];
} {
	const locked = kept
		.filter((one) => LOCK_HELD.test(one.why) || LOCK_BUSY.test(one.why))
		.slice(0, HELD_NAMED)
		.map(({ path, why }) => ({ path, why }));
	return locked.length === 0 ? {} : { held: locked };
}

/**
 * The commonest reasons trees were kept, with how many each, so a log
 * line says what stands between the disk and its trees without naming
 * five hundred of them.
 */
function commonest(whys: readonly string[]): Record<string, number> {
	const counts = new Map<string, number>();
	for (const said of whys) {
		// Reasons that name their tree's branch, lock or folder, each counted
		// as one reason: told apart by a path or a pid, a tree kept for its
		// record's lock would never be among the commonest, and went unseen.
		const why = said
			.replace(
				/^(nothing holds it, but )\S+( is not contained in trunk)/,
				"$1its branch$2",
			)
			.replace(
				LOCK_HELD,
				"its record's lock was held for over $1s by a process still running",
			)
			.replace(
				LOCK_BUSY,
				"its record's lock changed hands for $1s without the sweep getting a turn",
			)
			// The World provider's words for a tree whose src git can't read.
			.replace(/^git can't read .+$/s, "git can't read its folder");
		counts.set(why, (counts.get(why) ?? 0) + 1);
	}
	return Object.fromEntries(
		[...counts].sort(([, a], [, b]) => b - a).slice(0, KEPT_REASONS_NAMED),
	);
}
