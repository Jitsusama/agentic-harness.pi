/**
 * Who goes next: the order of the line, the turn a keep gives, why each
 * waiting job waits, and the room left over once the line has had its
 * turns. Long because the turn a keep gives, why each job waits and the
 * room left must read the line by the same private holds and standings,
 * which a split would have to export to keep the three in step.
 */

import { noun } from "../../ui/count.ts";
import { wordsOf } from "../shell/steps.ts";
import { NOBODY } from "./awaited.ts";
import {
	BUILDS_BESIDE_VMS,
	busyWaits,
	cpuHoldsBuilds,
	floorsBusy,
	floorsWait,
	MOST_CPU_PRESSURE_BESIDE_VMS,
	MOST_MEMORY_PRESSURE,
	MOST_MEMORY_STALL_FOR_ONE,
	QUICK_AT_ONCE,
	QUICK_OUTRUN_MS,
	vmSettling,
	vmsAllowedHere,
	vmWaits,
	walkHeldByMemory,
	warm,
} from "./bounds.ts";
import {
	isQuick,
	isVm,
	type Job,
	type Room,
	type RoomLeft,
	RULES,
	type Rules,
	type WaitReason,
} from "./job.ts";
import {
	CLASS_OF,
	elsewhereKindOf,
	type Kind,
	LIGHT_GIB,
	NEEDS_GIB,
	needsGibOf,
	runsChangedChecks,
	WALKS_AT_ONCE,
	walksAtOnce,
} from "./needs.ts";
import { walksLeadingFirst } from "./walk-order.ts";

/** How far apart two turns are given. */
export const SPREAD_MS = 3_000;

/** How long a started job's need counts as taken, while it grows. */
export const RAMP_MS = 60_000;

/**
 * The jobs waiting, in the order they get their turns: within each
 * class, those of the sessions `awaited` names first, then those of the
 * quests `first` names. Never ahead of its class, so only bulk work is
 * ever behind a build. A job still planning has no place yet. Walks of
 * World's objects wait among themselves as walk-order.ts orders them at
 * `now`.
 */
export function waitingInOrder(
	jobs: readonly Job[],
	now: number,
	awaited: ReadonlySet<string> = NOBODY,
	first: ReadonlySet<string> = NOBODY,
): Job[] {
	const waitedOn = (job: Job) => (awaited.has(job.owner.session) ? 0 : 1);
	const putFirst = (job: Job) =>
		job.quest !== undefined && first.has(job.quest) ? 0 : 1;
	return walksLeadingFirst(
		jobs
			.filter(isWaiting)
			.sort(
				(one, other) =>
					rank(one) - rank(other) ||
					waitedOn(one) - waitedOn(other) ||
					putFirst(one) - putFirst(other) ||
					Date.parse(one.since) - Date.parse(other.since) ||
					one.id.localeCompare(other.id),
			),
		now,
	);
}

/** Whether a job waits for its turn: not given one, nor still planning. */
const isWaiting = (job: Job) => job.started === undefined && !job.planning;

const rank = (job: Job) =>
	CLASS_OF[job.kind] === "timed" ? 0 : isQuick(job) ? 1 : 2;

/**
 * Whether a job starts while the machine is short of memory: quick work
 * other than a build, held to no more than {@link LIGHT_GIB}, and a
 * changed-checks run that sends itself whole, whose Nix builds are the
 * builder's rather than this machine's daemon's. Its booking still has
 * to fit. Held here, 30 sent runs from 14:00 on 10 November peaked at
 * 0.4 GB at most yet waited 14,016 s on memory, a third of each one's
 * time to its result (80ECO2). A sent `nix-offload there
 * --here-when-idle` stays held: idle by CPU, it may build here while
 * memory is short. A sent `elsewhere run` goes too: it is sent only
 * while elsewhere places its kind on another machine, and never beside
 * an idle-only build (send.ts).
 */
function startsPressed(job: Job): boolean {
	if (job.sent !== true) return lightAndQuick(job);
	if (runsChangedChecks(job.what)) return true;
	if (elsewhereKindOf(wordsOf(job.what)) !== undefined) return true;
	return lightAndQuick(job);
}

/** Quick work other than a build, held to no more than {@link LIGHT_GIB}. */
function lightAndQuick(job: Job): boolean {
	return isQuick(job) && job.kind !== "build" && needsGibOf(job) <= LIGHT_GIB;
}

