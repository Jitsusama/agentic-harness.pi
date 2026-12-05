/**
 * Where the machine's queue is kept: one folder in the account's
 * runtime directory (`$XDG_RUNTIME_DIR/jobs`), shared by every pi
 * session and read by the launcher.
 *
 * - `<id>.job`: a job, written by the session that asked for it.
 * - `<id>.pid`: the pid of the shell waiting to run it, written by the
 *   shell itself, so the job ends when that shell does, however it
 *   ends: finished, stopped or killed.
 * - `<id>.turn`: its turn, given by whichever session kept the queue
 *   last. It holds the cgroup the shell moves into before it runs the
 *   work, or nothing to stay where it is.
 * - `queue.json`: the whole queue as one record, for the launcher and
 *   the mesh. Each write replaces it whole, so a watch on the folder
 *   hears every change, and it carries a heartbeat in epoch seconds, so
 *   a reader can tell a queue nobody keeps any more.
 * - `<id>.capped`: given beside a VM check, so the shell runs the work
 *   with the Nix settings it holds, first in `NIX_USER_CONF_FILES`: a
 *   quick job's {@link QUICK_NIX}, or else bounds.ts's `CAPPED_NIX`, which
 *   `capped.conf` holds too for a shell an older harness started.
 * - `<id>.began`: written by its shell as the work begins, after the
 *   wait, so its time limit can start there (clock.ts).
 * - `<id>.end`: its shell's exit status, written as the shell exits,
 *   which goes with the job into the outcome file when it is given up.
 * - `<id>.late`: one line its waiting shell prints once, written once a
 *   keep finds the job still waiting past when it was due (late.ts).
 * - `room`: the room left, as words ("2 VM tests and 8 builds more"),
 *   or nothing, written with queue.json, which a shell says when its
 *   work ends.
 *
 * Where the machine names a file in `PI_QUEUE_RECORD_COPY`, each
 * queue.json written is written there too, whole: a machine whose node
 * runs as another account, as a room made in the cloud, reads the
 * record from a folder that account may read, which the runtime
 * directory isn't.
 *
 * Keeping the queue is done under a lock any session may take, so two
 * sessions never give one turn twice. A lock older than a few seconds
 * belongs to a session that died holding it, and is taken over.
 */

import {
	mkdirSync,
	readdirSync,
	readFileSync,
	rmdirSync,
	rmSync,
	statSync,
} from "node:fs";
import { join } from "node:path";
import { removeTree } from "../files/remove-tree.ts";
import { runtimeDir } from "../paths.ts";
import { clearWriting, writeWhole } from "../write-whole.ts";
import { awaitedNow, NOBODY } from "./awaited.ts";
import { cutAtOf, cutOffAt } from "./boot-cut.ts";
import {
	answerable,
	answeringFetch,
	placeFetchedGit,
	worldGit,
} from "./fetched.ts";
import { type GateLine, linedUp } from "./gate-line.ts";
import type { Late } from "./job.ts";
import { mayKeep } from "./keeper.ts";
import { keptOutcomes } from "./kept-outcomes.ts";
import { lateNow, lateSaid } from "./late.ts";
import { judgeWaits } from "./next-turn.ts";
import {
	besideNow,
	capFor,
	kindAfter,
	mostBeside,
	NOTHING_BESIDE,
	peakGibAfter,
	quickAfter,
	ranSAfter,
	vmsFor,
	waitNoted,
} from "./outcome.ts";
import { withPlan } from "./plan.ts";
import {
	GREW_BYTES,
	isVm,
	type Job,
	type Kind,
	nextTurn,
	QUICK_NIX,
	RULES,
	RULES_VERSION,
	type Rules,
	roomSaid,
	type WaitReason,
} from "./queue.ts";
import { type QueueRecord, queueRecord, shapeOf } from "./queue-record.ts";
import { type BuildSeen, isVmCommand, type Reading } from "./room.ts";

export type { QueueRecord } from "./queue-record.ts";

/** How long a shell has to say its pid before its job is given up. */
export const PID_MS = 30_000;

