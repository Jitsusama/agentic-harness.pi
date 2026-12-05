/**
 * How the machine's heavy work ended, kept where a reboot leaves it, so
 * the queue's limits can follow what happened rather than an estimate.
 *
 * A job's shell says its exit status in `<id>.end` as it exits; the
 * session keeping the queue notes, in each running job, the most that
 * ran beside it; and when the job ends, one line goes to
 * `outcomes.jsonl` in the priority workflow's state directory. The file
 * holds about a month of work at a few hundred jobs a day: past
 * {@link MOST_OUTCOME_BYTES} it keeps its newer half.
 *
 * It is written off pi's main thread, and read there only as far as it
 * grew: a whole read of its 2 MiB took 8 to 13 ms, and the halving 22,
 * on a calm machine (11 November). 7QEY1S's stall watch found pis
 * waiting on the disk for pages that night, and a main thread waiting
 * on the disk is a pi that takes no keys.
 */

import { closeSync, openSync, readFileSync, readSync, statSync } from "node:fs";
import {
	appendFile,
	mkdir,
	readFile,
	rename,
	stat,
	writeFile,
} from "node:fs/promises";
import { dirname } from "node:path";
import type { Late } from "./job.ts";
import {
	CAPPED_NIX,
	CLASS_OF,
	type Class,
	FEWER_VMS,
	isVm,
	type Job,
	type Kind,
	MOST_VMS,
	needsGibOf,
	type WaitedOn,
	type WaitReason,
} from "./queue.ts";
import { type Handed, handedOf } from "./sent-to.ts";

/** What ran beside a job, the most at once while it ran. */
export interface Beside {
	/** VMs on the machine, its own included. */
	readonly vms: number;
	/** Other builds the queue ran. */
	readonly builds: number;
	/** Of those, the ones capped beside a VM check. */
	readonly cappedBuilds: number;
	/** CPU pressure, avg10, in percent. */
	readonly cpuPressure: number;
	/** The build slots of builders elsewhere that stood, when any did. */
	readonly offloadBuilds?: number;
}

/** How one job ended, and where its run went (sent-to.ts). */
export interface Outcome extends Partial<Handed> {
	readonly v: 1;
	readonly id: string;
	readonly kind: Job["kind"];
	readonly class: Class;
	readonly what: string;
	readonly session: string;
	/** When it asked for its turn. */
	readonly asked: string;
	/** When it was given its turn, if it was. */
	readonly started?: string;
	readonly ended: string;
	readonly waitedS: number;
	/** How long it ran, or nothing when it gave up waiting. */
	readonly ranS?: number;
	/**
	 * Its shell's exit status, or nothing when the shell ended without
	 * saying: killed, or the work set an EXIT trap of its own.
	 */
	readonly exit?: number;
	readonly capped: boolean;
	readonly beside: Beside;
	/** A Nix build it asked for ran a VM or another check with deadlines. */
	readonly ranTimed?: true;
	/** Up to how much memory its Nix builds held at once, in bytes. */
	readonly buildsPeakBytes?: number;
	/**
	 * The most memory its own commands held, in bytes, from a scope that
	 * held nothing else (job.ts's Job). Outcomes an older harness wrote
	 * say `ownPeakBytes` instead, which could be every job's at once, so
	 * nothing reads it.
	 */
	readonly ownedPeakBytes?: number;
	/**
	 * The memory the queue held room for, in GiB, so a run that held more
	 * than it was booked shows beside {@link ownedPeakBytes}. Nothing in
	 * outcomes an older harness wrote.
	 */
	readonly bookedGib?: number;
	/** What its plan made it before its turn (plan.ts), when it had one. */
	readonly planned?: "vm-check" | "build" | "failed";
	/** Why its plan said nothing, when it didn't. */
	readonly planFailed?: string;
	/**
	 * Seconds of `waitedS` spent on each reason, as the queue judged it
	 * while it waited, when its keepers noted them.
	 */
	readonly waitedOn?: WaitedOn;
	/** It waited as quick work, with a turn of its own. */
	readonly quick?: true;
	/**
	 * Seconds a VM job ran before a VM of its own was seen, holding a VM
	 * slot while it only built; nothing when none was seen.
	 */
	readonly vmAfterS?: number;
	/** What a walk of World's objects did, as the queue read it. */
	readonly walk?: Job["walk"];
	/** Its fetch of World's main was answered by another (fetched.ts). */
	readonly answered?: true;
	/**
	 * A fetch of World's main that moved `origin/main` as it ran, so the
	 * commits it names are here and a fetch of main asked just after can
	 * be answered from it (fetched.ts).
	 */
	readonly movedMain?: true;
	/**
	 * Where it stood when a keep first found it waiting past when it was
	 * due to start, as its waiter was told (late.ts), so how often each
	 * kind waits past its bound can be counted from how work ran.
	 */
	readonly late?: Late;
}