/**
 * Which waiting jobs memory holds: none while pressure is under
 * {@link MOST_MEMORY_PRESSURE}, and past it every job that doesn't start
 * while memory is short (see {@link startsPressed}), but for one heavy
 * job other than a VM while the lane is open (see {@link oneLaneOpen}).
 * A guest keeps every page it has touched until it stops, so a VM is
 * the last thing to let in while memory is short. A walk of World's
 * objects is held by the switch's lines instead, where they are read
 * (see {@link walkHeldByMemory}).
 */
function memoryHolder(jobs: readonly Job[], room: Room): (job: Job) => boolean {
	const walks = walkHeldByMemory(room);
	const pressed = room.memoryPressure >= MOST_MEMORY_PRESSURE;
	const lane = pressed && oneLaneOpen(jobs, room);
	// The machine itself stalling holds walks too, as it shuts the lane.
	const thrashing = (room.memoryFullMinute ?? 0) >= MOST_MEMORY_STALL_FOR_ONE;
	return (job) => {
		if (job.kind === "world-walk" && walks !== undefined) {
			return (walks || thrashing) && !startsPressed(job);
		}
		return pressed && !startsPressed(job) && !(lane && !isVm(job));
	};
}

/**
 * Which waiting jobs the person's call holds: none while no call is on
 * here, and during one every job that wouldn't start while memory is
 * short (see {@link startsPressed}), the lane's one heavy job too. What
 * runs carries on: a frozen job keeps its pages and its locks, so only
 * starts wait. On 23 November Joel's call at 09:39 was choppy at a load
 * of 119 to 127, and a test call at a load of 70 was clean (1OGSE7).
 */
function callHolder(room: Room): (job: Job) => boolean {
	return room.onCall === true ? (job) => !startsPressed(job) : () => false;
}

/**
 * Which waiting jobs wait for the call or for memory, whichever holds
 * them first.
 */
function holder(jobs: readonly Job[], room: Room): (job: Job) => boolean {
	const call = callHolder(room);
	const memory = memoryHolder(jobs, room);
	return (job) => call(job) || memory(job);
}

/**
 * Whether one heavy job may start while memory pressure is past
 * {@link MOST_MEMORY_PRESSURE}: every task stalled on memory under
 * {@link MOST_MEMORY_STALL_FOR_ONE} of the last minute, the person's
 * own programs are read and don't wait on it ({@link floorsWait}), and
 * no heavy job runs here already: none of the queue's that wouldn't
 * have started while memory was short, no daemon build and no VM. An
 * answered fetch holds nothing. Where the minute's stall or the floors
 * aren't read, as on the Mac, the lane is shut. The job let in is held
 * to every other rule, its booking fitting among them.
 */
function oneLaneOpen(jobs: readonly Job[], room: Room): boolean {
	const stall = room.memoryFullMinute;
	return (
		stall !== undefined &&
		stall < MOST_MEMORY_STALL_FOR_ONE &&
		room.floorsPressure !== undefined &&
		!floorsWait(room) &&
		room.vms === 0 &&
		(room.builds ?? []).length === 0 &&
		!jobs.some(
			(job) =>
				job.started !== undefined && !job.answered && !startsPressed(job),
		)
	);
}

/**
 * How long a job waits on memory before jobs that fit may pass it, while
 * it needs more than the running jobs could free (see {@link lineKept}).
 */
export const PASS_AFTER_MS = 5 * 60_000;

/**
 * How soon the memory a job waits for must be due back for it to hold
 * everyone behind it: past this, it holds back only work that would
 * still run by then (see {@link lineKept}).
 */
export const KEEPS_LINE_FOR_MS = 5 * 60_000;

/** Which of the jobs behind it a job holds back. */
type Holds = (job: Job) => boolean;

const HOLDS_ALL: Holds = () => true;
const HOLDS_NONE: Holds = () => false;

/** What either holds back. */
function either(one: Holds, other: Holds): Holds {
	return (job) => one(job) || other(job);
}