/** How old a lock is before it is taken as left by a session that died. */
const STALE_LOCK_MS = 10_000;

/**
 * The folder inside the queue's that holds its lock. Every waiting
 * session takes the lock each time it keeps, and taken in the queue's
 * own folder it made 812 create and delete events there in 30 s on
 * 31 October, each waking the desktop's shell, which watches that
 * folder for queue.json. A watch isn't recursive, so one on the queue's
 * folder hears nothing made inside this one.
 */
export const LOCK_FOLDER = "locks";

/** The variable naming where a copy of queue.json is written, if anywhere. */
export const RECORD_COPY_VARIABLE = "PI_QUEUE_RECORD_COPY";

/** Where the machine says a copy of queue.json is written; none unless it names one. */
function recordCopy(): string | undefined {
	return process.env[RECORD_COPY_VARIABLE] || undefined;
}

/** How often queue.json is written when nothing in it changes. */
export const HEARTBEAT_MS = 30_000;

/**
 * How long a keep stands for a folder nothing has come into or gone
 * from since. Every session asks every two seconds, and each took the
 * lock in turn: on 5 November, with 100 sessions, the lock was held 96%
 * of the time, by 2.4 keeps a second of a median 311 ms each, every one
 * blocking some session's own thread. A dead owner or memory come free
 * still shows within this long.
 */
export const KEPT_FOR_MS = 2_000;

/**
 * What the last keep saw and when, in the lock's folder, which the
 * desktop's watch on the queue's folder doesn't hear.
 */
const KEPT_FILE = "kept.json";

/** What the keeper writes in the queue's folder itself. */
const KEEPERS_OWN: ReadonlySet<string> = new Set([
	"queue.json",
	"room",
	"rules.json",
	"capped.conf",
	"fetched",
	LOCK_FOLDER,
]);

/**
 * The folder's files as a keep sees them: what jobs and their askers
 * made, not what the keeper wrote or a write still being staged.
 */
function seenIn(dir: string): string {
	return names(dir)
		.filter((name) => !KEEPERS_OWN.has(name) && !name.startsWith("."))
		.sort()
		.join("\n");
}

/** How long queue.json goes unwritten before nobody keeps the queue. */
export const UNKEPT_MS = 120_000;

/**
 * The file in the queue folder listing the quests whose work goes first,
 * as quest ids, written by quest-workflow from `queue: first` in their
 * front matter.
 */
export const QUEUE_FIRST_FILE = "first.json";

/** The quests whose work goes first, as the queue folder holds them. */
export function questsFirstIn(dir: string): ReadonlySet<string> {
	const ids = parsed<unknown>(join(dir, QUEUE_FIRST_FILE));
	return Array.isArray(ids)
		? new Set(ids.filter((id): id is string => typeof id === "string"))
		: NOBODY;
}

/** The machine's queue folder, in the account's runtime directory. */
export function machineQueueDir(
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	// A Mac's is the folder AGENTS_RUNTIME_DIR names, else its account's
	// cache folder, where its node looks too.
	const runtime = runtimeDir(env);
	return runtime ? join(runtime, "jobs") : undefined;
}

/**
 * The queue's lock folder, where every session on the machine keeps
 * what it shares beside the locks, such as a Mac's swap history: the
 * queue and a council's start read the one folder.
 */
export function machineLockDir(
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	const queue = machineQueueDir(env);
	return queue === undefined ? undefined : join(queue, LOCK_FOLDER);
}

/** Whether some session keeps the queue at `dir`, by queue.json's age. */
export function isKept(dir: string, now: number = Date.now()): boolean {
	try {
		return now - statSync(join(dir, "queue.json")).mtimeMs < UNKEPT_MS;
	} catch {
		return false;
	}
}

/**
 * The queue as queue.json last said it, while some session keeps it:
 * nothing once nobody has written it for {@link UNKEPT_MS}, since a
 * record nobody keeps says what ran before, not what runs now.
 */
