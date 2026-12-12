/**
 * The queue's words: a job as its file holds it, the machine's room as a
 * keep reads it, the rules a keep goes by, and why a job waits.
 */

import type { Kind, Walk } from "./needs.ts";
import type { Beside } from "./outcome.ts";
import type { PushClass } from "./push-class.ts";

/** One piece of heavy work, waiting for its turn or running. */
export interface Job {
	readonly id: string;
	readonly kind: Kind;
	/** The step that does the heavy work, as one line. */
	readonly what: string;
	/**
	 * The memory it was judged to need as it asked, in GiB, from its whole
	 * step: `what` is cut short, and a long flake reference such as
	 * `git+file://$PWD?rev=<commit>` once cut off the `#checks` that said a
	 * job evaluates every check, holding it to a build's 4.
	 */
	readonly needsGib?: number;
	/**
	 * How long the same work took the last time it ran, in seconds, as it
	 * asked (outcome.ts's `ranSAfter`): when the memory it holds is due
	 * back once it runs, and whether it would still run by then while it
	 * waits (see next-turn.ts's `lineKept`). Nothing for work not yet
	 * seen.
	 */
	readonly lastRanS?: number;
	/** The pi session that started it, and pi's pid. */
	readonly owner: { readonly session: string; readonly pid: number };
	/** When it asked for its turn. */
	readonly since: string;
	/**
	 * When its turn is due to start by, in epoch milliseconds: as its
	 * command gave it through due-to-start.ts's `DUE_TO_START_VARIABLE`, or
	 * its kind's bound past `since`. A job an older harness asked for
	 * carries none, and is due by that bound (due-to-start.ts's `dueBy`).
	 */
	readonly dueToStart?: number;
	/**
	 * The cores its command said its heavy steps will use at a time,
	 * through `PI_HEAVY_CORES` (cores-said.ts); none for a command that
	 * said none. It changes nothing about its turn: the record sums it for a
	 * reader packing machines ({@link coresOf}).
	 */
	readonly cores?: number;
	/**
	 * Where it stood when a keep first found it past {@link dueToStart}
	 * with no turn yet, noted once, as its waiter was told (late.ts).
	 */
	readonly late?: Late;
	/**
	 * The token of the boot it was asked in, where the machine mints one,
	 * so a queue folder that outlasts a reboot sets it aside after one.
	 */
	readonly boot?: string;
	/** When it was given its turn, once it has one. */
	readonly started?: string;
	/** What a walk of World's objects does, read from its whole command. */
	readonly walk?: Walk;
	/**
	 * The class a walk of World's objects gave World's push gate, as
	 * push-class.ts's `pushClassOf` reads it from its command and the
	 * environment its shell runs with: walks wait among themselves by it,
	 * 0 first (next-turn.ts's `waitingInOrder`). A walk an older harness
	 * asked for carries none, and waits as 2.
	 */
	readonly pushClass?: PushClass;
	/**
	 * It sends its whole run to a builder elsewhere, as a committed
	 * changed-checks or a `nix-offload there --here-when-idle` does
	 * (send.ts's `sendsWholeRun`), so this machine's
	 * CPU holds it not.
	 */
	readonly sent?: true;
	/**
	 * Its fetch of World's main was answered by one that had just made it
	 * (fetched.ts): given its turn past the walks at once, it walks nothing.
	 */
	readonly answered?: true;
	/** Given its turn beside a VM check, with its Nix builds capped. */
	readonly capped?: boolean;
	/**
	 * Whether its shell caps its builds when told to. A shell an older
	 * harness started waits without reading the cap, so its build beside a
	 * VM check would run on every core; it waits for the check instead.
	 */
	readonly cappable?: boolean;
	/** The most that ran beside it at once, while it runs. */
	readonly beside?: Beside;
	/**
	 * A Nix build it asked for ran a VM or another check with deadlines,
	 * seen while it runs, so the next time it is asked for it waits as one.
	 */
	readonly ranTimed?: true;
	/**
	 * The most memory its Nix builds held at once, in bytes: up to, since
	 * it adds each build's own peak, and those need not have met.
	 */
	readonly buildsPeakBytes?: number;
	/**
	 * The most memory its own commands held, in bytes, from its shell's
	 * scope: the `nix` client's evaluation, cargo, or a VM test run from
	 * its driver, none of which is a Nix build's. Read only while that
	 * scope holds nothing but its shell's work (room.ts's
	 * `ownedMemoryPeakOf`); `ownPeakBytes`, which an older harness wrote,
	 * could hold a scope every job shared, so nothing reads it.
	 */
	readonly ownedPeakBytes?: number;
	/**
	 * A build its last run, or failing one what it builds, says takes
	 * seconds (outcome.ts's `quickAfter`): it goes ahead of other bulk
	 * work, past a job held back, and has a turn of its own beside a VM
	 * check, at bounds.ts's `QUICK_NIX`.
	 */
	readonly quick?: true;
	/**
	 * Set on a running walk of World's objects, as the queue last read,
	 * while its walk waits for World's push gate's own turn, mapping no
	 * packs, so it holds no walk's place (gate-line.ts).
	 */
	readonly inGateLine?: true;
	/**
	 * The quest its session had loaded as it asked, from the `PI_QUEST`
	 * its commands carry, so a quest marked `queue: first` goes ahead.
	 */
	readonly quest?: string;
	/**
	 * Its shell is asking Nix what it will build (plan.ts), so it has no
	 * place in line until the plan is read or plan.ts's `PLAN_MS` passes.
	 */
	readonly planning?: true;
	/** What its plan made it, or that the plan said nothing. */
	readonly planned?: "vm-check" | "build" | "failed";
	/** Why its plan said nothing, when it didn't. */
	readonly planFailed?: string;
	/**
	 * Why it waits now, as next-turn.ts's `waitReasons` last judged it,
	 * and since when: its time asking, for the first. Kept once its turn
	 * comes, so its outcome closes the stretch there.
	 */
	readonly waitingSince?: {
		readonly reason: WaitReason;
		readonly at: string;
	};
	/** How long it waited on each reason before its current one, in ms. */
	readonly waitedOnMs?: WaitedOn;
	/**
	 * When a VM of its own was first seen running: a build with deadlines
	 * it asked Nix for, or a qemu in its own cgroup. A VM job holds a VM
	 * slot from its turn, so the time before this is a slot held while it
	 * only built.
	 */
	readonly vmSince?: string;
	/**
	 * When the memory its builds and its own commands held last rose by
	 * bounds.ts's `GREW_BYTES` or more, and to how much, in bytes.
	 */
	readonly grewAt?: string;
	readonly grewTo?: number;
}