/**
 * Which jobs behind `job`, which memory holds back, it holds back too.
 * Everyone, until it has waited on memory past {@link PASS_AFTER_MS}.
 * Then nobody, while it needs more than can be freed, the memory
 * available now and what the running jobs past their ramp are held to
 * need, since only they hand memory back to the queue. A job still in
 * its ramp has yet to take its need, which the memory available counts
 * as free already.
 *
 * A job the queue's own work holds back keeps the line, so the memory
 * those jobs give back goes to it, but only for what would be in its
 * way: everyone while that memory is due back within
 * {@link KEEPS_LINE_FOR_MS}, and past that only work whose last run
 * says it would still run when the memory comes back. On 3 November a
 * changed-checks --build (mw192vak) held 13 GiB from 22:58Z to 00:45Z,
 * and a 20 GiB flake check (mw196uoj)
 * and a 24 GiB evaluation (mw18aruy) waiting on that memory held 30
 * tests of 1 to 171 s that fit, each waiting 4,300 to 4,570 s on the
 * order (16V6F4). Work never seen passes too: once running, it counts
 * as due once it has run as long again (see {@link endsAt}), so the job
 * it passed holds the line again as soon as that end would fit it.
 *
 * A job held back by what the queue doesn't run held everyone for
 * nothing. On 3 November a 24 GiB
 * evaluation of every check (mw13l2lv) waited 4,473 s on memory from
 * 19:45Z; from 20:05Z no queued job but one of 10 s ran, so nothing the
 * queue ran could free its room. By the time it was given up, at
 * 21:00:06Z, the day's ended jobs had waited 35.7 hours on the order and
 * 32 had been given up; ten behind it waited 7.1 hours of that from
 * 20:05Z, five of them given up. It keeps its place and
 * starts once it fits, and once the jobs passing it hold enough that
 * their end would fit it, it holds the line again, so it never starves.
 */
function lineKept(
	job: Job,
	jobs: readonly Job[],
	room: Room,
	now: number,
): Holds {
	if (memoryWaitedMs(job, now) <= PASS_AFTER_MS) return HOLDS_ALL;
	const back = roomBackAt(job, jobs, room, now);
	if (back === undefined) return HOLDS_NONE;
	if (back - now <= KEEPS_LINE_FOR_MS) return HOLDS_ALL;
	return (behind) =>
		behind.lastRanS !== undefined && now + behind.lastRanS * 1000 > back;
}

/**
 * When `job` would fit, as the running jobs past their ramp end, those
 * due first counted first (see {@link endsAt}), or nothing when it
 * wouldn't fit with all of them ended.
 */
function roomBackAt(
	job: Job,
	jobs: readonly Job[],
	room: Room,
	now: number,
): number | undefined {
	const short = needsGibOf(job) - room.availableGib;
	if (short <= 0) return now;
	const ending = jobs
		.filter(
			(one) =>
				one.started !== undefined && now - Date.parse(one.started) >= RAMP_MS,
		)
		.map((one) => ({ at: endsAt(one, now), gib: needsGibOf(one) }))
		.sort((one, other) => one.at - other.at);
	let freed = 0;
	for (const one of ending) {
		freed += one.gib;
		if (freed >= short) return one.at;
	}
	return undefined;
}

/**
 * When a running job is due to end: by how long its work last took, or,
 * when that is unknown or already past, as long again as it has run. The
 * same work's runs vary too widely to trust past their length: the
 * changed-checks --build of 3 November ran 6,402 s, its last 1,010 s,
 * and its runs that day 2 to 12,197 s. Work just started is due soon,
 * so a job it passed holds the line again once its end would fit.
 */
function endsAt(job: Job, now: number): number {
	if (job.started === undefined) return now;
	const started = Date.parse(job.started);
	const byLast =
		job.lastRanS === undefined
			? Number.NEGATIVE_INFINITY
			: started + job.lastRanS * 1000;
	return byLast > now ? byLast : now + (now - started);
}

/** How long a job has waited on memory, every stretch of it, by `now`. */
function memoryWaitedMs(job: Job, now: number): number {
	const before = job.waitedOnMs?.memory ?? 0;
	const was = job.waitingSince;
	return was?.reason === "memory"
		? before + Math.max(0, now - Date.parse(was.at))
		: before;
}