export function readQueue(
	dir: string,
	now: number = Date.now(),
): QueueRecord | undefined {
	if (!isKept(dir, now)) return undefined;
	const record = parsed<QueueRecord>(join(dir, "queue.json"));
	return record?.v === 1 && Array.isArray(record.jobs) ? record : undefined;
}

/** What keeping the queue reads the processes through. */
export interface Processes {
	isRunning(pid: number): boolean;
	/**
	 * The token the machine minted as it last started, which a job asked
	 * in that boot carries, for setting aside a job asked before it. A
	 * token rather than a time, since a stepped clock moves a boot worked
	 * out from uptime past jobs still running. A reader that can't say
	 * leaves it out, or answers nothing while it can't; a stamped job then
	 * waits for a token, judged meanwhile by its shell's pid, and only an
	 * unstamped one is set aside by {@link bootedAt}, with
	 * boot-cut.ts's `UNSTAMPED_BOOT_SLACK_MS` of room.
	 */
	bootToken?(): string | undefined;
	/**
	 * When the machine last started, in epoch milliseconds, as the end a
	 * job the boot cut off is remembered with, and what tells a boot for a
	 * job with no token to tell it by. A clock that stepped can misdate the
	 * one, and the other has boot-cut.ts's `UNSTAMPED_BOOT_SLACK_MS` of room.
	 */
	bootedAt?(): number;
	cgroupOf(pid: number): string | undefined;
	/**
	 * The most memory a cgroup has held, in bytes, while it holds only
	 * `shell` and what `shell` started, or nothing when it holds more or
	 * can't be read. A reader that never can leaves it out.
	 */
	ownedPeakOf?(cgroup: string, shell: number): number | undefined;
	/**
	 * The command line of each process in a cgroup, for naming what a job
	 * runs now. A reader that can't leaves it out, and the name then comes
	 * from what the job was asked with.
	 */
	commandsIn?(cgroup: string): readonly string[];
	/**
	 * World's push gate's line of walks (gate-line.ts), or nothing where
	 * it keeps none here. A reader that never can leaves it out, with
	 * `startedBy`, and every walk then holds its place.
	 */
	gateLine?(): GateLine | undefined;
	/** Whether `pid` is `shell` or a process `shell` started. */
	startedBy?(pid: number, shell: number): boolean;
}

/** The machine's queue folder. */
export interface QueueFolder {
	readonly dir: string;
	/** Asks for a turn for this job. */
	ask(job: Job): void;
	/** Whether the job has its turn. */
	hasTurn(id: string): boolean;
	/** Whether any job is waiting or running. */
	hasJobs(): boolean;
	/**
	 * The kind work read as `kind` waits as, by what its last run's Nix
	 * builds ran (outcome.ts's `kindAfter`).
	 */
	kindFor(kind: Kind, what: string): Kind;
	/**
	 * Whether work of `kind` takes seconds, by its last run or what it
	 * builds (outcome.ts's `quickAfter`).
	 */
	quickFor(kind: Kind, what: string): boolean;
	/**
	 * The memory work held the last time it ran, in GiB, or nothing for
	 * work not yet seen (outcome.ts's `peakGibAfter`).
	 */
	peakFor(what: string): number | undefined;
	/**
	 * How long work took the last time it ran, in seconds, or nothing for
	 * work not yet seen (outcome.ts's `ranSAfter`).
	 */
	ranFor(what: string): number | undefined;
	/** Whether queue.json is older than its heartbeat allows. */
	isDue(now: number): boolean;
	/**
	 * Whether a keep within {@link KEPT_FOR_MS} saw the folder's files as
	 * they are now, so keeping it again would give out nothing new.
	 */
	keptFresh(now: number): boolean;
	/**
	 * Gives up what has ended, starts the next job that fits, and writes
	 * queue.json when it changed or its heartbeat is due. Nothing when
	 * another session is keeping it at this moment. Given as a function,
	 * the machine is read only once this session keeps it: a reading
	 * walks every process, and every session keeps every two seconds.
	 */
	keep(
		reading: Reading | (() => Reading),
		now: number,
		cgroupFor: (job: Job) => string | undefined,
	): void;
	/**
	 * Once every outcome a keep has taken down is in the outcome file,
	 * which is written off pi's main thread.
	 */
	outcomesKept(): Promise<void>;
}