/** How large the outcome file grows before it keeps its newer half. */
export const MOST_OUTCOME_BYTES = 2 * 1024 * 1024;

/** How far back a VM failing beside a capped build lowers the cap. */
export const FAILURES_COUNT_FOR_MS = 24 * 60 * 60 * 1000;

/** The cores a capped build gets once a VM failed beside one. */
export const CAPPED_CORES_AFTER_FAILURE = 2;

/** Nothing beside it yet. */
export const NOTHING_BESIDE: Beside = {
	vms: 0,
	builds: 0,
	cappedBuilds: 0,
	cpuPressure: 0,
};

/** What runs beside `job` now, among the `running` jobs. */
export function besideNow(
	job: Job,
	running: readonly Job[],
	machine: {
		readonly vms: number;
		readonly cpuPressure: number;
		readonly offload?: { readonly builds: number };
	},
): Beside {
	const builds = running.filter(
		(other) => other.id !== job.id && other.kind === "build",
	);
	return {
		vms: machine.vms,
		builds: builds.length,
		cappedBuilds: builds.filter((other) => other.capped).length,
		cpuPressure: machine.cpuPressure,
		...(machine.offload ? { offloadBuilds: machine.offload.builds } : {}),
	};
}

/** The most of each, between what was seen and what is seen now. */
export function mostBeside(seen: Beside, now: Beside): Beside {
	return {
		vms: Math.max(seen.vms, now.vms),
		builds: Math.max(seen.builds, now.builds),
		cappedBuilds: Math.max(seen.cappedBuilds, now.cappedBuilds),
		cpuPressure: Math.max(seen.cpuPressure, now.cpuPressure),
		...(seen.offloadBuilds !== undefined || now.offloadBuilds !== undefined
			? {
					offloadBuilds: Math.max(
						seen.offloadBuilds ?? 0,
						now.offloadBuilds ?? 0,
					),
				}
			: {}),
	};
}

/**
 * `job` waiting on `reason` as of `now`, the stretch it waited on another
 * closed into its {@link Job.waitedOnMs}; `job` itself when the reason
 * held, so a steady queue writes nothing. The first stretch starts when
 * it asked.
 */
export function waitNoted(job: Job, reason: WaitReason, now: number): Job {
	const was = job.waitingSince;
	if (was?.reason === reason) return job;
	return {
		...job,
		...(was ? { waitedOnMs: closed(job.waitedOnMs, was, now) } : {}),
		waitingSince: {
			reason,
			at: was ? new Date(now).toISOString() : job.since,
		},
	};
}

/** `so`, with the stretch since `was` added to its reason, up to `until`. */
function closed(
	so: WaitedOn | undefined,
	was: NonNullable<Job["waitingSince"]>,
	until: number,
): WaitedOn {
	const ms = Math.max(0, until - Date.parse(was.at));
	return { ...so, [was.reason]: (so?.[was.reason] ?? 0) + ms };
}

/** Seconds `job` waited on each reason, up to `until`, if any were noted. */
function waitedOnOf(job: Job, until: number): WaitedOn | undefined {
	const was = job.waitingSince;
	const ms = was ? closed(job.waitedOnMs, was, until) : job.waitedOnMs;
	if (ms === undefined) return undefined;
	return Object.fromEntries(
		Object.entries(ms).map(([reason, spent]) => [
			reason,
			Math.round(spent / 1000),
		]),
	);
}

