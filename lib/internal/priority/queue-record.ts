/**
 * What queue.json says: the whole queue as one record, written whole
 * by whichever session keeps the queue and read by the launcher, the
 * mesh and, from outside the harness, mycelium's node. Its shape
 * changes for those readers; how the folder is kept changes apart.
 */

import { NOBODY } from "./awaited.ts";
import type { Processes } from "./folder.ts";
import { coresOf, type Late } from "./job.ts";
import { workNameIn } from "./name.ts";
import { type Outcome, ranSAfter } from "./outcome.ts";
import { type PushClass, pushClassOfJob } from "./push-class.ts";
import {
	CLASS_OF,
	type Class,
	type Job,
	type Kind,
	needsGibOf,
	type Offload,
	type Pressed,
	pressedPast,
	type RoomLeft,
	RULES,
	type Rules,
	roomLeft,
	type WaitReason,
	waitingInOrder,
	waitReasons,
	waitsWithRoom,
} from "./queue.ts";
import type { Reading } from "./room.ts";
import type { TurnedAway } from "./turned-away.ts";

/**
 * The heavy runs a machine has in hand: how many run on it now, by
 * kind, and how many are asked and not yet started. What it would start
 * next says nothing of what it already carries, which a reader packing
 * machines counts. A run sent whole to a builder elsewhere and a fetch
 * another's walk answers carry nothing here, so neither is running,
 * and a sent run still waiting its turn is no wait counted; one still
 * planning has no turn to wait for yet, but it is asked, so it waits,
 * as its job's `state` says.
 */
export interface InHand {
	readonly running: Readonly<Partial<Record<Kind, number>>>;
	readonly waiting: number;
	/**
	 * The cores the runs counted in `running` said they use
	 * (cores-said.ts), summed, and how many of them said none: cores in
	 * use, not cores left, and never the machine's count
	 * (`machine.cores`). A sum of what some said is not what those runs
	 * use while others say nothing, so a reader takes `said` as all of
	 * theirs only where `unsaid` is 0. It says nothing of work the queue
	 * holds no job for, nor of a run sent elsewhere that came back to
	 * build here, which `running` leaves out too.
	 */
	readonly runningCores: { readonly said: number; readonly unsaid: number };
	/**
	 * The same of the runs counted in `waiting`: cores asked for here and
	 * not yet in use, which a run sent to this machine would wait behind.
	 */
	readonly waitingCores: { readonly said: number; readonly unsaid: number };
	/**
	 * The runs turned away of late for want of cores, and the cores they
	 * asked, summed (turned-away.ts): what the machine was asked to carry
	 * and did not, which no count of what it carries says. Left out while
	 * there is none.
	 */
	readonly turnedAway?: { readonly runs: number; readonly cores: number };
}

/**
 * The whole queue, as queue.json holds it. mycelium's node reads `v`,
 * `at`, `heartbeat`, `machine` and `room` from outside the harness, so a
 * change to any of those five bumps `v`; a field added to them doesn't,
 * and the rest may change freely.
 */