/**
 * The version of how this code gives turns. Raise it with every change
 * to who gets a turn when, so a session on older code leaves keeping the
 * queue to one on this (keeper.ts), and with a change to how it keeps
 * the folder that older keepers would undo. 1: VM starts paced (#884),
 * builder slots counted free (#881), slow builds held for a lend (#882,
 * #883). 2: queue.json left to the heartbeat for pressure alone (#892),
 * which eight sessions busy on older code since the morning of 30
 * October kept undoing, at 70 writes in 20 s. 3: the lock taken in a
 * folder of its own inside the queue's, where a keeper still taking the
 * old one would keep beside a keeper taking the new. 4: jobs that fit
 * pass one memory has held past {@link PASS_AFTER_MS} and the running
 * jobs can't free room for (see {@link lineKept}). 5: past
 * {@link KEEPS_LINE_FOR_MS}, a job memory holds back holds only the work
 * that would still run when its memory is due back. 6: walks of World's
 * objects, a kind older code can't read, held to {@link WALKS_AT_ONCE}.
 * 7: pushes and fetches of main first among the walks, and a fetch of
 * main waiting for one running, then answered by it (fetched.ts). 8:
 * a folder kept within folder.ts's `KEPT_FOR_MS`, with nothing come or
 * gone since, left as it is, which older keepers would keep regardless.
 * 9: no job starts while the person's programs wait on CPU, no build or
 * benchmark past bounds.ts's `MOST_CPU_PRESSURE_FOR_BUILDS`, and vitest and
 * the pnpm scripts that run it are builds. 10: a deploy's stamp, a kind
 * older code can't read, goes first with only the capped build beside.
 * 11: builds held on the minute's CPU and on IO too, capped from 40%,
 * and a changed-checks sent whole to a builder spared the holds. 12: a
 * push of World that leaves out its LFS scan is quick work, held to
 * needs.ts's `PUSH_GIB` or what it was seen to hold, and quick work held to
 * {@link LIGHT_GIB} or less, builds aside, starts while memory is short.
 * 13: walks of World's objects one at a time from needs.ts's
 * `ONE_WALK_FROM_PRESSURE`, and git's rebase, cherry-pick, merge and
 * sparse-checkout in a World checkout read as walks. 14: no walk starts
 * beside one started within {@link WALK_SETTLES_MS}, and git's revert in
 * a World checkout reads as a walk. 15: a quick push opens no settling
 * window, and a command chaining another walk before a push is no quick
 * push, though its push still leaves out its LFS scan. 16: an
 * `elsewhere run` placed on another machine, from a session on a quest,
 * is sent, so it skips the CPU hold and starts while memory is short.
 * 17: a shell comment reads as nothing, where older code read the work
 * it names. 18: one heavy job other than a VM starts while memory is
 * pressed, while the minute's full stall is under bounds.ts's
 * `MOST_MEMORY_STALL_FOR_ONE`, the person's programs are read and don't
 * wait on memory, and no heavy job, daemon build or VM runs here. 19: a
 * Mac's queue tells a job's boot by its token, keeps no run time for a
 * job a boot cut off, and dates its end within its run and now. 20:
 * while the person is on a call here, only the work that starts while
 * memory is short starts, each job held waiting on `call`. 21: a `find`,
 * `rg`, recursive `grep` or `fd` of the whole home folder or the disk
 * reads as a build, as a search of a whole World checkout does. 22:
 * so does one of pi's installed packages or session logs, or a folder
 * holding them. 23: a Mac is pressed under 35% available or on a
 * swap-out in the last minute, read from one history the machine's
 * sessions share. 24: walks of World's objects wait among themselves by
 * the class their caller gave World's push gate (push-class.ts), 0
 * first. 25: a quick push running holds no walk's place (job.ts's
 * `isQuick`), so another walk starts beside it. 26: a job waiting past
 * when it was due to start is marked so once, in its job, its `.late`
 * and queue.json (late.ts). 27: a walk waiting past walk-order.ts's
 * `CLASS_HOLDS_FOR_MS` goes ahead of every fresh walk, fetches of other
 * branches too; aged walks go by class, lifted one class for each further
 * hold waited, and ties keep the line's order (awaited sessions and first
 * quests, then the order they asked in), whether or not they lead; a
 * lone `&` sends its whole list to the background (steps.ts), and a
 * walk's class is read past `if`, `elif`, `while` and `until` and
 * cleared by `exec -c` or `sudo` (step-variable.ts). 28: a running walk
 * whose shell's git waits in World's push gate's line while a live
 * ticket holds its turn holds no walk's place, and a turn held there by
 * a process no running walk started counts as a walk (gate-line.ts).
 * 29: a walk of World's objects waits on memory only by the switch's
 * lines, MemAvailable under 12 GiB or the person's programs all
 * stalling past 1%, and a cgroup within 1% of its own memory.high is
 * set aside from the pressure every other job reads (bounds.ts,
 * room.ts). 30: queue.json's `room` says the heavy runs in hand, and
 * its outside part is copied where the machine names a file; a keeper
 * on older rules would take the one away and leave the other behind at
 * each of its turns (queue-record.ts, folder.ts). 31: `room` says the
 * cores its runs in hand said they use, which a keeper on older rules
 * would take away at each of its turns (cores-said.ts). 32: the record
 * lists the runs turned away for want of cores, which a keeper on older
 * rules would take away the same (turned-away.ts). 33: a job's outcome
 * says the machine its sender said its run went to, which a keeper on
 * older rules would give up unread at each of its turns (sent-to.ts).
 */
export const RULES_VERSION = 33;