/** How `job` ended at `ended`, its shell having said `exit`. */
export function outcomeOf(
	job: Job,
	ended: number,
	exit: number | undefined,
	movedMain = false,
	sent: string | null = null,
): Outcome {
	const asked = Date.parse(job.since);
	const started =
		job.started !== undefined ? Date.parse(job.started) : undefined;
	const seconds = (ms: number) => Math.max(0, Math.round(ms / 1000));
	const waitedOn = waitedOnOf(job, started ?? ended);
	const vmAfterS =
		started !== undefined && job.vmSince !== undefined
			? seconds(Date.parse(job.vmSince) - started)
			: undefined;
	return {
		v: 1,
		id: job.id,
		kind: job.kind,
		class: CLASS_OF[job.kind],
		what: job.what,
		session: job.owner.session,
		asked: job.since,
		...(job.started !== undefined ? { started: job.started } : {}),
		ended: new Date(ended).toISOString(),
		waitedS: seconds((started ?? ended) - asked),
		...(started !== undefined ? { ranS: seconds(ended - started) } : {}),
		...(exit !== undefined ? { exit } : {}),
		capped: job.capped === true,
		beside: job.beside ?? NOTHING_BESIDE,
		...(job.ranTimed ? { ranTimed: true as const } : {}),
		...(job.buildsPeakBytes !== undefined
			? { buildsPeakBytes: job.buildsPeakBytes }
			: {}),
		...(job.ownedPeakBytes !== undefined
			? { ownedPeakBytes: job.ownedPeakBytes }
			: {}),
		bookedGib: needsGibOf(job),
		...(job.planned !== undefined ? { planned: job.planned } : {}),
		...(job.planFailed !== undefined ? { planFailed: job.planFailed } : {}),
		...(waitedOn !== undefined ? { waitedOn } : {}),
		...(job.quick ? { quick: true as const } : {}),
		...(vmAfterS !== undefined ? { vmAfterS } : {}),
		...(job.walk !== undefined ? { walk: job.walk } : {}),
		...(job.answered ? { answered: true as const } : {}),
		...(movedMain ? { movedMain: true as const } : {}),
		...(job.late !== undefined ? { late: job.late } : {}),
		...handedOf(job, sent),
	};
}

/**
 * The kind work asked for as `kind` waits as, by how earlier runs went:
 * a build whose Nix builds ran a VM or another check with deadlines
 * waits as a VM check, since its name need not say so, as `nix flake
 * check`'s does not. The same work's latest run that had its turn says,
 * known again by {@link workKey}; once its checks come from the cache,
 * it is a build again. Work never run waits as a VM check when it asks
 * for a check that ran one built alone ({@link checksRunningVms}).
 *
 * On 28 October the integration net built VM checks whose names don't
 * say so as a build, and seven VMs ran with no VM turn while twenty VM
 * tests waited from 23:04 to past 00:48.
 */
export function kindAfter(
	kind: Kind,
	what: string,
	outcomes: readonly Outcome[],
): Kind {
	if (kind !== "build") return kind;
	const key = workKey(what);
	for (let at = outcomes.length - 1; at >= 0; at -= 1) {
		const outcome = outcomes[at];
		if (outcome === undefined) continue;
		if (outcome.started === undefined || workKey(outcome.what) !== key) {
			continue;
		}
		return outcome.ranTimed ? "vm-check" : kind;
	}
	const running = checksRunningVms(outcomes);
	return checksAsked(what).some((check) => running.has(check))
		? "vm-check"
		: kind;
}

/**
 * The checks known to run a VM or another check with deadlines: each
 * check whose latest run that had its turn, asking for it alone, ran
 * one. A run of several that ran one says nothing of which, and a check
 * whose latest run came from the cache is known as no VM until it runs
 * again.
 */
export function checksRunningVms(outcomes: readonly Outcome[]): Set<string> {
	const decided = new Map<string, boolean>();
	for (let at = outcomes.length - 1; at >= 0; at -= 1) {
		const outcome = outcomes[at];
		if (outcome === undefined) continue;
		if (outcome.started === undefined || isCut(outcome.what)) continue;
		const asked = checksAsked(outcome.what);
		const [only] = asked;
		if (asked.length !== 1 || only === undefined || decided.has(only)) {
			continue;
		}
		decided.set(only, outcome.ranTimed === true);
	}
	return new Set(
		[...decided].filter(([, timed]) => timed).map(([check]) => check),
	);
}

