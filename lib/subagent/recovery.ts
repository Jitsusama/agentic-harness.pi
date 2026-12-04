import { readdir } from "node:fs/promises";
import { join } from "node:path";
import {
	type StartTicks,
	startTicksFromProc,
} from "../internal/process-ticks.ts";
import type {
	ReviewerArtifactsStore,
	ReviewerRunPaths,
	ReviewerTerminalState,
} from "./artifacts.ts";
import { safeSegment } from "./errno.ts";
import type { LeaseRecord, ProcessFacts } from "./lease.ts";
import {
	countedElsewhere,
	sameProcess,
	standingOf,
	supervisorStanding,
	systemFacts,
} from "./lease.ts";
import type { ReviewerUsage } from "./subagent.ts";

/** Compact recovered result for a supervised reviewer job. */
/**
 * How long one session's look for orphaned reviewers stands for every
 * session on the machine (`first-in-window.ts`). Long enough to cover
 * a restart's or an install's whole wave of starts, which land within
 * a minute or two; short beside the three quarters of an hour an
 * orphan can run.
 */
export const ORPHAN_LOOK_WINDOW_MS = 5 * 60 * 1000;

export interface RecoveredReviewerResult {
	readonly runId: string;
	readonly reviewerId: string;
	readonly state: ReviewerTerminalState;
	readonly exitCode: number;
	readonly finalAssistantText: string;
	readonly usage?: ReviewerUsage;
	readonly warnings: readonly string[];
	readonly resultPath: string;
}

/** Last-known progress snapshot loaded from disk. */
export interface RecoveredReviewerProgress {
	readonly runId: string;
	readonly reviewerId: string;
	readonly state: string;
	readonly activity: string;
	readonly updatedAt: string;
}

/** A reviewer's own process, killed because nothing was left to own it. */
export interface ReapedReviewerChild {
	readonly runId: string;
	readonly reviewerId: string;
	readonly pid: number;
}

/**
 * How a reaper decides, and how it kills.
 *
 * Injected because both answers are about the machine rather than
 * about recovery, and because a test that reaps for real is a test
 * that kills a process by a number it read from a file.
 */
export interface ReaperDeps extends ProcessFacts {
	/** A process's start in ticks since boot, where the machine keeps them. */
	readonly startTicks?: StartTicks;
	/** Signal the process group this pid leads. */
	kill(pid: number, signal: "SIGTERM" | "SIGKILL"): void;
	/** Pause, so a terminated process has a moment to go. */
	wait(ms: number): Promise<void>;
}

/** Summary of startup recovery across supervised reviewer runs. */
export interface RecoverySummary {
	readonly completed: readonly RecoveredReviewerResult[];
	readonly active: readonly RecoveredReviewerProgress[];
	readonly stale: readonly RecoveredReviewerProgress[];
	/** Reviewer processes killed because their supervisor was gone. */
	readonly reaped: readonly ReapedReviewerChild[];
	readonly warnings: readonly string[];
}

interface ResultFile {
	readonly state: ReviewerTerminalState;
	readonly exitCode: number;
	readonly finalAssistantText: string;
	readonly usage?: ReviewerUsage;
	readonly warnings?: readonly string[];
}

interface ProgressFile {
	readonly runId?: string;
	readonly reviewerId?: string;
	readonly state?: string;
	readonly activity?: string;
	readonly updatedAt?: string;
}

/**
 * How the walk shares the thread with whatever else wants it.
 *
 * Injected so a test can stand a slow walk up without one: the default
 * reads the real clock and waits a turn of the loop.
 */
export interface Pace {
	/** Milliseconds on a clock that only goes forward. */
	now(): number;
	/** Give the thread back, so what waits on it runs before the walk goes on. */
	giveBack(): Promise<void>;
}

/**
 * How long the walk may keep the thread before giving it back.
 *
 * A reviewer costs about two milliseconds of the thread, building its
 * paths and reading its files: 1.3 s over 737 reviewers on a wake on
 * 15 November, taking 108 to 283 ms of each second while sessions
 * were starting beside it. Twenty keeps any one stretch
 * well under the 50 ms a key typed meanwhile can wait unnoticed.
 */
const WALK_SLICE_MS = 20;

/** The real clock, and a turn of the loop. */
const systemPace: Pace = {
	now: () => performance.now(),
	giveBack: () => new Promise((resolve) => setImmediate(resolve)),
};