/**
 * The job to start now, if any: the first waiting in order that its
 * kind's limit and the memory left both let in. Nothing within
 * {@link SPREAD_MS} of the last turn given.
 */
export function nextTurn(
	jobs: readonly Job[],
	room: Room,
	now: number,
	rules: Rules = RULES,
	awaited: ReadonlySet<string> = NOBODY,
	first: ReadonlySet<string> = NOBODY,
): Job | undefined {
	const running = jobs.filter((job) => job.started !== undefined);
	// An answered fetch takes nothing, so it spaces out nobody's turn.
	const last = Math.max(
		Number.NEGATIVE_INFINITY,
		...running
			.filter((job) => !job.answered)
			.map((job) => Date.parse(job.started as string)),
	);
	if (now - last < SPREAD_MS) return undefined;
	const held = holder(jobs, room);
	if (floorsBusy(room)) return undefined;
	const { growing, vmsHere, vmsElsewhere, settling, builds, quick, walks } =
		standing(jobs, room, now, rules);
	const fits = (job: Job) => room.availableGib - growing >= needsGibOf(job);
	const waiting = waitingInOrder(jobs, now, awaited, first);
	const fetching = fetchingMain(jobs, now);
	// Quick work passes older work, one job at a time: it ends in seconds,
	// so what it passes waits seconds longer, never starved by a stream.
	const passes = (job: Job) =>
		waiting.some(
			(other) =>
				!isQuick(other) && Date.parse(other.since) < Date.parse(job.since),
		);
	let holds = HOLDS_NONE;
	for (const job of waiting) {
		if (held(job)) continue;
		if (isQuick(job)) {
			const queuedPast = passes(job) && quick.running >= QUICK_AT_ONCE;
			if (quick.left < 1 || queuedPast || !fits(job)) continue;
			return Number.isFinite(quick.left) ? { ...job, capped: true } : job;
		}
		if (holds(job) || waitsForLending(job, room, now)) continue;
		if (busyWaits(job, room, first)) continue;
		if (
			isVm(job) &&
			vmWaits(job, { vmsHere, vmsElsewhere, vmSettling: settling }, room, rules)
		) {
			continue;
		}
		if (walkWaits(job, walks, fetching, room)) continue;
		// Only bulk work is behind a build, and it all waits with it.
		const ruledOut =
			job.kind === "build" &&
			(builds < 1 || (Number.isFinite(builds) && !job.cappable));
		if (ruledOut || !fits(job)) {
			holds = either(
				holds,
				ruledOut ? HOLDS_ALL : lineKept(job, jobs, room, now),
			);
			continue;
		}
		return job.kind === "build" && (Number.isFinite(builds) || warm(room))
			? { ...job, capped: true }
			: job;
	}
	return undefined;
}

/**
 * The longest a job waits for a builder being lent, past the 70 to 130 s
 * one takes to boot, so a lend that fails or hangs holds nobody long.
 */
export const LENDING_WAIT_MS = 180_000;

/**
 * Whether a job waits for the builder being lent. One `nix build` keeps
 * the build hook it starts with, and a hook that found no builder then
 * never offloads, so a build started while the builder boots ran wholly
 * here: 2HN63P's guide-recover at 15:48 on 29 October (5FWIUS, from
 * Nix's source). A build no quicker than its last run says waits for it;
 * a quick one goes, since the builder takes only big work. A VM check
 * goes too: through the hook its inputs' upload took 16.7 of 17 minutes
 * against a minute here, so the lent builder takes no VM work (5FWIUS,
 * 16:23 on 29 October).
 */
function waitsForLending(job: Job, room: Room, now: number): boolean {
	return (
		room.lendingSince !== undefined &&
		now - room.lendingSince < LENDING_WAIT_MS &&
		!isQuick(job) &&
		job.kind === "build"
	);
}

/**
 * Why each waiting job waits, by its id, judged by {@link nextTurn}'s
 * own rules in its own order, so the two never disagree. A job that
 * would start is waiting on the order: it gets its turn when the queue
 * next gives one, or after the one ahead of it.
 */
export function waitReasons(
	jobs: readonly Job[],
	room: Room,
	now: number,
	rules: Rules = RULES,
	awaited: ReadonlySet<string> = NOBODY,
	first: ReadonlySet<string> = NOBODY,
): Map<string, WaitReason> {
	return judgeWaits(jobs, room, now, rules, awaited, first).reasons;
}

/**
 * What keeps a job waiting on the order: a job ahead of it that holds
 * the line, waiting on memory or behind a VM check; a job ahead of it
 * that is next in line for a turn, since the queue gives one a keep;
 * or, for quick work, the quick jobs allowed at once, already running.
 */
