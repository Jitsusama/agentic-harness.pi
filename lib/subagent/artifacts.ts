import { randomBytes } from "node:crypto";
import {
	mkdir,
	readdir,
	readFile,
	rename,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import {
	lastPass,
	onePass,
	type PassBudget,
	passFull,
	passHeldOff,
	stampPass,
	treeWeight,
} from "../internal/files/pass.ts";
import { removeTreeOff } from "../internal/files/remove-tree.ts";
import { isNotFound, safeSegment } from "./errno.ts";
import type { ReviewerRunArtifacts } from "./subagent.ts";

/**
 * Terminal lifecycle states persisted by supervised reviewer runs.
 *
 * `errored` is the one that is not a lifecycle event: the child exited
 * cleanly but its final turn died on a provider or transport failure,
 * so the supervisor downgrades `complete` to this. It was missing from
 * this union while `supervisor.mjs` was already writing it, which made
 * every read of the field a quiet lie and any exhaustive switch over
 * it wrong.
 */
export type ReviewerTerminalState =
	| "complete"
	| "errored"
	| "failed"
	| "cancelled"
	| "timeout"
	| "idle-timeout"
	/**
	 * Stopped inside its wall clock, on purpose, so the rest of the
	 * budget could be spent asking it for what it had.
	 *
	 * The only state here that does not describe something going
	 * wrong. The run was healthy and was interrupted anyway.
	 */
	| "soft-deadline"
	| "parent-exit"
	/**
	 * Its supervisor went away, and nothing wrote it a result.
	 *
	 * The only state here no supervisor ever writes, because the
	 * supervisor is the thing that is missing. It is reconstructed by
	 * whoever finds the reviewer's journal on disk with no result
	 * beside it, and it exists so that reviewer cannot be recorded as
	 * one that read the change and answered: without a state, nothing
	 * downstream has any way to tell the two apart.
	 */
	| "supervisor-lost";

/** Paths owned by one reviewer job. */
export interface ReviewerRunPaths extends ReviewerRunArtifacts {
	/**
	 * Where this reviewer records findings as it forms them.
	 *
	 * Optional on {@link ReviewerRunArtifacts}, because a runner that
	 * keeps no artifacts has nowhere to put one, and required here,
	 * because these paths are derived from a directory that exists.
	 * Left optional, every caller writes a guard against a case that
	 * cannot arise, and one of them will eventually treat it as the
	 * reviewer having no journal rather than as impossible.
	 */
	readonly journalPath: string;
	readonly requestPath: string;
	readonly leasePath: string;
	readonly cancelPath: string;
	/** Where the reviewer's prompt is kept, when one was written. */
	readonly promptPath: string;
	/** Always set for a supervised run; the session lives here. */
	readonly sessionDir: string;
}

/** Paths owned by a whole reviewer run. */
export interface ReviewerRunRootPaths {
	readonly runDir: string;
	readonly runPath: string;
	readonly cancelPath: string;
	readonly reviewersDir: string;
	/**
	 * Where the briefs a run's reviewers share are kept, each named by
	 * its content. One place for the run rather than one per reviewer,
	 * because pi puts the file's path at the head of the message and a
	 * path that differs per reviewer is a prefix nobody else can read.
	 */
	readonly briefsDir: string;
}

/** Result of appending to a capped artifact. */
export interface AppendOutcome {
	readonly written: boolean;
	readonly bytesAfter: number;
	readonly limitExceeded: boolean;
}

/** Retention policy for reviewer run directories. */
export interface RetentionPolicy {
	readonly maxAgeMs: number;
	/**
	 * How many finished, unprotected runs to keep.
	 *
	 * Not a bound on the directory, and it never quite was: a run is
	 * ranked among the runs this could take, so the ones it cannot
	 * take do not spend it. Ranking among every directory instead read
	 * as a bound and behaved like a hazard, since the runs it cannot
	 * take are the recent ones, so enough of them pushed every
	 * finished run past the line however recently it ran.
	 */
	readonly maxRuns: number;
	/**
	 * How long an unfinished run is kept before it is reclaimed anyway.
	 *
	 * A run whose reviewer never wrote a result is not terminal, and a
	 * terminal-only sweep can never reclaim it, so a run killed hard
	 * lives forever and the directory grows without bound. This window
	 * is deliberately separate from {@link maxAgeMs}, and a caller may
	 * make it much longer: an unfinished run is kept for recovery, and
	 * the question is not whether it finished but whether anybody could
	 * still plausibly resume it. A caller whose runs are recovered some
	 * other way gives it the ordinary age. Omit to keep unfinished runs indefinitely, which is
	 * what the policy did before this existed.
	 *
	 * It does not reach a {@link protect}ed run. Nothing does.
	 */
	readonly abandonedAfterMs?: number;
	/**
	 * Runs no window may take, named by run id.
	 *
	 * For work that is finished on disk and unfinished to whoever is
	 * going to read it. A round detached from its session writes every
	 * result file and then waits, possibly for days, to be collected;
	 * to this sweep it looks exactly like a finished round nobody
	 * needs. Deleting it throws away reviews that have been paid for
	 * and leaves a ledger entry pointing at nothing.
	 *
	 * Protection is absolute rather than a longer window, because what
	 * a caller is asserting is that this run holds the only copy of
	 * something, and a clock does not make that untrue. What bounds a
	 * protected run is the caller taking it off the list. Ids are
	 * matched however they are spelled, since a caller holds run ids
	 * and these are stored under sanitized directory names: a miss
	 * here is not an error, it is a paid-for round quietly deleted.
	 */
	readonly protect?: ReadonlySet<string>;
	/**
	 * The most one sweep removes before it stops, and how long it
	 * then holds the next one off, whoever starts it.
	 *
	 * A window made shorter finds weeks of runs past it on the day it
	 * lands, and a sweep with no bound takes them at one session's
	 * start. With this a sweep stops at the most, says so in a stamp
	 * beside the runs, and the next is taken up an hour on; one that
	 * finished holds the next off for `everyMs`. Starts that come
	 * together in one process are answered by the one sweep. Omit it
	 * and a sweep runs whenever asked and takes all it may.
	 */
	readonly bounded?: { readonly most: PassBudget; readonly everyMs: number };
	readonly now?: Date;
}

/** Summary returned by retention cleanup. */
export interface CleanupSummary {
	readonly removed: number;
	readonly kept: number;
	/**
	 * How many were kept because the caller protected them.
	 *
	 * Counted plainly, and deliberately not as "how many protection is
	 * costing": working that out means asking what each window would
	 * have said instead, and the answer depends on whether the run
	 * finished, which is the question protection skips. A first
	 * attempt guessed "finished" and so counted every unfinished
	 * protected run three weeks before its own window, while missing
	 * the case protection is genuinely unbounded along, which is a
	 * hundred fresh protected runs no age test will ever object to.
	 *
	 * So: the number of runs nothing may take. It is exact, it is the
	 * one population that grows without limit, and {@link kept} cannot
	 * show it because that folds it in with every run kept for being
	 * recent.
	 */
	readonly held: number;
	readonly warnings: readonly string[];
	/** Said by a bounded sweep: the bytes the runs it removed held. */
	readonly bytes?: number;
	/** Said where a bounded sweep stopped at the most it takes. */
	readonly full?: true;
	/** Said where a bounded sweep did not run: one began too lately. */
	readonly heldOff?: true;
}

const SCHEMA_VERSION = 1;

/** Where a bounded sweep's last pass is written down, beside the runs. */
const SWEPT_STAMP = ".runs-swept.json";

/** The stamp of the bounded sweep of the runs kept under `stateDir`. */
export function runsSweptStamp(stateDir: string): string {
	return join(stateDir, SWEPT_STAMP);
}

/** File-backed artifact store for supervised reviewer runs. */
export class ReviewerArtifactsStore {
	readonly stateDir: string;
	readonly runsDir: string;

	constructor(stateDir: string) {
		this.stateDir = stateDir;
		this.runsDir = join(stateDir, "runs");
	}

	/** Return paths for a whole reviewer run. */
	rootPaths(runId: string): ReviewerRunRootPaths {
		const runDir = join(this.runsDir, safeSegment(runId));
		return {
			runDir,
			runPath: join(runDir, "run.json"),
			cancelPath: join(runDir, "cancel.json"),
			reviewersDir: join(runDir, "reviewers"),
			briefsDir: join(runDir, "briefs"),
		};
	}

	/** Return paths for one reviewer in a run. */
	paths(runId: string, reviewerId: string): ReviewerRunPaths {
		const root = this.rootPaths(runId);
		const reviewerDir = join(root.reviewersDir, safeSegment(reviewerId));
		return {
			runDir: root.runDir,
			reviewerDir,
			requestPath: join(reviewerDir, "request.json"),
			leasePath: join(reviewerDir, "lease.json"),
			cancelPath: join(reviewerDir, "cancel.json"),
			eventsPath: join(reviewerDir, "events.ndjson"),
			stderrPath: join(reviewerDir, "stderr.log"),
			progressPath: join(reviewerDir, "progress.json"),
			resultPath: join(reviewerDir, "result.json"),
			verifiedOutputPath: join(reviewerDir, "verified-output.json"),
			journalPath: join(reviewerDir, "journal.ndjson"),
			// What this reviewer was asked. Kept here rather than in a
			// temp file because a detached round has nobody to clean one
			// up, and because it is the only record of the question a
			// round that outlived its session was answering.
			promptPath: join(reviewerDir, "prompt.txt"),
			sessionDir: join(reviewerDir, "session"),
		};
	}

	/** Create the directories needed for a reviewer job. */
	async ensureReviewerDir(
		runId: string,
		reviewerId: string,
	): Promise<ReviewerRunPaths> {
		const paths = this.paths(runId, reviewerId);
		await mkdir(paths.reviewerDir, { recursive: true });
		// A cancellation belongs to the run that was cancelled, and
		// nothing ever removed one. A run id can come round again, by a
		// caller naming one or by a reviewer id repeating under a new
		// run, and the supervisor stops the moment it sees this file: one
		// cancelled run would otherwise poison that name for good, and
		// every later run under it would die on arrival looking like a
		// model that answered instantly.
		//
		// Safe to clear here because this runs before the supervisor is
		// spawned, so no cancellation of this reviewer can have arrived
		// yet. The run-wide sentinel is not cleared here for the mirror
		// of that reason: a run's later reviewers are prepared while its
		// earlier ones are already running, so clearing it here would
		// erase a cancellation of the run that had just arrived. That one
		// belongs to {@link beginRun}.
		await rm(paths.cancelPath, { force: true });
		// The last attempt's result, for the same reason and more: the
		// parent reads this file back whenever its supervisor goes quiet,
		// so a supervisor that dies before writing one would be reported
		// with the answer of a run that is already over.
		await rm(paths.resultPath, { force: true });
		return paths;
	}

	/**
	 * Clear what a previous run under this id left behind.
	 *
	 * Called once, before any of a run's reviewers are prepared. The
	 * supervisor stops the moment it sees a cancellation, and a run id
	 * comes round again whenever a caller supplies one, so a single
	 * cancelled run would otherwise poison that name for good: every
	 * later run under it would die on arrival, looking exactly like a
	 * model that answered instantly and said nothing.
	 *
	 * Separate from {@link ensureReviewerDir} because this must happen
	 * once for the run rather than once per reviewer, and doing it per
	 * reviewer would erase a cancellation that arrived while the run
	 * was still being dispatched.
	 */
	async beginRun(runId: string): Promise<void> {
		await rm(this.rootPaths(runId).cancelPath, { force: true });
	}

	/** Write JSON by temp-file + rename so readers never see a partial object. */
	async writeJsonAtomic(path: string, value: unknown): Promise<void> {
		await mkdir(dirname(path), { recursive: true });
		// Named by chance rather than by pid and time: the write runs
		// across awaits, and a host's conversations share one pid.
		const tmp = `${path}.${randomBytes(4).toString("hex")}.tmp`;
		await writeFile(tmp, `${JSON.stringify(value, null, "\t")}\n`, "utf-8");
		await rename(tmp, path);
	}

	/** Read JSON, returning null for absent files. */
	async readJson<T>(path: string): Promise<T | null> {
		try {
			return JSON.parse(await readFile(path, "utf-8")) as T;
		} catch (error) {
			if (isNotFound(error)) return null;
			throw error;
		}
	}

	/** Append bytes unless doing so would exceed the configured cap. */
	async appendCapped(
		path: string,
		chunk: Buffer,
		maxBytes: number,
	): Promise<AppendOutcome> {
		await mkdir(dirname(path), { recursive: true });
		const current = await fileSize(path);
		const bytesAfter = current + chunk.byteLength;
		if (bytesAfter > maxBytes) {
			return { written: false, bytesAfter, limitExceeded: true };
		}
		await writeFile(path, chunk, { flag: "a" });
		return { written: true, bytesAfter, limitExceeded: false };
	}

	/** Write a run-wide cancellation request. */
	async requestRunCancellation(runId: string, reason: string): Promise<void> {
		await this.writeJsonAtomic(this.rootPaths(runId).cancelPath, {
			schemaVersion: SCHEMA_VERSION,
			reason,
			requestedAt: new Date().toISOString(),
		});
	}

	/** Write a per-reviewer cancellation request. */
	async requestReviewerCancellation(
		runId: string,
		reviewerId: string,
		reason: string,
	): Promise<void> {
		await this.writeJsonAtomic(this.paths(runId, reviewerId).cancelPath, {
			schemaVersion: SCHEMA_VERSION,
			reason,
			requestedAt: new Date().toISOString(),
		});
	}

	/** Remove old terminal run directories according to a bounded policy. */
	cleanupTerminalRuns(policy: RetentionPolicy): Promise<CleanupSummary> {
		const { bounded } = policy;
		if (bounded === undefined) return this.sweep(policy);
		return onePass(this.runsDir, async () => {
			const stamp = runsSweptStamp(this.stateDir);
			const began = policy.now?.getTime() ?? Date.now();
			if (passHeldOff(await lastPass(stamp), began, bounded.everyMs))
				return { removed: 0, kept: 0, held: 0, warnings: [], heldOff: true };
			// Stamped before the sweep, so a session starting after this
			// one finds it begun. A stamp that can't be put holds nothing
			// off and the sweep runs all the same.
			await stampPass(stamp, { began }).catch(() => undefined);
			const swept = await this.sweep(policy);
			const { removed, bytes, full } = swept;
			await stampPass(stamp, {
				began,
				ended: Date.now(),
				removed,
				...(bytes === undefined ? {} : { bytes }),
				...(full ? { full } : {}),
			}).catch(() => undefined);
			return swept;
		});
	}

	private async sweep(policy: RetentionPolicy): Promise<CleanupSummary> {
		const warnings: string[] = [];
		const entries = await listDirs(this.runsDir);
		// A run that goes while this is looking at it is dropped rather
		// than thrown over. Sessions sweep concurrently by design, so one
		// removing a directory between the listing and the stat is the
		// ordinary case, and it used to abort the sweep for everything
		// else in the directory.
		const seen = await Promise.all(
			entries.map(async (name) => {
				const runDir = join(this.runsDir, name);
				try {
					return { name, runDir, mtimeMs: (await stat(runDir)).mtimeMs };
				} catch (error) {
					// Gone since the listing is the expected case and says
					// nothing. Anything else is one directory this cannot ask
					// about, and skipping it costs that run's disk, where
					// throwing costs every other run's as well.
					//
					// Neither branch is covered, and neither can be from here.
					// The window for the first is between the listing and this
					// stat, inside one call and with nothing to hold it open;
					// the second needs a parent this cannot stat through but
					// could list, which is not a state a directory reaches.
					// Two attempts at a test for the first deleted the
					// directory before the listing, which exercises nothing
					// and passes. So this is defensive, and said out loud
					// rather than counted as tested. What it replaced was an
					// unguarded stat that cost the whole sweep, which is a
					// worse answer to an unreachable case than this one.
					if (!isNotFound(error)) {
						warnings.push(
							`Could not read ${runDir}, so it was left alone: ${errorMessage(error)}`,
						);
					}
					return undefined;
				}
			}),
		);
		const runs = seen.filter((run) => run !== undefined);
		const sorted = runs.sort((a, b) => b.mtimeMs - a.mtimeMs);
		// Why each one is being kept, worked out for all of them before
		// any of them is judged, because the count below has to rank a run
		// among the runs the count can actually take. In one pass rather
		// than one after another: this is a readdir and a stat per
		// reviewer, up to a hundred runs deep, on a path nobody is
		// awaiting at session start.
		const protect = new Set([...(policy.protect ?? [])].map(safeSegment));
		const keeping = await Promise.all(
			sorted.map(async (run): Promise<Keeping> => {
				// Protection first, since it is the stronger claim and the
				// cheaper question: a set lookup against a directory walk.
				if (protect.has(run.name)) return "protected";
				try {
					return (await isTerminalRun(run.runDir)) ? "spendable" : "unfinished";
				} catch (error) {
					// One directory nobody can walk must not cost the sweep
					// every other directory. Unfinished is the careful reading
					// of a run that cannot be asked whether it finished: it
					// buys the unfinished window, never shorter than the
					// finished one, and this says so rather than deciding
					// quietly.
					warnings.push(
						`Could not tell whether ${run.runDir} finished, so it is held as unfinished: ${errorMessage(error)}`,
					);
					return "unfinished";
				}
			}),
		);
		let removed = 0;
		let kept = 0;
		let held = 0;
		// How many runs the count could have taken so far. Counting every
		// directory instead let runs the count can never evict fill the
		// budget and push out ones it can: a hundred rounds open on a
		// ledger are all newer than a stale finished one, so every
		// finished round would be past the line however recently it ran.
		let spendable = 0;
		const now = policy.now?.getTime() ?? Date.now();
		const spent: (typeof sorted)[number][] = [];
		for (const [index, run] of sorted.entries()) {
			// One reason per run, since keeping maps sorted; unfinished is the
			// careful reading, as for a run nobody could ask.
			const why = keeping[index] ?? "unfinished";
			const age = now - run.mtimeMs;
			// Where this one stands among the runs the count may take, and
			// nowhere at all if it is not one of them. Only a spendable run
			// advances the rank, which is what stops a kept one spending the
			// budget on everybody else's behalf.
			const place = why === "spendable" ? spendable++ : NOT_IN_THE_RUNNING;
			if (isSpent(policy, { age, place, keeping: why })) {
				spent.push(run);
			} else {
				kept++;
				if (why === "protected") held++;
			}
		}
		const most = policy.bounded?.most;
		const took = { entries: 0, bytes: 0 };
		// Oldest first, so what a bound leaves for the next sweep is the
		// newest of what is spent.
		for (const run of spent.reverse()) {
			if (most !== undefined && passFull(took, most)) {
				kept++;
				continue;
			}
			try {
				// Weighed only where a bound asks what went: it is a walk
				// of the run before the walk that removes it.
				const weight = most && (await treeWeight(run.runDir));
				await removeTreeOff(run.runDir);
				removed++;
				took.entries += weight?.entries ?? 0;
				took.bytes += weight?.bytes ?? 0;
			} catch (error) {
				warnings.push(`Failed to remove ${run.runDir}: ${errorMessage(error)}`);
			}
		}
		// Full where it stopped at the most, whether or not a run was
		// left that it would have taken: the next sweep is an hour on
		// either way, and finds out.
		const full = most !== undefined && passFull(took, most);
		return {
			removed,
			kept,
			held,
			warnings,
			...(most === undefined ? {} : { bytes: took.bytes }),
			...(full ? { full } : {}),
		};
	}
}

/**
 * Whether a run has outlived the reason to keep it.
 *
 * Three kinds of run and three answers. A protected one is never
 * spent: the caller has said its content is the only copy of
 * something somebody paid for, and no clock makes that untrue. An
 * unfinished one is kept while recovery is plausible and reclaimed
 * once it is not, which is the caller's window for it. Everything
 * else is finished and unclaimed, and gets the ordinary two.
 *
 * The long window was briefly extended over protected runs as well,
 * on the reasoning that nothing otherwise bounds them. That was
 * wrong, and worth writing down because it is a tempting mistake: a
 * round detached from its session writes its answers nowhere but
 * here until somebody collects it, so a sweep that took one on a
 * timer would delete the findings while leaving the ledger entry
 * that advertises them. What bounds these is a person, and every
 * listing tells them the round is unsettled.
 *
 * Separate from the loop because the loop is a filesystem walk and
 * this is the policy: one of them needs a disk to exercise and the
 * other needs three numbers.
 */
function isSpent(
	policy: RetentionPolicy,
	run: { age: number; place: number; keeping: Keeping },
): boolean {
	if (run.keeping === "protected") return false;
	if (run.keeping === "unfinished") {
		return (
			policy.abandonedAfterMs !== undefined && run.age > policy.abandonedAfterMs
		);
	}
	return run.age > policy.maxAgeMs || run.place >= policy.maxRuns;
}

/** Why a run is being kept, which decides what may take it. */
type Keeping = "protected" | "unfinished" | "spendable";

/**
 * The rank of a run the count cannot take.
 *
 * Below every threshold, so a policy that reads it still answers, and
 * answers that the count is not what would take this one.
 */
const NOT_IN_THE_RUNNING = Number.NEGATIVE_INFINITY;

async function fileSize(path: string): Promise<number> {
	try {
		return (await stat(path)).size;
	} catch (error) {
		if (isNotFound(error)) return 0;
		throw error;
	}
}

async function listDirs(path: string): Promise<string[]> {
	try {
		const entries = await readdir(path, { withFileTypes: true });
		return entries
			.filter((entry) => entry.isDirectory())
			.map((entry) => entry.name);
	} catch (error) {
		if (isNotFound(error)) return [];
		throw error;
	}
}

async function isTerminalRun(runDir: string): Promise<boolean> {
	const reviewersDir = join(runDir, "reviewers");
	const reviewers = await listDirs(reviewersDir);
	if (reviewers.length === 0) return false;
	for (const reviewer of reviewers) {
		try {
			await stat(join(reviewersDir, reviewer, "result.json"));
		} catch (error) {
			if (isNotFound(error)) return false;
			throw error;
		}
	}
	return true;
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