/**
 * A job found waiting past when it was due to start: when it was found,
 * its place in line then, once it had one, why it waited, and what held
 * it, in plain words, as its waiter was told.
 */
export interface Late {
	readonly at: string;
	readonly place?: number;
	readonly reason: WaitReason;
	readonly heldBy: string;
}

/** Time spent waiting on each reason, those it never waited on left out. */
export type WaitedOn = Readonly<Partial<Record<WaitReason, number>>>;

/** What the machine has left, as the queue reads it. */
export interface Room {
	/** Memory available past the floors, in GiB. */
	readonly availableGib: number;
	/** Memory pressure, avg10, in percent. */
	readonly memoryPressure: number;
	/**
	 * The share of the last minute every task stalled on memory (`full
	 * avg60`), in percent, which the walks of World's objects are held to.
	 * It is the machine's figure rather than the felt one: a job pressing
	 * on its own `memory.high` stalls itself, which `full` counts only
	 * when every other task stalls too, while walks evict one another's
	 * page cache across the machine. A pressure file that can't be read,
	 * or has no `full` line, reads as 0, which leaves walks at
	 * `WALKS_AT_ONCE`, as the other pressures fail open. Left out only by
	 * records older than it and Rooms built by hand.
	 */
	readonly memoryFullMinute?: number;
	/**
	 * World's push gate's turns held by a walk no running job started, as
	 * a terminal's own git, each counted among the walks running
	 * (gate-line.ts). Left out where the gate keeps no line here.
	 */
	readonly walksOutside?: number;
	/**
	 * When World's push gate last gave its turn, in epoch milliseconds:
	 * the newest live held ticket's rename (gate-line.ts). Its walk maps
	 * its packs from then, whenever the job behind it started. Left out
	 * where the gate keeps no line here or no turn is held.
	 */
	readonly gateTurnSince?: number;
	/** VMs running on the machine, queued or not. */
	readonly vms: number;
	/**
	 * The Nix builds the daemon runs on this machine itself, queued or
	 * not, where they are read: a build sent to a builder elsewhere runs
	 * in no cgroup here. room.ts's `Reading` says what each one is.
	 */
	readonly builds?: readonly unknown[];
	/** CPU pressure, avg10, in percent. */
	readonly cpuPressure: number;
	/**
	 * CPU pressure, avg60, in percent, which a build's hold reads beside
	 * avg10 so a dip of a few seconds doesn't let builds in. Nothing where
	 * it isn't read.
	 */
	readonly cpuPressureMinute?: number;
	/** IO pressure, the greater of avg10 and avg60, in percent, where read. */
	readonly ioPressure?: number;
	/**
	 * Memory pressure, avg10, in percent, the most any memory floor's
	 * programs feel: the person's own, as app.slice holds them. Nothing
	 * where no floor is read.
	 */
	readonly floorsPressure?: number;
	/**
	 * Memory pressure as every task in a floor stalls (`full avg10`), in
	 * percent, the most any floor's programs feel, which World's walks
	 * are held to. Nothing where no floor is read.
	 */
	readonly floorsMemoryFull?: number;
	/**
	 * The kernel's MemAvailable, in GiB, before the floors' keep is taken
	 * off, which World's walks are held to as the desktop's switch is.
	 * Nothing where it isn't read, as on a Mac.
	 */
	readonly memAvailableGib?: number;
	/**
	 * CPU pressure, avg10, in percent, the most any memory floor's
	 * programs feel. Nothing where no floor is read.
	 */
	readonly floorsCpuPressure?: number;
	/** A builder elsewhere Nix sends work to, while one stands. */
	readonly offload?: Offload;
	/**
	 * Since when, in epoch milliseconds, a builder elsewhere has been
	 * being lent, while none stands yet.
	 */
	readonly lendingSince?: number;
	/**
	 * Set while `a-call-is-on --here` says the person is on a call on this
	 * machine, when no job but light work starts. Left out where no call
	 * is on, and where the probe isn't there or can't say, so a broken
	 * probe holds nothing.
	 */
	readonly onCall?: boolean;
}