/** Recover durable supervised reviewer state after extension activation or reload. */
export async function recoverReviewerRuns(
	store: ReviewerArtifactsStore,
	reaper: ReaperDeps = systemReaper,
	pace: Pace = systemPace,
): Promise<RecoverySummary> {
	const completed: RecoveredReviewerResult[] = [];
	const active: RecoveredReviewerProgress[] = [];
	const stale: RecoveredReviewerProgress[] = [];
	const reaped: ReapedReviewerChild[] = [];
	const warnings: string[] = [];
	let since = pace.now();
	for (const runDir of await listDirs(store.runsDir)) {
		const reviewersDir = join(store.runsDir, runDir, "reviewers");
		for (const reviewerDir of await listDirs(reviewersDir)) {
			// Between reviewers, never inside one, so a reviewer is always
			// judged from one reading of its files.
			if (pace.now() - since >= WALK_SLICE_MS) {
				await pace.giveBack();
				since = pace.now();
			}
			const ids = await idsOf(store, runDir, reviewerDir);
			if (ids === undefined) continue;
			const { runId, reviewerId } = ids;
			const paths = store.paths(runId, reviewerId);
			try {
				const result = await store.readJson<ResultFile>(paths.resultPath);
				if (result !== null) {
					completed.push({
						runId,
						reviewerId,
						state: result.state,
						exitCode: result.exitCode,
						finalAssistantText: result.finalAssistantText,
						...(result.usage ? { usage: result.usage } : {}),
						warnings: result.warnings ?? [],
						resultPath: paths.resultPath,
					});
					continue;
				}
				const progress = await readProgress(store, paths, runId, reviewerId);
				const lease = await store.readJson<LeaseRecord>(paths.leasePath);
				// The same reader the collect path uses. Two readings of one
				// file that disagree is how a supervisor gets filed as
				// healthy here and dead there, and the asymmetry bites worst
				// on this side: a recycled pid reads as alive, the run is
				// filed active, and the orphan holding a model is never
				// cancelled or reaped.
				const standing = await supervisorStanding(
					store,
					runId,
					reviewerId,
					reaper,
				);
				if (standing.kind === "running" || standing.kind === "starting") {
					// Starting counts as active here, and the distinction is
					// the whole reason it exists. A run whose directory is
					// there and whose lease is not is one that began moments
					// ago, since the lease is written before anything is
					// spawned; filing it stale means a session starting in
					// that window cancels a job another session just
					// dispatched. There is nothing to reap either way, because
					// nothing has been spawned yet.
					active.push(progress);
				} else {
					// Only the first time. Nothing empties this population:
					// the progress and lease files stay exactly as they are,
					// so every later session finds the same runs, and a
					// caller reporting what it found would say the same line
					// forever. The cancellation already on disk is the record
					// that somebody has been here, and it is the only marker
					// that survives the process that wrote it.
					const told =
						(await store.readJson<unknown>(paths.cancelPath)) !== null;
					// Asked once. A request already there is what the supervisor
					// would read, and keeps the reason of whoever asked first;
					// writing it again at every start rewrote two thousand files
					// apiece on 3 November.
					if (!told) {
						stale.push(progress);
						await store.requestReviewerCancellation(
							runId,
							reviewerId,
							"startup-stale",
						);
					}
					// The cancellation above is read by the supervisor, and
					// the supervisor is what just failed to answer. Its child
					// is a reviewer nobody is watching, holding a model open
					// against its own wall clock: three quarters of an hour
					// of an expensive model with no one to give the answer
					// to. Nothing else can reach it, because the pid was only
					// ever known to the process that died.
					const killed = await reap(lease, reaper);
					if (killed !== undefined) {
						reaped.push({ runId, reviewerId, pid: killed });
					}
				}
			} catch (error) {
				warnings.push(
					`Could not recover reviewer ${runId}/${reviewerId}: ${errorMessage(error)}`,
				);
			}
		}
	}
	return { completed, active, stale, reaped, warnings };
}

/**
 * Kill a reviewer whose supervisor is gone, if it is safe to say it is
 * the same process the lease named.
 *
 * Refusing is the default, and every uncertainty resolves that way: an
 * unknown start time, a platform that cannot report one, a process
 * whose birth does not match the lease's. The cost of refusing is a
 * reviewer that runs to its own backstop and stops; the cost of being
 * wrong is signalling a process group that has nothing to do with us,
 * and the pid space is small enough that this is not a remote
 * possibility on a machine that has been up for a while.
 *
 * SIGTERM first, because pi flushes its session on the way out and a
 * reviewer's journal is worth the pause. Then it is checked, and
 * escalated if it is still there, because a kill nobody confirms is a
 * report rather than an outcome.
 */