/** Seconds a build's last run took, under which its next counts as quick. */
export const QUICK_S = 60;

/** A flake check named in full, as `.#checks.x86_64-linux.formatting`. */
const CHECK_NAMED = /#checks\.[\w-]+\.([\w-]+)/g;

/**
 * A redirection and what it names, as `> $TMPDIR/cc.log`, `2>&1` and
 * `2>>err`: where output goes, which each run names afresh.
 */
const REDIRECTION = /\s*(?:\d|&)?>>?\s*(?:&\d|\S+)/g;

/**
 * The filters a command's output is piped through at its end, as
 * `| tail -2` and `| grep -v '^hint'`, which trim what is shown and
 * hold nothing of the work. Kept in its key, one spelling of a fetch of
 * World's main read peaks of 16 and 17 GB from two days before and
 * waited 30 min on 6 November for 20 GiB, while the same fetch spelled
 * without it had peaked at 9 GB at most in its last three runs.
 */
const OUTPUT_FILTERS = /(?:\s*\|\s*(?:tail|head|grep|cat)\b[^|]*)+$/;

/**
 * What work is, so it is known again whatever flake reference, wrapper
 * or log it came with: the checks it names, or else its command past
 * `timeout` and `direnv exec`, without its redirections. The same checks
 * were asked for as `.#checks...`, `path:$T#checks...` and
 * `git+file://$PWD?rev=$rev#checks...`, and 2,650 of the 4,298 runs
 * recorded by 26 October sent their output to a log named for that run,
 * so the same command was never known again.
 */