/**
 * The room of the builders elsewhere that Nix may send this machine's
 * builds to, from its machines file: their slots for builds, and for VM
 * checks where they can run VMs. While one stands, the queue counts its
 * slots as room of this machine's own, so work waiting here goes there.
 * Without this, the queue held that work for the desktop's room alone,
 * and nothing reached the builder (5FWIUS, 29 October).
 *
 * The queue can't choose where a build runs: Nix's build hook takes a
 * free slot on a builder that matches first and otherwise builds here.
 * So no more is counted than the builder's own slots; past them, an
 * admitted build would land on this machine.
 */
export interface Offload {
	/** Slots free now for builds. */
	readonly builds: number;
	/** Of those, the slots free now on builders that run VMs. */
	readonly vms: number;
}

const VMS: ReadonlySet<Kind> = new Set(["vm-test", "vm-check"]);

/** Whether a job holds a VM. */
export function isVm(job: Pick<Job, "kind">): boolean {
	return VMS.has(job.kind);
}

/**
 * Whether a job takes the quick turn: a build marked quick whose shell
 * reads its own cap, which a shell an older harness started can't, or a
 * push of World marked quick, which it is when it leaves out its LFS
 * scan (see needs.ts's `PUSH_GIB`). A quick push waits for no other walk
 * to end, and while it runs it holds no walk's place: it maps no packs,
 * and walks are held to a count only because walks side by side evict
 * each other's (needs.ts's `WALKS_AT_ONCE`). On 28 November, with the
 * minute's full stall at 5 to 7 and so one walk at a time, quick pushes
 * held that place from 05:45Z to 06:31Z, each running 5 to 34 minutes
 * as it waited on World's push gate yet peaking at 0 to 6 MB, and a
 * fetch of two branches waited 3,704 s, the last 46 minutes behind them
 * alone, to run 4 s. A push that does add an LFS file, or that the
 * hooks can't spare its scan for any other reason, runs the scan under
 * this light booking, and now beside a walk too; none of about 30 that
 * night did. It can't be counted as a walk once it turns heavy, since
 * neither the queue nor the hook can know it in time (push-hooks.mjs's
 * `prePush` says why).
 */