export type Keeper =
	| { readonly by: "memory" | "behind" | "turn"; readonly job: string }
	| { readonly by: "quick"; readonly running: number };

/** Why each waiting job waits, and what keeps each one waiting on the order. */
export interface Waits {
	readonly reasons: Map<string, WaitReason>;
	readonly keepers: ReadonlyMap<string, Keeper>;
}

/**
 * {@link waitReasons}, with the keeper of each job it finds waiting on
 * the order, as its own loop found it: the first job ahead whose hold
 * takes it in, or the job ahead that is next in line for a turn. A job
 * that would start next has none. Only a hold the loop itself set names a keeper, so a
 * job ahead that waits on memory while holding only itself, as quick
 * work does, is never named.
 */
export function judgeWaits(
	jobs: readonly Job[],
	room: Room,
	now: number,
	rules: Rules = RULES,
	awaited: ReadonlySet<string> = NOBODY,
	first: ReadonlySet<string> = NOBODY,
): Waits {
	const reasons = new Map<string, WaitReason>();
	const keepers = new Map<string, Keeper>();
	for (const job of jobs) {
		if (job.started === undefined && job.planning) {
			reasons.set(job.id, "planning");
		}
	}
	const waiting = waitingInOrder(jobs, now, awaited, first);
	const heldByCall = callHolder(room);
	const heldByMemory = memoryHolder(jobs, room);
	const heldPressed = (job: Job) => heldByCall(job) || heldByMemory(job);
	for (const job of waiting) {
		if (heldByCall(job)) reasons.set(job.id, "call");
		else if (heldByMemory(job)) reasons.set(job.id, "memory");
	}
	if (floorsBusy(room)) {
		for (const job of waiting) {
			if (!heldPressed(job)) reasons.set(job.id, "busy");
		}
		return { reasons, keepers };
	}
	const { growing, vmsHere, vmsElsewhere, settling, builds, quick, walks } =
		standing(jobs, room, now, rules);
	const fits = (job: Job) => room.availableGib - growing >= needsGibOf(job);
	const fetching = fetchingMain(jobs, now);
	const passes = (job: Job) =>
		waiting.some(
			(other) =>
				!isQuick(other) && Date.parse(other.since) < Date.parse(job.since),
		);
	const holders: {
		readonly job: string;
		readonly by: "memory" | "behind";
		readonly holds: Holds;
	}[] = [];
	let given: string | undefined;
	for (const job of waiting) {
		if (heldPressed(job)) continue;
		const reason = ((): WaitReason => {
			if (isQuick(job)) {
				if (quick.left < 1) return "behind";
				if (passes(job) && quick.running >= QUICK_AT_ONCE) {
					keepers.set(job.id, { by: "quick", running: quick.running });
					return "order";
				}
				if (!fits(job)) return "memory";
				if (given === undefined) given = job.id;
				else keepers.set(job.id, { by: "turn", job: given });
				return "order";
			}
			if (waitsForLending(job, room, now)) return "lending";
			const holder = holders.find((one) => one.holds(job));
			if (holder !== undefined) {
				keepers.set(job.id, { by: holder.by, job: holder.job });
				return "order";
			}
			if (given !== undefined) {
				keepers.set(job.id, { by: "turn", job: given });
				return "order";
			}
			if (busyWaits(job, room, first)) return "busy";
			if (
				isVm(job) &&
				vmWaits(
					job,
					{ vmsHere, vmsElsewhere, vmSettling: settling },
					room,
					rules,
				)
			) {
				return "vms";
			}
			if (walkWaits(job, walks, fetching, room)) return "walks";
			const ruledOut =
				job.kind === "build" &&
				(builds < 1 || (Number.isFinite(builds) && !job.cappable));
			if (ruledOut || !fits(job)) {
				holders.push({
					job: job.id,
					by: ruledOut ? "behind" : "memory",
					holds: ruledOut ? HOLDS_ALL : lineKept(job, jobs, room, now),
				});
				return ruledOut ? "behind" : "memory";
			}
			given ??= job.id;
			return "order";
		})();
		reasons.set(job.id, reason);
	}
	return { reasons, keepers };
}

/**
 * Whether a walk of World's objects must wait for another to end: the
 * walks allowed at once are running, a quick push and a walk waiting
 * for World's push gate's own turn counting as none (job.ts's `isQuick`,
 * gate-line.ts), or it fetches main while a fetch
 * of main runs, which will answer it as it ends (fetched.ts). On the
 * evening of 5 November four fetches of main waited up to 75 minutes
 * behind one already running, each to fetch the same commits again
 * (80ECO2). The walks allowed are needs.ts's `walksAtOnce` for the
 * memory pressure `room` reads, and one while a walk started within
 * {@link WALK_SETTLES_MS} runs, since the pressure a walk causes shows in
 * the minute's figure only once it has mapped its packs. Like a VM held to
 * its count, it lets the jobs behind it past.
 */