export interface QueueRecord {
	readonly v: 1;
	readonly at: string;
	/** When it was last written, in epoch seconds. */
	readonly heartbeat: number;
	readonly machine: {
		readonly cores: number;
		readonly availableGib: number;
		readonly pressure: Reading["pressure"];
		readonly vms: number;
		/** The queue's pressure limits the machine is at or past now. */
		readonly over: readonly Pressed[];
		/** The slots of builders elsewhere, counted as room here while they stand. */
		readonly offload?: Offload;
		/**
		 * How fast the uplink sends, once measured. The shell paces the
		 * sessions it tells to carry on after a reboot by it; no turn here
		 * waits on it.
		 */
		readonly uplink?: Reading["uplink"];
	};
	/**
	 * How many more VMs and builds would get their turns now, and the
	 * heavy runs in hand.
	 */
	readonly room: RoomLeft & InHand;
	/**
	 * World's push gate's turns held by a walk no running job started, as
	 * a terminal's own git, each counted among the walks running; left out
	 * while there is none, or the gate keeps no line here.
	 */
	readonly walksOutside?: number;
	/**
	 * What the queue keeps quiet for: `call` while the person is on a call
	 * here, when only light work starts; null otherwise.
	 */
	readonly quiet: { readonly call: true } | null;
	/**
	 * The runs turned away of late, oldest first, none of them ever
	 * started (turned-away.ts); left out while there is none.
	 */
	readonly turnedAway?: readonly TurnedAway[];
	readonly jobs: readonly {
		readonly id: string;
		readonly class: Class;
		readonly kind: Job["kind"];
		readonly state: "running" | "waiting";
		readonly owner: Job["owner"];
		readonly what: string;
		readonly memoryGib: number;
		/** The cores it said its heavy step uses, where it said (cores-said.ts). */
		readonly cores?: number;
		/**
		 * The class World's push gate ranks it by, which it waits by among
		 * the walks, 0 first: its own, or 2 for one that carries none. Only
		 * for a walk of World's objects.
		 */
		readonly pushClass?: PushClass;
		/** When it started, or began to wait. */
		readonly since: string;
		/** Its place in line, from 1, while it waits. */
		readonly place?: number;
		/** The cgroup it runs in, while it runs. */
		readonly slice?: string;
		/**
		 * Running, its walk waiting for World's push gate's own turn, so it
		 * holds no walk's place here (gate-line.ts).
		 */
		readonly inGateLine?: true;
		/** Started beside a VM check, with its Nix builds capped. */
		readonly capped?: true;
		/** A build that takes seconds, with a turn of its own. */
		readonly quick?: true;
		/** The quest its session had loaded as it asked. */
		readonly quest?: string;
		/** Its quest is marked `queue: first`, so it goes ahead of bulk. */
		readonly first?: true;
		/** Waiting, and another session waits on its owner, so it goes first. */
		readonly awaited?: true;
		/**
		 * What it builds, by name, such as a check's: read from a running
		 * job's own processes, or from `what` where it is written out.
		 */
		readonly name?: string;
		/** How many seconds the same work took the last time it ran. */
		readonly lastRanS?: number;
		/** Why it waits, while it waits. */
		readonly waitingOn?: WaitReason;
		/** Waiting past when it was due to start, its waiter told so. */
		readonly overdue?: true;
		/**
		 * Where it stood when first found overdue, as its waiter was told:
		 * kept as it was then rather than read again, so the record changes
		 * once as it is found, not with every pressure after (late.ts).
		 */
		readonly late?: Late;
	}[];
	/** Minutes some job waited today though the memory it needed was free. */
	readonly wasted: {
		readonly today: number;
		readonly day: string;
		readonly minute: string;
	};
}

/**
 * What a record says that is worth writing at once: everything but when
 * it was written, the machine's pressure, its free memory and its
 * uplink's rate, which change in nearly every reading and wait for the
 * heartbeat. It is held
 * against the file rather than what this session last wrote, since every
 * session keeps the queue in turn. Under ten VMs on 30 October the file
 * was replaced 123 times in 10 s, each costing the shell about 20
 * wakeups; what pressure means for a turn still shows at once, in
 * `over` and `room`.
 */
export function shapeOf(record: QueueRecord | undefined): string {
	if (!record?.machine) return "";
	const {
		pressure: _pressure,
		availableGib: _free,
		uplink: _sent,
		...machine
	} = record.machine;
	return JSON.stringify({ ...record, at: "", heartbeat: 0, machine });
}

/**
 * {@link InHand} of `jobs`, of which `waiting` wait in order, on a
 * machine of `cores` that turned `turnedAway` away of late.
 */
function inHand(
	jobs: readonly Job[],
	waiting: readonly Job[],
	cores: number,
	turnedAway: readonly TurnedAway[],
): InHand {
	const running: Partial<Record<Kind, number>> = {};
	let planning = 0;
	const runs = { said: 0, unsaid: 0 };
	const waits = { said: 0, unsaid: 0 };
	const counts = (job: Job, among: { said: number; unsaid: number }) => {
		const its = coresOf(job, cores);
		among.said += its ?? 0;
		among.unsaid += its === undefined ? 1 : 0;
	};
	// A run sent whole elsewhere waits its turn like any other, and
	// carries nothing here once it has it, so it is in neither count.
	const here = (job: Job) => !job.sent && !job.answered;
	for (const job of jobs.filter(here)) {
		if (job.started === undefined) {
			if (job.planning) {
				planning += 1;
				counts(job, waits);
			}
		} else {
			running[job.kind] = (running[job.kind] ?? 0) + 1;
			counts(job, runs);
		}
	}
	for (const job of waiting.filter(here)) counts(job, waits);
	return {
		running,
		waiting: waiting.filter(here).length + planning,
		runningCores: runs,
		waitingCores: waits,
		...(turnedAway.length > 0
			? {
					turnedAway: {
						runs: turnedAway.length,
						cores: turnedAway.reduce((sum, run) => sum + run.cores, 0),
					},
				}
			: {}),
	};
}