export function isQuick(job: Job): boolean {
	if (job.quick !== true || job.cappable !== true) return false;
	return (
		job.kind === "build" || (job.kind === "world-walk" && job.walk === "push")
	);
}

/**
 * How the queue gives turns beyond memory, while the machine lacks the
 * timed slice.
 */
export interface Rules {
	/**
	 * Whether builds are held back while a VM check runs. The queue gates
	 * memory, not CPU, and a VM check is the daemon's, in build.slice, so
	 * a build started beside it shares its CPU: a kernel build beside a
	 * running camera subtest is what broke its timing. Holding every build
	 * cost more than it saved: at 13:47 on 22 October one check, on two
	 * thirds of one core, held five builds for up to 24 minutes while the
	 * CPU sat 72% idle. So bounds.ts's `BUILDS_BESIDE_VMS` build at a time
	 * starts beside one while CPU pressure is under its
	 * `MOST_CPU_PRESSURE_BESIDE_VMS` and the person's own programs don't
	 * stall on memory, and the rest wait. Pressure is read seconds late,
	 * and nothing slows a daemon build once it runs, so that build is
	 * capped as it starts (see bounds.ts's `CAPPED_NIX`).
	 *
	 * A VM check still starts beside builds, but not past one waiting for
	 * its turn, so a build waits only for the checks already running:
	 * skipping it instead let a stream of 15-minute checks hold a 1-minute
	 * build at place 5 for as long as they kept coming. Off once VM tests
	 * run timed, from their drivers.
	 */
	readonly buildsWaitForVmChecks: boolean;
	/** How many VMs run at once, when not bounds.ts's `MOST_VMS`. */
	readonly mostVms?: number;
}

/** A pressure limit the queue holds work back at, by what presses. */
export type Pressed = "memory" | "cpu";

export const RULES: Rules = { buildsWaitForVmChecks: true };

/**
 * Why a job waits: `memory`, the memory it needs isn't free; `vms`, the
 * VMs allowed at once are running; `walks`, the walks of World's objects
 * allowed at once are running; `behind`, a VM check runs and builds
 * beside one are at their limit; `order`, jobs ahead of it come first;
 * `planning`, its shell is asking Nix what it will build; `lending`, a
 * builder elsewhere is being lent and will take it; `busy`, the person's
 * programs wait on CPU, or a build waits for the machine's to fall;
 * `call`, the person is on a call here and it isn't light work.
 */
export type WaitReason =
	| "call"
	| "busy"
	| "memory"
	| "vms"
	| "walks"
	| "behind"
	| "order"
	| "planning"
	| "lending";

/** How many more VMs and builds could start now. */
export interface RoomLeft {
	readonly vms: number;
	readonly builds: number;
}

/**
 * The cores `job` said, as a machine of `cores` reads them: its own
 * {@link Job.cores} where that is a whole number from 1 to the
 * machine's, and nothing otherwise, since a job file is any harness's
 * to write and more than the machine has is no count a run uses here.
 */
export function coresOf(job: Job, cores: number): number | undefined {
	const said = job.cores;
	return typeof said === "number" &&
		Number.isInteger(said) &&
		said >= 1 &&
		said <= cores
		? said
		: undefined;
}