function walkWaits(
	job: Job,
	walks: Walks,
	fetching: boolean,
	room: Room,
): boolean {
	if (job.kind !== "world-walk") return false;
	const allowed = walks.settling ? 1 : walksAtOnce(room.memoryFullMinute);
	return walks.running >= allowed || (job.walk === "main-fetch" && fetching);
}

/**
 * How long after its start a walk of World's objects keeps a second from
 * starting beside it, however the minute's pressure reads: the figure is
 * an average over a minute, so a walk asking seconds after another would
 * read the calm from before it.
 */
export const WALK_SETTLES_MS = 60_000;

/** The walks of World's objects running, and whether one is settling. */
interface Walks {
	/**
	 * Those that map packs: every one but a quick push or one waiting in
	 * World's push gate's line, and the gate's turns held outside the queue.
	 */
	readonly running: number;
	/**
	 * One started within {@link WALK_SETTLES_MS}, or World's push gate
	 * gave its turn within it: a walk that waited in the gate's line maps
	 * its packs from its turn, long after its job started.
	 */
	readonly settling: boolean;
}

/**
 * How long a fetch of main runs before the fetches waiting on it stop
 * waiting and take their own turns, so one that hangs holds them no
 * longer than it would have as a walk ahead in line. Fetches of main
 * from 4 to 5 November ran a median 108 s, and nine in ten under 11
 * minutes.
 */
export const JOINS_FOR_MS = 20 * 60_000;

/**
 * Whether a fetch of World's main runs that the fetches of main waiting
 * may join: started on these rules, not itself answered, and running
 * under {@link JOINS_FOR_MS}.
 */
function fetchingMain(jobs: readonly Job[], now: number): boolean {
	return jobs.some(
		(job) =>
			job.started !== undefined &&
			job.walk === "main-fetch" &&
			!job.answered &&
			now - Date.parse(job.started) < JOINS_FOR_MS,
	);
}

/**
 * What running work holds: memory still growing, VMs, how many builds
 * may start beside a VM check (all of them, with none running), how
 * many quick jobs run and may start, and the walks of World's objects.
 */
function standing(
	jobs: readonly Job[],
	room: Room,
	now: number,
	rules: Rules,
): {
	growing: number;
	/** VMs running on this machine itself: its VM tests, or its qemu. */
	vmsHere: number;
	/** A builder's VM slots free and not yet spoken for. */
	vmsElsewhere: number;
	/** A VM started lately is still settling (see {@link vmSettling}). */
	settling: boolean;
	builds: number;
	quick: { running: number; left: number };
	walks: Walks;
} {
	// An answered fetch walks nothing and holds no memory to speak of.
	const running = jobs.filter(
		(job) => job.started !== undefined && !job.answered,
	);
	const growing = running
		.filter((job) => now - Date.parse(job.started as string) < RAMP_MS)
		.reduce((sum, job) => sum + needsGibOf(job), 0);
	const tests = running.filter((job) => job.kind === "vm-test").length;
	// A VM check just given its turn is still evaluating: it holds no
	// builder slot and runs no qemu yet, so it counts against both, and
	// the machine's qemu count holds VMs outside the queue.
	const justStarted = running.filter(
		(job) =>
			job.kind === "vm-check" &&
			now - Date.parse(job.started as string) < RAMP_MS,
	).length;
	const vmsHere = Math.max(tests + justStarted, room.vms);
	const vmsElsewhere = Math.max(0, (room.offload?.vms ?? 0) - justStarted);
	// A deploy's stamp runs with only the capped build beside, as a VM
	// check does, so ten builds no longer slow it fourfold.
	const checking =
		(rules.buildsWaitForVmChecks &&
			(running.some((job) => job.kind === "vm-check") || room.vms > tests)) ||
		running.some((job) => job.kind === "stamp");
	const stillQuick = (job: Job) =>
		isQuick(job) && now - Date.parse(job.started as string) < QUICK_OUTRUN_MS;
	const quickRunning = running.filter(stillQuick).length;
	// A quick push maps no packs, so it holds no walk's place and has no
	// pressure to settle (job.ts's `isQuick`), nor does a walk waiting for
	// World's push gate's own turn; one holding the gate's turn that no
	// job here runs walks all the same (gate-line.ts).
	const walking = running.filter(
		(job) =>
			job.kind === "world-walk" && !isQuick(job) && job.inGateLine !== true,
	);
	const beside = running.filter(
		(job) => job.kind === "build" && !stillQuick(job),
	).length;
	// Beside a VM check: the one capped build here while the machine has
	// the CPU and the person's memory to spare, and a builder's slots
	// whatever this machine feels, since a build there presses neither.
	const here =
		room.cpuPressure < MOST_CPU_PRESSURE_BESIDE_VMS && !floorsWait(room)
			? BUILDS_BESIDE_VMS
			: 0;
	const builds = !checking
		? Number.POSITIVE_INFINITY
		: Math.max(0, here - beside) + (room.offload?.builds ?? 0);
	const quick = {
		running: quickRunning,
		left: checking
			? Math.max(0, QUICK_AT_ONCE - quickRunning)
			: Number.POSITIVE_INFINITY,
	};
	return {
		growing,
		vmsHere,
		vmsElsewhere,
		settling: vmSettling(running, now),
		builds,
		quick,
		walks: {
			running: walking.length + (room.walksOutside ?? 0),
			settling:
				walking.some(
					(job) => now - Date.parse(job.started as string) < WALK_SETTLES_MS,
				) ||
				(room.gateTurnSince !== undefined &&
					now - room.gateTurnSince < WALK_SETTLES_MS),
		},
	};
}