async function reap(
	lease: LeaseRecord | null,
	reaper: ReaperDeps,
): Promise<number | undefined> {
	if (lease === null) return undefined;
	if (typeof lease.completedAt === "string") return undefined;
	// Its child's pid names another process here, or none.
	if (countedElsewhere(lease, reaper)) return undefined;
	const pid = lease.childPid;
	const spawned = lease.childStartedAt;
	if (typeof pid !== "number" || pid <= 0) return undefined;
	if (typeof spawned !== "number") return undefined;
	if (!reaper.alive(pid)) return undefined;
	// Ticks first, since a suspend moves core's start in milliseconds
	// and an orphan then went unreaped as a stranger. Without them, the
	// milliseconds, and any doubt refuses.
	const byTicks = await standingOf(
		pid,
		spawned,
		lease.childStartTicks,
		lease,
		reaper,
	);
	if (byTicks === "gone") return undefined;
	if (byTicks === undefined) {
		const startedAt = await reaper.startedAt(pid);
		if (startedAt === undefined) return undefined;
		if (!sameProcess(startedAt, spawned)) return undefined;
	}

	reaper.kill(pid, "SIGTERM");
	await reaper.wait(TERM_GRACE_MS);
	if (reaper.alive(pid)) reaper.kill(pid, "SIGKILL");
	return pid;
}

/**
 * How long a reviewer is given to go quietly.
 *
 * Short, because this runs during a session's startup and an orphan
 * that ignores SIGTERM is not going to reconsider. Long enough for pi
 * to write out the session it was told to persist.
 */
const TERM_GRACE_MS = 500;

/** Asking the operating system, which is what the default has to do. */
const systemReaper: ReaperDeps = {
	startedAt: systemFacts.startedAt,
	alive: systemFacts.alive,
	...(systemFacts.bootId ? { bootId: systemFacts.bootId } : {}),
	...(systemFacts.pidSpace ? { pidSpace: systemFacts.pidSpace } : {}),
	startTicks: startTicksFromProc,
	async wait(ms) {
		await new Promise((resolve) => setTimeout(resolve, ms));
	},
	kill(pid, signal) {
		try {
			// The group, because the reviewer is spawned detached and
			// leads its own: killing the pid alone orphans whatever it
			// started, which is the problem being solved one level down.
			//
			// No fallback to the bare pid. A group kill fails when no
			// group leads by that number, which is precisely the evidence
			// that the process wearing the pid is not the detached child
			// the lease described. Signalling it anyway would spend the
			// identity check and then ignore it.
			process.kill(-pid, signal);
		} catch {
			// Gone between the check and the signal, or never ours. Both
			// end here, and neither wants a second attempt.
		}
	},
};

/**
 * A reviewer's last progress, from the paths the walk already built:
 * building them again was a fifth of the walk's time on a wake.
 */
async function readProgress(
	store: ReviewerArtifactsStore,
	paths: ReviewerRunPaths,
	runId: string,
	reviewerId: string,
): Promise<RecoveredReviewerProgress> {
	const progress = await store.readJson<ProgressFile>(paths.progressPath);
	return {
		runId,
		reviewerId,
		state: progress?.state ?? "unknown",
		activity: progress?.activity ?? "",
		updatedAt: progress?.updatedAt ?? "",
	};
}

/**
 * The run and reviewer a reviewer's folder was made for, or nothing
 * when it can't say.
 *
 * A folder's name is its id escaped (`safeSegment`), and escaping
 * again is no way back: from 26 Oct each start read the name
 * `a~2bresume` as an id, wrote a cancel under `a~7e2bresume`, and the
 * next start did the same to that, 32,637 folders by 18 Nov. So a name
 * is taken as the id only when escaping leaves it as it is; otherwise
 * the ids the reviewer's own files record are, and a folder recording
 * none is no reviewer's and is left alone.
 */
async function idsOf(
	store: ReviewerArtifactsStore,
	runDir: string,
	reviewerDir: string,
): Promise<{ runId: string; reviewerId: string } | undefined> {
	if (
		safeSegment(runDir) === runDir &&
		safeSegment(reviewerDir) === reviewerDir
	)
		return { runId: runDir, reviewerId: reviewerDir };
	const dir = join(store.runsDir, runDir, "reviewers", reviewerDir);
	for (const file of RECORDING_FILES) {
		const recorded = await store
			.readJson<RecordedIds>(join(dir, file))
			// A file cut short by a crash says nothing; the next may.
			.catch(() => null);
		const { runId, reviewerId } = recorded ?? {};
		if (typeof runId !== "string" || typeof reviewerId !== "string") continue;
		// Ids that lead somewhere else were escaped by other rules than
		// these, and reading them would judge a reviewer by another's files.
		if (store.paths(runId, reviewerId).reviewerDir !== dir) return undefined;
		return { runId, reviewerId };
	}
	return undefined;
}

/** The files a reviewer writes that say whose they are, oldest first. */
const RECORDING_FILES = [
	"request.json",
	"lease.json",
	"progress.json",
	"result.json",
] as const;

/** The ids a reviewer's file records about itself. */
interface RecordedIds {
	readonly runId?: unknown;
	readonly reviewerId?: unknown;
}

async function listDirs(path: string): Promise<string[]> {
	try {
		const entries = await readdir(path, { withFileTypes: true });
		return entries
			.filter((entry) => entry.isDirectory())
			.map((entry) => entry.name);
	} catch {
		return [];
	}
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
