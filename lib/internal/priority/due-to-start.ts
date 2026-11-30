/**
 * When a queued job is due to start: as its command tells the queue, or
 * by a bound for its kind. A keep that finds a job still waiting past
 * it tells the job's waiter where it stands (late.ts): a run promised to
 * start could sit in the line unstarted with nobody waiting on it told
 * why, and a review cell counted 14 such changes in one week.
 */

import { homedir } from "node:os";
import { QUICK_OUTRUN_MS, VM_SETTLE_MS } from "./bounds.ts";
import { isQuick, type Job } from "./job.ts";
import type { Kind } from "./needs.ts";
import { JOINS_FOR_MS, PASS_AFTER_MS } from "./next-turn.ts";
import { heavyStepAt } from "./queue.ts";
import { markedStepsOf, valuesAtSteps } from "./step-variable.ts";
import type { Where } from "./world-walk.ts";

/**
 * The variable a command sets to say when its work is due to start by,
 * as it sets `WORLD_PUSH_CLASS`: epoch seconds, or `+N` for N minutes
 * from when it asks.
 */
export const DUE_TO_START_VARIABLE = "PI_DUE_TO_START";

/**
 * A due time in epoch seconds, as `date +%s` gives it: ten digits, as
 * every second from 2001 to 2286 has, so a bare `15` meant as minutes,
 * or a stamp in milliseconds, reads as neither form rather than as a
 * time long past or centuries off.
 */
const EPOCH_SECONDS = /^\d{10}$/;

/** A due time as a number of minutes from when the job asks, as `+15`. */
const MINUTES_FROM_NOW = /^\+(\d+)$/;

const SECOND_MS = 1_000;
const MINUTE_MS = 60_000;

/**
 * The latest a job is read as due by: the last second
 * {@link EPOCH_SECONDS} holds, in November 2286. A due time past it, or
 * one that is no number, as `+N` minutes too many to count gives, reads
 * as neither form: a job due by no time ever reached is no job its
 * waiter is told of.
 */
const LATEST_DUE_MS = 9_999_999_999 * SECOND_MS;

/**
 * How long past asking each kind is due to start by, when its command
 * says nothing: the longest the queue's own rules mean that kind to wait
 * when nothing is wrong, so a job waiting past it is held by more than
 * the line's ordinary turns.
 *
 * - Builds, benchmarks, deploy stamps and timed runs: next-turn.ts's
 *   {@link PASS_AFTER_MS}, past which the rules themselves count a job
 *   memory holds as stuck and let the work that fits pass it.
 * - VM tests and checks: bounds.ts's {@link VM_SETTLE_MS}, the longest
 *   one VM's settling holds the next back.
 * - Walks of World's objects: next-turn.ts's {@link JOINS_FOR_MS}, the
 *   longest a running fetch of main holds the walks waiting on it.
 *
 * Quick work is due within {@link QUICK_OUTRUN_MS} whatever its kind: it
 * passes the line one job at a time, so it waits no longer than a quick
 * job before it is let run.
 */
export const DUE_WITHIN_MS: Readonly<Record<Kind, number>> = {
	"vm-test": VM_SETTLE_MS,
	"vm-check": VM_SETTLE_MS,
	benchmark: PASS_AFTER_MS,
	build: PASS_AFTER_MS,
	"world-walk": JOINS_FOR_MS,
	stamp: PASS_AFTER_MS,
	"timed-run": PASS_AFTER_MS,
};

/**
 * When a job is due by its kind's bound alone, past when it asked, or
 * nothing for one whose asking or kind this harness can't read, as a
 * job file a newer harness wrote may hold.
 */
function dueByKind(job: Job): number | undefined {
	const within = isQuick(job) ? QUICK_OUTRUN_MS : DUE_WITHIN_MS[job.kind];
	return readable(Date.parse(job.since) + within);
}

/**
 * When job `asked`, run as `command`, is due to start, in epoch ms:
 * {@link DUE_TO_START_VARIABLE} as the first step the queue reads as
 * heavy work sees it (queue.ts's `heavyStepAt`), set for that step or
 * exported before it (step-variable.ts's `valuesAtSteps`); else as the
 * shell gives it, `inherited`, until a step before it takes it away,
 * and the whole command when no one step is heavy. Else, or for a value
 * read as neither form, or an inherited time already past as the job
 * asks, its kind's bound past when it asked ({@link DUE_WITHIN_MS}).
 *
 * An inherited time is the shell's, which every command it runs after
 * is given too: one exported for a run long done would make each job
 * after it late as it asks. A time the command gives is its own word,
 * kept as it is, past or not.
 */
export function dueToStartOf(
	command: string,
	asked: Job,
	where: Where = { home: homedir() },
	inherited?: string,
): number {
	const now = Date.parse(asked.since);
	const steps = markedStepsOf(command);
	const at = heavyStepAt(steps, command, where);
	const own =
		at === undefined
			? undefined
			: valuesAtSteps(steps, DUE_TO_START_VARIABLE, undefined, "harness")[at];
	const shells =
		at === undefined
			? inherited
			: valuesAtSteps(steps, DUE_TO_START_VARIABLE, inherited, "harness")[at];
	const due =
		own !== undefined
			? dueOf(own, now)
			: shells === undefined
				? undefined
				: dueOf(shells, now);
	const stale = own === undefined && due !== undefined && due < now;
	return (stale ? undefined : due) ?? dueByKind(asked) ?? NEVER_DUE;
}

/**
 * A value of {@link DUE_TO_START_VARIABLE} as epoch ms, read at `now`,
 * or nothing for one read as neither form or past {@link LATEST_DUE_MS}.
 */
function dueOf(value: string, now: number): number | undefined {
	if (EPOCH_SECONDS.test(value)) return readable(Number(value) * SECOND_MS);
	const minutes = MINUTES_FROM_NOW.exec(value)?.[1];
	return minutes === undefined
		? undefined
		: readable(now + Number(minutes) * MINUTE_MS);
}

/** `ms` as a due time, or nothing past {@link LATEST_DUE_MS} or no number. */
function readable(ms: number): number | undefined {
	return Number.isFinite(ms) && ms <= LATEST_DUE_MS ? ms : undefined;
}

/**
 * When a job with no due time this harness can read is due: never, so
 * no keep finds it late, rather than a comparison with no number that
 * reads every moment as past it.
 */
const NEVER_DUE = Number.POSITIVE_INFINITY;

/**
 * When a queued job is due to start by: its own {@link Job.dueToStart},
 * or, for a job file an older harness wrote without one, or with one
 * {@link readable} refuses, its kind's bound past when it asked, so a
 * mixed install tells its waiters too; else never.
 */
export function dueBy(job: Job): number {
	return (
		(typeof job.dueToStart === "number"
			? readable(job.dueToStart)
			: undefined) ??
		dueByKind(job) ??
		NEVER_DUE
	);
}