/** Every file a job has in the folder, by its ending. */
const JOB_FILES: readonly string[] = [
	"job",
	"pid",
	"turn",
	"began",
	"capped",
	"end",
	"late",
	"plan",
	"plan.planning",
	"fetched",
	"main-before",
	"main-after",
];

/** How old a job's file without its .job must be to count as left over. */
const LEFTOVER_MS = 60_000;

/**
 * The machine's queue kept in `dir`: jobs asked, turns given and the
 * queue.json beside them, reading the processes through `processes`,
 * the rules from `rules`, and job outcomes from and into the file at
 * `outcomes`. Each queue.json written is written to `copy` too, where
 * the machine names one.
 */
export function queueFolder(
	dir: string,
	processes: Processes,
	rules: () => Rules = () => RULES,
	outcomes?: string,
	version: number = RULES_VERSION,
	world: string = worldGit(),
	copy: string | undefined = recordCopy(),
): QueueFolder {
	const path = (id: string, ending: string) => join(dir, `${id}.${ending}`);
	const ensure = () => mkdirSync(dir, { recursive: true });

	const jobs = (): Job[] =>
		names(dir)
			.filter((name) => name.endsWith(".job"))
			.flatMap((name) => {
				const job = parsed<Job>(join(dir, name));
				return job && typeof job.id === "string" ? [job] : [];
			});

	const shellOf = (id: string): number | undefined => {
		const pid = Number(text(path(id, "pid")).trim());
		return Number.isInteger(pid) && pid > 0 ? pid : undefined;
	};

	const endings = keptOutcomes(outcomes, path);
	const recorded = () => endings.recorded();

	const drop = (id: string) => {
		for (const ending of JOB_FILES) rmSync(path(id, ending), { force: true });
	};

	/**
	 * Clears what jobs left once their .job is gone. A session on older
	 * code drops a job without the files it does not know, which left a
	 * `.began` for every job it ended. A job's .job is written before its
	 * shell is handed the command, so anything else of a job without one
	 * is left over; a minute's grace covers a clock that disagrees.
	 */
	const sweep = (now: number) => {
		const all = names(dir);
		const asked = new Set(
			all
				.filter((name) => name.endsWith(".job"))
				.map((name) => name.slice(0, -4)),
		);
		for (const name of all) {
			const dot = name.lastIndexOf(".");
			const ending = name.slice(dot + 1);
			if (dot <= 0 || ending === "job" || !JOB_FILES.includes(ending)) continue;
			if (asked.has(name.slice(0, dot))) continue;
			try {
				const file = join(dir, name);
				if (now - statSync(file).mtimeMs >= LEFTOVER_MS)
					rmSync(file, { force: true });
			} catch {
				// Gone as it was looked at.
			}
		}
		clearWriting(dir, now - LEFTOVER_MS);
	};

	const ended = (job: Job, now: number) => {
		// Asked in an earlier boot, it has ended, whatever its pid names now:
		// a Mac's queue folder is its cache folder, which outlasts a reboot,
		// and a pid comes back as another process after one.
		if (cutOffAt(job, now, processes) !== undefined) return true;
		const shell = shellOf(job.id);
		if (shell !== undefined) return !processes.isRunning(shell);
		return (
			now - Date.parse(job.since) > PID_MS ||
			!processes.isRunning(job.owner.pid)
		);
	};

	/**
	 * Gives every fetch of World's main waiting its turn at once, past the
	 * walks, when a fetch of main has just moved `origin/main`: its shell
	 * then finds fetched-git.mjs first on its PATH (fetched.ts). The jobs,
	 * with those turns given.
	 */
	const answer = (standing: Job[], now: number): Job[] => {
		const waiting = answerable(standing);
		if (waiting.length === 0) return standing;
		const by = answeringFetch(recorded(), now);
		if (!by || !placeFetchedGit(dir, world)) return standing;
		const started = new Date(now).toISOString();
		const given = new Set(waiting.map((job) => job.id));
		return standing.map((job) => {
			if (!given.has(job.id)) return job;
			const turn: Job = { ...job, started, answered: true };
			replace(path(job.id, "job"), `${JSON.stringify(turn)}\n`);
			replace(path(job.id, "fetched"), `${by.id}\n`);
			replace(path(job.id, "turn"), "");
			return turn;
		});
	};

	const locked = (now: number, work: () => void) => {
		const lock = join(dir, LOCK_FOLDER, "queue");
		try {
			mkdirSync(join(dir, LOCK_FOLDER), { recursive: true });
			mkdirSync(lock);
		} catch {
			let age = 0;
			try {
				age = now - statSync(lock).mtimeMs;
			} catch {
				// Gone as it was looked at: the next keep takes it.
			}
			if (age < STALE_LOCK_MS) return;
			try {
				rmdirSync(lock);
				mkdirSync(lock);
			} catch {
				return;
			}
		}
		try {
			work();
		} finally {
			removeTree(lock);
		}
	};

	/**
	 * The Nix builds a running job asked for: those whose asker runs in
	 * its shell's cgroup, as the shell's own `nix` does.
	 */
	const buildsOf = (job: Job, reading: Reading): readonly BuildSeen[] => {
		const shell = shellOf(job.id);
		const own = shell !== undefined ? processes.cgroupOf(shell) : undefined;
		if (own === undefined) return [];
		return (reading.builds ?? []).filter((build) => build.asker === own);
	};

	/**
	 * The most memory a running job's own scope has held, if readable and
	 * its own: a shell still in the cgroup every job is born in reads as
	 * nothing, rather than as every job's peak.
	 */
	const ownPeakOf = (job: Job): number | undefined => {
		const shell = shellOf(job.id);
		const own = shell !== undefined ? processes.cgroupOf(shell) : undefined;
		return own !== undefined && shell !== undefined
			? processes.ownedPeakOf?.(own, shell)
			: undefined;
	};

	/**
	 * Whether a running VM job runs a VM of its own now: a build with
	 * deadlines it asked for, or a qemu in its shell's cgroup, as a VM
	 * test run from its driver has.
	 */
	const runsVm = (job: Job, builds: readonly BuildSeen[]): boolean => {
		if (builds.some((build) => build.timed)) return true;
		const shell = shellOf(job.id);
		const own = shell !== undefined ? processes.cgroupOf(shell) : undefined;
		if (own === undefined) return false;
		return (processes.commandsIn?.(own) ?? []).some(isVmCommand);
	};

	/**
	 * Notes in each running job the most that ran beside it, whether its
	 * builds ran a check with deadlines, when a VM job's own VM was first
	 * seen, and the most memory its builds and its own commands held,
	 * writing its file only when that changed, so a steady queue writes
	 * nothing.
	 */
	const noteBeside = (
		standing: Job[],
		reading: Reading,
		now: number,
	): Job[] => {
		const running = standing.filter((job) => job.started !== undefined);
		return standing.map((job) => {
			if (job.started === undefined) return job;
			const seen = job.beside ?? NOTHING_BESIDE;
			const most = mostBeside(seen, besideNow(job, running, reading));
			const builds = buildsOf(job, reading);
			const held = builds.reduce((sum, build) => sum + build.memoryPeak, 0);
			const peak = Math.max(job.buildsPeakBytes ?? 0, held);
			const ranTimed = job.ranTimed || builds.some((build) => build.timed);
			const vmSince =
				job.vmSince ??
				(isVm(job) && runsVm(job, builds)
					? new Date(now).toISOString()
					: undefined);
			const ownNow = ownPeakOf(job);
			const own =
				ownNow === undefined
					? job.ownedPeakBytes
					: Math.max(job.ownedPeakBytes ?? 0, ownNow);
			// Memory still growing holds the next VM back (bounds.ts's
			// vmSettling); a creep under a step is no growth.
			const total = peak + (own ?? 0);
			const grew = total - (job.grewTo ?? 0) >= GREW_BYTES;
			const noted: Job = {
				...job,
				...(grew ? { grewAt: new Date(now).toISOString(), grewTo: total } : {}),
				beside: most,
				...(ranTimed ? { ranTimed: true } : {}),
				...(vmSince !== undefined ? { vmSince } : {}),
				...(peak > 0 ? { buildsPeakBytes: peak } : {}),
				...(own !== undefined ? { ownedPeakBytes: own } : {}),
			};
			if (JSON.stringify(noted) === JSON.stringify(job)) return job;
			replace(path(job.id, "job"), `${JSON.stringify(noted)}\n`);
			return noted;
		});
	};

	/**
	 * Notes in each waiting job why it waits, as `reasons` judge it,
	 * writing its file only when the reason changed, so its outcome can say
	 * what held it and a steady queue writes nothing.
	 */
	const noteWaits = (
		queue: Job[],
		reasons: ReadonlyMap<string, WaitReason>,
		now: number,
	): Job[] =>
		queue.map((job) => {
			const reason = reasons.get(job.id);
			if (job.started !== undefined || reason === undefined) return job;
			const noted = waitNoted(job, reason, now);
			if (noted !== job) {
				replace(path(job.id, "job"), `${JSON.stringify(noted)}\n`);
			}
			return noted;
		});

	/** Marks each job late that only now is, telling its waiter once. */
	const noteLate = (queue: Job[], late: ReadonlyMap<string, Late>): Job[] =>
		queue.map((job) => {
			const found = late.get(job.id);
			if (found === undefined) return job;
			const marked = { ...job, late: found };
			// Said before it is marked, so a line that can't be written leaves
			// it unmarked, found again and said at the next keep, rather than
			// marked and never said; and so the turns this keep gives never
			// wait on a note.
			try {
				replace(path(job.id, "late"), `${lateSaid(marked, found)}\n`);
			} catch {
				return job;
			}
			replace(path(job.id, "job"), `${JSON.stringify(marked)}\n`);
			return marked;
		});

	/** A planning job as its plan leaves it, kept once that changed it. */
	const planned = (job: Job, now: number): Job => {
		if (!job.planning) return job;
		const after = withPlan(job, text(path(job.id, "plan")), now);
		if (after !== job)
			replace(path(job.id, "job"), `${JSON.stringify(after)}\n`);
		return after;
	};

	return {
		dir,

		ask(job) {
			ensure();
			const boot = processes.bootToken?.();
			const asked = boot === undefined ? job : { ...job, boot };
			replace(path(job.id, "job"), `${JSON.stringify(asked)}\n`);
		},

		hasTurn(id) {
			try {
				statSync(path(id, "turn"));
				return true;
			} catch {
				return false;
			}
		},

		hasJobs() {
			return names(dir).some((name) => name.endsWith(".job"));
		},

		kindFor(kind, what) {
			return kindAfter(kind, what, recorded());
		},

		quickFor(kind, what) {
			return quickAfter(kind, what, recorded());
		},

		peakFor(what) {
			return peakGibAfter(what, recorded());
		},

		ranFor(what) {
			return ranSAfter(what, recorded());
		},

		isDue(now) {
			try {
				return now - statSync(join(dir, "queue.json")).mtimeMs >= HEARTBEAT_MS;
			} catch {
				return true;
			}
		},

		keptFresh(now) {
			const kept = parsed<{ at?: unknown; seen?: unknown }>(
				join(dir, LOCK_FOLDER, KEPT_FILE),
			);
			return (
				typeof kept?.at === "number" &&
				now - kept.at < KEPT_FOR_MS &&
				kept.seen === seenIn(dir)
			);
		},

		async outcomesKept() {
			await endings.written();
		},

		keep(read, now, cgroupFor) {
			ensure();
			locked(now, () => {
				// A session on older rules leaves turns to a newer one.
				if (!mayKeep(dir, version, now)) return;
				const seen = typeof read === "function" ? read() : read;
				const standing = noteBeside(
					jobs()
						.filter((job) => {
							if (!ended(job, now)) return true;
							// A job the boot cut off ended then, not when it was seen.
							endings.remember(job, now, cutAtOf(job, now, processes));
							drop(job.id);
							return false;
						})
						.map((job) => planned(job, now)),
					seen,
					now,
				);
				sweep(now);
				const awaited = standing.some((job) => job.started === undefined)
					? awaitedNow()
					: NOBODY;
				const given = rules();
				const ruled = {
					...given,
					mostVms: given.mostVms ?? vmsFor(recorded(), now),
				};
				const first = questsFirstIn(dir);
				const { jobs: answered, room: reading } = linedUp(
					answer(standing, now),
					seen,
					{ ...processes, shellOf },
				);
				const next = nextTurn(answered, reading, now, ruled, awaited, first);
				const turned = next
					? answered.map((job) =>
							job.id === next.id
								? { ...next, started: new Date(now).toISOString() }
								: job,
						)
					: answered;
				const judged = judgeWaits(turned, reading, now, ruled, awaited, first);
				const waits = noteWaits(turned, judged.reasons, now);
				const late = lateNow(waits, judged, reading, now, awaited, first);
				const queue = noteLate(waits, late);
				if (next) {
					const turn = queue.find((job) => job.id === next.id) as Job;
					replace(path(next.id, "job"), `${JSON.stringify(turn)}\n`);
					if (turn.capped) {
						const settings = ({
							maxJobs,
							cores,
						}: {
							readonly maxJobs: number;
							readonly cores: number;
						}) => `max-jobs = ${maxJobs}\ncores = ${cores}\n`;
						const cap = capFor(recorded(), now);
						replace(join(dir, "capped.conf"), settings(cap));
						replace(
							path(next.id, "capped"),
							settings(turn.quick ? QUICK_NIX : cap),
						);
					}
					replace(path(next.id, "turn"), cgroupFor(turn) ?? "");
				}
				const before = parsed<QueueRecord>(join(dir, "queue.json"));
				const record = queueRecord(
					queue,
					reading,
					now,
					before,
					processes,
					shellOf,
					ruled,
					awaited,
					first,
					recorded(),
				);
				// One with no heartbeat isn't a record this wrote, so it's due.
				const due =
					typeof before?.heartbeat !== "number" ||
					now - before.heartbeat * 1000 >= HEARTBEAT_MS;
				if (due || shapeOf(record) !== shapeOf(before)) {
					replace(join(dir, "room"), roomSaid(record.room));
					const said = `${JSON.stringify(record)}\n`;
					replace(join(dir, "queue.json"), said);
					if (copy) copied(copy, said);
				}
				replace(
					join(dir, LOCK_FOLDER, KEPT_FILE),
					`${JSON.stringify({ at: now, seen: seenIn(dir) })}\n`,
				);
			});
		},
	};
}

/**
 * Replaces a file whole, so a reader never sees half of it, staged out
 * of the folder the shell watches.
 */
function replace(file: string, content: string): void {
	writeWhole(file, content);
}

/**
 * Writes the record's copy whole. One that can't be written is left as
 * it was: its reader takes a record gone stale as nobody keeping the
 * queue, and the queue's own turns never wait on another account's
 * folder.
 */
function copied(file: string, content: string): void {
	try {
		writeWhole(file, content);
	} catch {
		// Left as it was, which its reader reads as a queue nobody keeps.
	}
}

function parsed<T>(file: string): T | undefined {
	try {
		return JSON.parse(readFileSync(file, "utf8")) as T;
	} catch {
		return undefined;
	}
}

function text(file: string): string {
	try {
		return readFileSync(file, "utf8");
	} catch {
		return "";
	}
}

function names(dir: string): string[] {
	try {
		return readdirSync(dir);
	} catch {
		return [];
	}
}