/**
 * How many more VMs and builds would get their turns now, beside what
 * runs and behind what waits: the room nobody is using. While memory is
 * pressed, that is the one heavy lane's build, if it is open.
 */
export function roomLeft(
	jobs: readonly Job[],
	room: Room,
	now: number,
	rules: Rules = RULES,
): RoomLeft {
	const pressed = room.memoryPressure >= MOST_MEMORY_PRESSURE;
	if (
		room.onCall === true ||
		(pressed && !oneLaneOpen(jobs, room)) ||
		floorsBusy(room)
	) {
		return { vms: 0, builds: 0 };
	}
	const left = unpressedRoomLeft(jobs, room, now, rules);
	return pressed ? { vms: 0, builds: Math.min(1, left.builds) } : left;
}

/** {@link roomLeft} on a machine with memory to spare. */
function unpressedRoomLeft(
	jobs: readonly Job[],
	room: Room,
	now: number,
	rules: Rules,
): RoomLeft {
	const { growing, vmsHere, vmsElsewhere, settling, builds } = standing(
		jobs,
		room,
		now,
		rules,
	);
	const waiting = waitingInOrder(jobs, now);
	const free =
		room.availableGib -
		growing -
		waiting.reduce((sum, job) => sum + needsGibOf(job), 0);
	const fits = (kind: Kind) => Math.max(0, Math.floor(free / NEEDS_GIB[kind]));
	const slots = Math.max(
		0,
		(settling ? 0 : Math.max(0, vmsAllowedHere(room, rules) - vmsHere)) +
			vmsElsewhere -
			waiting.filter(isVm).length,
	);
	// A build waiting is held by memory or the rule, and so is the next.
	const buildWaits = waiting.some((job) => job.kind === "build");
	const cpuHolds = cpuHoldsBuilds(room);
	return {
		vms: buildWaits && builds < 1 ? 0 : Math.min(fits("vm-test"), slots),
		builds: buildWaits || cpuHolds ? 0 : Math.min(fits("build"), builds),
	};
}

/** The room left as words, such as "2 more VM tests and 8 more builds". */
export function roomSaid(left: RoomLeft): string {
	const more = (n: number, what: string) =>
		n > 0 ? `${n} more ${noun(n, what)}` : "";
	return [more(left.vms, "VM test"), more(left.builds, "build")]
		.filter((part) => part !== "")
		.join(" and ");
}

/**
 * Whether a job is waiting though the memory it needs is free: held by
 * a limit, not by room. A minute this holds is a wasted minute, the
 * number the queue's limits are tuned to bring to nothing.
 */
export function waitsWithRoom(jobs: readonly Job[], room: Room): boolean {
	// Waiting while the machine is busy is the rule's aim, not a waste.
	const pressed = room.memoryPressure >= MOST_MEMORY_PRESSURE;
	if ((pressed && !oneLaneOpen(jobs, room)) || floorsBusy(room)) return false;
	const held = holder(jobs, room);
	return (
		!cpuHoldsBuilds(room) &&
		jobs.some(
			(job) =>
				isWaiting(job) && !held(job) && needsGibOf(job) <= room.availableGib,
		)
	);
}