export function workKey(what: string): string {
	const checks = isCut(what) ? [] : checksNamed(what);
	if (checks.length > 0) return `checks:${checks.join(",")}`;
	return what
		.replace(/^[\s(]*(?:timeout\s+\d+\s+)?(?:direnv\s+exec\s+\S+\s+)?/, "")
		.replace(REDIRECTION, "")
		.replace(OUTPUT_FILTERS, "")
		.trim();
}

/** How long a failed run must have taken for its peak to count. */
export const TELLING_S = 10;

/** How many of work's latest runs its need is read from. */
export const RUNS_READ = 3;

/** What work is held to past the most its latest runs held. */
export const HEADROOM = 1.15;

const GIB = 1024 ** 3;

/**
 * The memory work needs by its latest runs, in GiB: the most any of
 * the last {@link RUNS_READ} held, its own commands' peak from its
 * shell's scope, with {@link HEADROOM}, rounded up. So the queue admits
 * work by what it took rather than by a guess for its kind. Nothing for
 * work never seen, or seen only failing within {@link TELLING_S}, which
 * says nothing of what it needs. Its Nix builds' memory is left out:
 * that counts each build's own peak whether or not they met, so it is a
 * ceiling rather than a measure.
 *
 * By 26 October's afternoon a `nix flake check` peaked at 25.4 GiB
 * against the 20 it was held to, a `nix develop -c cargo test` at 10.9
 * against a build's 4, and jobs at their memory limit stalled 22% of
 * the time (5FWIUS). Replayed over the 2,017 runs recorded with a peak
 * by 15:40 that day, the guesses fell over 2 GiB short 97 times and held
 * 14,132 GiB in all; this falls short 86 times and holds 12,123. The
 * last run alone fell short 133 times: one command's peaks vary.
 */
export function peakGibAfter(
	what: string,
	outcomes: readonly Outcome[],
): number | undefined {
	const key = workKey(what);
	const peaks: number[] = [];
	for (let at = outcomes.length - 1; at >= 0; at -= 1) {
		const outcome = outcomes[at];
		if (
			outcome === undefined ||
			outcome.ownedPeakBytes === undefined ||
			outcome.ranS === undefined ||
			outcome.answered
		) {
			continue;
		}
		if (failed(outcome.exit) && outcome.ranS < TELLING_S) continue;
		if (workKey(outcome.what) !== key) continue;
		peaks.push(outcome.ownedPeakBytes);
		if (peaks.length === RUNS_READ) break;
	}
	if (peaks.length === 0) return undefined;
	return Math.max(1, Math.ceil((Math.max(...peaks) * HEADROOM) / GIB));
}

/**
 * Whether the log cut a command short, as `whatOf` does past 120
 * characters. What it names past the cut is lost, so it is never read
 * as asking for only the checks it shows: a batch cut after its first
 * check would read as that check alone.
 */
function isCut(what: string): boolean {
	return what.endsWith("...");
}

/** The checks a command names in full, sorted, each once. */
function checksNamed(what: string): string[] {
	return [
		...new Set(
			[...what.matchAll(CHECK_NAMED)].flatMap((match) => match[1] ?? []),
		),
	].sort();
}

/**
 * A check asked for as an attribute of a variable holding a flake's
 * checks, as `$c.formatting` is, the way the integration net asks.
 */
const CHECK_ASKED = /\$\{?\w+\}?\.([\w-]+)/g;

/**
 * The checks a command asks for, named in full or as an attribute of a
 * variable, sorted, each once. Only for knowing a check again: a check
 * asked for through a variable may be in any flake, so it never makes
 * work quick.
 */
function checksAsked(what: string): string[] {
	const asked = [...what.matchAll(CHECK_ASKED)].flatMap(
		(match) => match[1] ?? [],
	);
	return [...new Set([...checksNamed(what), ...asked])].sort();
}

/**
 * Whether a build takes seconds, so it gets the queue's quick turn: its
 * last run that had its turn took under {@link QUICK_S}, or, with none,
 * it builds checks named in full and none is a VM test's. Of 458 builds
 * from 24 October this called quick, 367 were (80%) and 24 ran over five
 * minutes; a slow run makes the next one bulk again. It found 316 of the
 * 746 minutes the quick ones waited.
 */
export function quickAfter(
	kind: Kind,
	what: string,
	outcomes: readonly Outcome[],
): boolean {
	if (kind !== "build") return false;
	const key = workKey(what);
	for (let at = outcomes.length - 1; at >= 0; at -= 1) {
		const outcome = outcomes[at];
		if (outcome === undefined) continue;
		if (outcome.ranS === undefined || workKey(outcome.what) !== key) continue;
		return outcome.ranS < QUICK_S && !outcome.ranTimed;
	}
	const checks = checksNamed(what);
	const running = checksRunningVms(outcomes);
	return (
		!isCut(what) &&
		checks.length > 0 &&
		!checks.some((name) => name.startsWith("vm-") || running.has(name))
	);
}

/**
 * How many seconds the same work took the last time it had its turn, or
 * nothing with no such run. Found by {@link workKey}, so a run that sent
 * its output somewhere else still counts, and a failure inside
 * {@link TELLING_S} is passed over, since it says nothing of how long
 * the work takes.
 */
export function ranSAfter(
	what: string,
	outcomes: readonly Outcome[],
): number | undefined {
	return ranByWork(outcomes).get(workKey(what));
}

/**
 * Each work's last telling run time, by {@link workKey}, read once for
 * each list of outcomes: queue.json names every job's, and finding each
 * by a walk of every outcome took 39% of a keep's time with 28 jobs and
 * 3,781 outcomes on 5 November.
 */
const RAN_BY_WORK = new WeakMap<readonly Outcome[], Map<string, number>>();

function ranByWork(outcomes: readonly Outcome[]): Map<string, number> {
	const known = RAN_BY_WORK.get(outcomes);
	if (known) return known;
	const ran = new Map<string, number>();
	for (const outcome of outcomes) {
		// An answered fetch ran in seconds, which says nothing of a fetch.
		if (outcome.ranS === undefined || outcome.answered) continue;
		if (failed(outcome.exit) && outcome.ranS < TELLING_S) continue;
		// A later run of the same work replaces an earlier one.
		ran.set(workKey(outcome.what), outcome.ranS);
	}
	RAN_BY_WORK.set(outcomes, ran);
	return ran;
}

/**
 * Whether an exit says the work failed, rather than that it was stopped
 * (128 and past, a signal) or never found (126, 127).
 */
export function failed(exit: number | undefined): boolean {
	return exit !== undefined && exit >= 1 && exit <= 125;
}

/**
 * The Nix settings a build beside a VM check gets: {@link CAPPED_NIX},
 * with its cores lowered to {@link CAPPED_CORES_AFTER_FAILURE} while, in
 * the last day, a VM failed beside a capped build that passed with none,
 * as P9R1KI asked for its estimate.
 *
 * A failure alone says too little: a break copy, a test with one feature
 * broken on purpose, fails every time, and WCJQSG runs a dozen back to
 * back. So only work, the same command as the queue names it, that has
 * passed with no capped build beside it counts when it fails beside one.
 */
export function capFor(
	outcomes: readonly Outcome[],
	now: number,
): { readonly maxJobs: number; readonly cores: number } {
	const since = now - FAILURES_COUNT_FOR_MS;
	const passedAlone = new Set(
		outcomes
			.filter(
				(outcome) =>
					isVm(outcome) &&
					outcome.exit === 0 &&
					outcome.beside.cappedBuilds === 0,
			)
			.map((outcome) => outcome.what),
	);
	const failedBesideCap = outcomes.some(
		(outcome) =>
			isVm(outcome) &&
			outcome.beside.cappedBuilds > 0 &&
			failed(outcome.exit) &&
			passedAlone.has(outcome.what) &&
			Date.parse(outcome.ended) >= since,
	);
	return failedBesideCap
		? { ...CAPPED_NIX, cores: CAPPED_CORES_AFTER_FAILURE }
		: CAPPED_NIX;
}

/** How many VMs must fail at the most in a day before it is lowered. */
export const FAILURES_TO_LOWER_VMS = 3;

/**
 * How many times as often VMs must fail at the most as with fewer before
 * the most is lowered.
 */
export const FAILING_TIMES_AS_OFTEN = 2;

/**
 * How many VMs run at once: {@link MOST_VMS}, or {@link FEWER_VMS}
 * while, in the last day, VMs failed at the most
 * {@link FAILING_TIMES_AS_OFTEN} times as often as with fewer, in at
 * least {@link FAILURES_TO_LOWER_VMS} runs. A failure counts only for
 * work that has passed with fewer, since a break copy fails however few
 * run beside it, as for {@link capFor}.
 *
 * One failure lowered it once, and said nothing: a check being written
 * failed an assertion in 86 s, and the limit stayed down a day while
 * ten checks waited. Over the 623 VM runs to then, a run failed no more
 * often with eight VMs beside it than with one. A rate is what a
 * crowded machine would change, and one failure is not a rate.
 */
export function vmsFor(outcomes: readonly Outcome[], now: number): number {
	const since = now - FAILURES_COUNT_FOR_MS;
	const recent = outcomes.filter(
		(outcome) =>
			isVm(outcome) &&
			(outcome.exit === 0 || failed(outcome.exit)) &&
			Date.parse(outcome.ended) >= since,
	);
	const passedWithFewer = new Set(
		outcomes
			.filter(
				(outcome) =>
					isVm(outcome) && outcome.exit === 0 && outcome.beside.vms < MOST_VMS,
			)
			.map((outcome) => outcome.what),
	);
	const atMost = recent.filter((outcome) => outcome.beside.vms >= MOST_VMS);
	const withFewer = recent.filter((outcome) => outcome.beside.vms < MOST_VMS);
	const failedAtMost = atMost.filter(
		(outcome) => failed(outcome.exit) && passedWithFewer.has(outcome.what),
	).length;
	if (failedAtMost < FAILURES_TO_LOWER_VMS) return MOST_VMS;
	// With fewer, a run or two either way is taken as given, so that no
	// failures in a handful of runs isn't read as never failing.
	const rateWithFewer =
		(withFewer.filter((outcome) => failed(outcome.exit)).length + 1) /
		(withFewer.length + 2);
	const rateAtMost = failedAtMost / atMost.length;
	return rateAtMost >= FAILING_TIMES_AS_OFTEN * rateWithFewer
		? FEWER_VMS
		: MOST_VMS;
}

/** Adds one outcome to the file, keeping its newer half once it is full. */
export async function keepOutcome(
	file: string,
	outcome: Outcome,
): Promise<void> {
	await appendOutcome(file, outcome);
	await halveOutcomes(file);
}

/** Adds one outcome to the end of the file. */
export async function appendOutcome(
	file: string,
	outcome: Outcome,
): Promise<void> {
	await mkdir(dirname(file), { recursive: true });
	await appendFile(file, `${JSON.stringify(outcome)}\n`);
}

/**
 * Keeps the newer half of the file once it has grown past
 * {@link MOST_OUTCOME_BYTES}. The halving is made outside the queue's
 * lock, so an outcome another session adds between its read and its
 * rename is lost: one line, once in about two thousand jobs, which only
 * a limit's count of a month's runs ever reads.
 */
export async function halveOutcomes(file: string): Promise<void> {
	let size = 0;
	try {
		size = (await stat(file)).size;
	} catch {
		return;
	}
	if (size <= MOST_OUTCOME_BYTES) return;
	const lines = (await readFile(file, "utf8")).split("\n").filter(Boolean);
	const temporary = `${file}.${process.pid}.tmp`;
	await writeFile(
		temporary,
		`${lines.slice(Math.floor(lines.length / 2)).join("\n")}\n`,
	);
	await rename(temporary, file);
}

/** The outcomes the file holds, leaving out any line it can't read. */
export function outcomesIn(file: string): Outcome[] {
	let content = "";
	try {
		content = readFileSync(file, "utf8");
	} catch {
		return [];
	}
	return outcomesOf(content);
}

/** The outcomes in a file's lines, leaving out any line it can't read. */
function outcomesOf(content: string): Outcome[] {
	return content.split("\n").flatMap((line) => {
		if (!line) return [];
		try {
			const outcome = JSON.parse(line) as Outcome;
			return outcome?.v === 1 && outcome.beside ? [outcome] : [];
		} catch {
			return [];
		}
	});
}

/** The outcomes of a file as far as it was read, and where that was. */
export interface OutcomesRead {
	readonly outcomes: readonly Outcome[];
	/** The file read, by its inode; a halving puts a new one in its place. */
	readonly ino: number;
	/** How far it was read: to the end of its last whole line. */
	readonly through: number;
}

/** Nothing read yet. */
export const NOTHING_READ: OutcomesRead = { outcomes: [], ino: -1, through: 0 };

/**
 * The file's outcomes, reading only what was added since `before` when
 * it is still the same file grown, and the whole of it otherwise. A
 * line still being written is left for the next read.
 */
export function outcomesSince(
	file: string,
	before: OutcomesRead = NOTHING_READ,
): OutcomesRead {
	let ino: number;
	let size: number;
	try {
		({ ino, size } = statSync(file));
	} catch {
		return NOTHING_READ;
	}
	if (ino === before.ino && size === before.through) return before;
	const grown = ino === before.ino && size > before.through;
	const from = grown ? before.through : 0;
	const added = readBytes(file, from, size - from);
	if (added === undefined) return NOTHING_READ;
	const whole = added.lastIndexOf("\n") + 1;
	const read = outcomesOf(added.subarray(0, whole).toString("utf8"));
	return {
		outcomes: grown ? [...before.outcomes, ...read] : read,
		ino,
		through: from + whole,
	};
}

// The process's one read of each outcomes file, by path. A host runs a
// conversation's priority folder for each of its sessions, all reading
// the machine's one file, and a parsed copy each cost 17.5 MB of what
// a host kept over 28 minutes. Outcomes are readonly, so all share it.
const processReads = new Map<string, OutcomesRead>();

/**
 * The file's outcomes for every session in this process: one read,
 * advanced by what was added since, and read whole again once a halving
 * puts a new file, by its inode, in its place.
 */
export function processOutcomes(file: string): readonly Outcome[] {
	const read = outcomesSince(file, processReads.get(file));
	if (read === NOTHING_READ) processReads.delete(file);
	else processReads.set(file, read);
	return read.outcomes;
}

/** `length` bytes of a file from `from`, or nothing once it can't be read. */
function readBytes(
	file: string,
	from: number,
	length: number,
): Buffer | undefined {
	let fd: number;
	try {
		fd = openSync(file, "r");
	} catch {
		return undefined;
	}
	try {
		const buffer = Buffer.alloc(length);
		const got = readSync(fd, buffer, 0, length, from);
		return buffer.subarray(0, got);
	} catch {
		// Gone or unreadable as it was read: read whole next time.
		return undefined;
	} finally {
		closeSync(fd);
	}
}