/**
 * The part of `record` a reader outside the harness takes, which is all
 * a copy for another account holds: the jobs name commands, sessions
 * and quests, and no reader outside takes them.
 */
export function outsidePart(
	record: QueueRecord,
): Pick<QueueRecord, "v" | "at" | "heartbeat" | "machine" | "room"> {
	const { v, at, heartbeat, machine, room } = record;
	return { v, at, heartbeat, machine, room };
}

/** The whole queue as queue.json holds it, counting a wasted minute. */
export function queueRecord(
	jobs: readonly Job[],
	reading: Reading,
	now: number,
	before: QueueRecord | undefined,
	processes: Pick<Processes, "cgroupOf" | "commandsIn">,
	shellOf: (id: string) => number | undefined = () => undefined,
	rules: Rules = RULES,
	awaited: ReadonlySet<string> = NOBODY,
	first: ReadonlySet<string> = NOBODY,
	outcomes: readonly Outcome[] = [],
	turnedAway: readonly TurnedAway[] = [],
): QueueRecord {
	const at = new Date(now).toISOString();
	const day = at.slice(0, 10);
	const minute = at.slice(0, 16);
	const carried =
		before?.wasted?.day === day ? before.wasted : { today: 0, day, minute: "" };
	const wasted =
		waitsWithRoom(jobs, reading) && carried.minute !== minute
			? { today: carried.today + 1, day, minute }
			: carried;
	const waiting = waitingInOrder(jobs, now, awaited, first);
	const reasons = waitReasons(jobs, reading, now, rules, awaited, first);
	return {
		v: 1,
		at,
		heartbeat: Math.floor(now / 1000),
		machine: {
			cores: reading.cores,
			availableGib: Math.round(reading.availableGib * 10) / 10,
			pressure: reading.pressure,
			vms: reading.vms,
			over: pressedPast(reading),
			...(reading.offload ? { offload: reading.offload } : {}),
			...(reading.uplink ? { uplink: reading.uplink } : {}),
		},
		room: {
			...roomLeft(jobs, reading, now, rules),
			...inHand(jobs, waiting, reading.cores, turnedAway),
		},
		quiet: reading.onCall === true ? { call: true } : null,
		...(turnedAway.length > 0 ? { turnedAway } : {}),
		...(reading.walksOutside !== undefined && reading.walksOutside > 0
			? { walksOutside: reading.walksOutside }
			: {}),
		jobs: [
			...jobs.filter((job) => job.started !== undefined),
			...waiting,
			...jobs.filter((job) => job.started === undefined && job.planning),
		].map((job) => {
			const shell = shellOf(job.id);
			const slice =
				job.started !== undefined && shell !== undefined
					? processes.cgroupOf(shell)
					: undefined;
			const name =
				(slice !== undefined
					? workNameIn(processes.commandsIn?.(slice) ?? [])
					: undefined) ?? workNameIn([job.what]);
			const lastRanS = ranSAfter(job.what, outcomes);
			const cores = coresOf(job, reading.cores);
			const waitingOn =
				job.started === undefined ? reasons.get(job.id) : undefined;
			return {
				id: job.id,
				class: CLASS_OF[job.kind],
				kind: job.kind,
				state: job.started !== undefined ? "running" : "waiting",
				owner: job.owner,
				what: job.what,
				memoryGib: needsGibOf(job),
				...(cores !== undefined ? { cores } : {}),
				...(job.kind === "world-walk"
					? { pushClass: pushClassOfJob(job) }
					: {}),
				since: job.started ?? job.since,
				...(job.started === undefined && !job.planning
					? { place: waiting.indexOf(job) + 1 }
					: {}),
				...(job.started === undefined && awaited.has(job.owner.session)
					? { awaited: true as const }
					: {}),
				...(slice !== undefined ? { slice } : {}),
				...(job.inGateLine ? { inGateLine: true as const } : {}),
				...(job.capped ? { capped: true as const } : {}),
				...(job.quick ? { quick: true as const } : {}),
				...(job.quest !== undefined ? { quest: job.quest } : {}),
				...(job.quest !== undefined && first.has(job.quest)
					? { first: true as const }
					: {}),
				...(name !== undefined ? { name } : {}),
				...(lastRanS !== undefined ? { lastRanS } : {}),
				...(waitingOn !== undefined ? { waitingOn } : {}),
				...(job.started === undefined && job.late !== undefined
					? { overdue: true as const, late: job.late }
					: {}),
			};
		}),
		wasted,
	};
}
