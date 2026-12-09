/**
 * A process's start as the kernel counts it: clock ticks since boot.
 *
 * Core's process module names a process by its start in wall-clock
 * milliseconds, the boot time `/proc/stat` gives plus these ticks. The
 * kernel moves that boot time whenever the wall clock is corrected,
 * and every suspend nudges it: after 100 suspends on 26 October it had
 * moved four seconds, past core's two-second tolerance, and every peer
 * on the mesh read as a new process wearing an old pid. The ticks
 * never move for a process, so within one boot they name it exactly.
 *
 * Everything that records a process to check on later (a mesh
 * presence, a fleet's owner) records its ticks beside core's owner and
 * is judged here, so no two of them disagree about who is still there.
 * Where the machine keeps no ticks, as on macOS, or a record was
 * written without them, core's account decides as before.
 */

import { readdirSync, readFileSync, readlinkSync } from "node:fs";
import { endianness } from "node:os";
import {
	askedOnce,
	type Owner,
	ownerNow,
	ownerStanding,
	type ProcessFacts,
	sameProcess,
	systemFacts,
} from "../core/process/index.ts";
import { hostedStanding } from "../core/session/registry.ts";
import {
	type NestedListing,
	type NestedProcess,
	nestedFromProc,
} from "./process/nested.ts";
import { MACHINES_OWN } from "./process/pid-namespace.ts";
import { isRecord } from "./record.ts";

/** A process's start in ticks since boot; nothing when it cannot be read. */
export type StartTicks = (pid: number) => Promise<number | undefined>;

/**
 * The processes counted in a namespace below the reader's, from a
 * listing begun later than `since`, in milliseconds; nothing where it
 * can't be read.
 */
export type Nested = (since: number) => Promise<NestedListing | undefined>;

/** What the machine says about its processes, their ticks included where it can. */
export type TickFacts = ProcessFacts & {
	readonly startTicks?: StartTicks;
	readonly nested?: Nested;
};

/** A process recorded to check on later: core's owner and its start in ticks. */
export type TickedOwner = Owner & { readonly startTicks?: number };

/**
 * A recorded process and the pid namespace its pid was counted in,
 * where the record keeps one: a fence and a cloud room's seat each
 * count their own, so the pid alone names nobody to a reader outside.
 */
export type SpacedOwner = TickedOwner & { readonly pidSpace?: string };

/**
 * Whether a value read from disk is an owner that can be believed.
 *
 * Checked rather than trusted because of which way a half-written one
 * falls: an owner with a pid and no birthday can't be identified, so
 * it reads as a process that has gone, and the records naming one (a
 * fleet's, its children's parent.json) decide what is stopped or swept.
 */
export function isTickedOwner(value: unknown): value is TickedOwner {
	if (!isRecord(value)) return false;
	const { pid, startedAt, bootId, session, host, startTicks } = value;
	return (
		typeof pid === "number" &&
		// Positive, like the gates that decide whether to signal something:
		// a zero or negative pid names a process group or nothing at all.
		pid > 0 &&
		typeof startedAt === "number" &&
		(bootId === undefined || typeof bootId === "string") &&
		((session === undefined && host === undefined) ||
			(typeof session === "string" &&
				session.length > 0 &&
				typeof host === "string" &&
				host.length > 0)) &&
		// Ticks decide over the start time when they are there, so a
		// malformed count is refused for the same reason a pid is.
		(startTicks === undefined ||
			(typeof startTicks === "number" && Number.isSafeInteger(startTicks)))
	);
}

/** Whether a recorded process still runs, as core's `ownerStanding` answers. */
export type Standing = "running" | "gone" | "unknown";

/** Index of the start time (field 22) after the command's closing parenthesis. */
const START_FIELD = 19;

/**
 * A process's start in ticks, read from `/proc/<pid>/stat`: at once, as
 * core's start time is (lib/core/process/process.ts), since the kernel
 * answers without a disk and a read through libuv's threads wakes one
 * for each step. No such process, or no /proc as on macOS, names none,
 * and the caller falls back on core's account.
 */
export const startTicksFromProc: StartTicks = async (pid) =>
	startTicksFromProcSync(pid);

/**
 * A process's start in ticks, read from `/proc/<pid>/stat` at once, for
 * a caller that answers synchronously, as the quest workflow's session
 * liveness does on pi's input path.
 */
export function startTicksFromProcSync(pid: number): number | undefined {
	try {
		return ticksOfStat(readFileSync(`/proc/${pid}/stat`, "utf8"));
	} catch {
		// No such process, or no /proc: as startTicksFromProc.
		return undefined;
	}
}

/**
 * When a process started, in whole seconds since the epoch, read from
 * procfs at once: the boot time `/proc/stat` gives plus the process's
 * start in ticks, whole seconds only, which is the arithmetic `ps` does
 * for `lstart` (procps's pr_lstart). Nothing when either can't be read.
 */
export function startSecondsFromProcSync(pid: number): number | undefined {
	const ticks = startTicksFromProcSync(pid);
	if (ticks === undefined) return undefined;
	let system: string;
	try {
		system = readFileSync("/proc/stat", "utf8");
	} catch {
		// No /proc/stat: no boot time to count from.
		return undefined;
	}
	const boot = Number(/^btime (\d+)$/m.exec(system)?.[1]);
	if (!Number.isSafeInteger(boot)) return undefined;
	return boot + Math.floor(ticks / clockTicksPerSecond());
}

/** The auxiliary vector's key for the clock ticks per second (AT_CLKTCK). */
const AT_CLKTCK = 17n;
/** One auxiliary vector entry on a 64-bit machine: a key and a value. */
const AUXV_ENTRY_BYTES = 16;
const AUXV_WORD_BYTES = 8;
/** What every Linux on x86 and Arm counts in, where the vector can't say. */
const USER_HZ = 100;

let ticksOnce: number | undefined;

/**
 * Clock ticks per second, as the kernel handed this process at exec in
 * its auxiliary vector, which is where sysconf(_SC_CLK_TCK) reads it:
 * read from a file, since asking getconf would start a child on pi's
 * loop. A 32-bit machine's vector, or none, answers 100.
 */
export function clockTicksPerSecond(): number {
	ticksOnce ??= clockTicksFromAuxv() ?? USER_HZ;
	return ticksOnce;
}

function clockTicksFromAuxv(): number | undefined {
	if (!process.arch.endsWith("64")) return undefined;
	let vector: Buffer;
	try {
		vector = readFileSync("/proc/self/auxv");
	} catch {
		// No procfs: the usual count stands.
		return undefined;
	}
	const little = endianness() === "LE";
	const word = (at: number): bigint =>
		little ? vector.readBigUInt64LE(at) : vector.readBigUInt64BE(at);
	for (
		let at = 0;
		at + AUXV_ENTRY_BYTES <= vector.length;
		at += AUXV_ENTRY_BYTES
	) {
		if (word(at) !== AT_CLKTCK) continue;
		const ticks = Number(word(at + AUXV_WORD_BYTES));
		return ticks > 0 ? ticks : undefined;
	}
	return undefined;
}

/** The start ticks in one `/proc/<pid>/stat` line. */
export function ticksOfStat(stat: string): number | undefined {
	// The command name sits in parentheses and may hold anything, so the
	// fields are counted from the last closing one.
	const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
	const ticks = Number(fields[START_FIELD]);
	return Number.isSafeInteger(ticks) ? ticks : undefined;
}

/**
 * One listing of the nested processes kept and handed out again while
 * it can still speak for whoever is asked after, so a census of many
 * records reads /proc once. A listing that began later than `since`
 * will do; an earlier one is read again. A reading that failed is not
 * kept.
 */
export function listedOnce(
	list: () => NestedListing | undefined,
	_clock: () => number = () => performance.now(),
): Nested {
	let kept: NestedListing | undefined;
	return async (since) => {
		if (kept === undefined || kept.began <= since) kept = list();
		return kept;
	};
}

/** This machine's /proc, read at once as every start here is. */
function nestedHere(): NestedListing | undefined {
	return nestedFromProc(systemFacts.pidSpace?.(), {
		list: () => readdirSync("/proc"),
		text: (path) => readFileSync(path, "utf8"),
		link: (path) => readlinkSync(path),
		ticksOf: ticksOfStat,
		ticksPerSecond: clockTicksPerSecond(),
		now: Date.now,
	});
}

/** This machine's account of its processes, ticks included. */
export const tickFacts: TickFacts = {
	...systemFacts,
	startTicks: startTicksFromProc,
	// Only Linux counts pids in namespaces, and only its /proc says so.
	...(process.platform === "linux" ? { nested: listedOnce(nestedHere) } : {}),
};

/** A process as a record names it, with its start in ticks where there are any. */
export async function tickedOwnerNow(
	facts: TickFacts = tickFacts,
	pid: number = process.pid,
): Promise<TickedOwner | undefined> {
	const owner = await ownerNow(facts, pid);
	if (!owner) return undefined;
	const startTicks = await facts.startTicks?.(owner.pid);
	return startTicks === undefined ? owner : { ...owner, startTicks };
}

/**
 * How long after an owner's recorded start a listing must have begun to
 * speak for it. A record's start in milliseconds is worked out from a
 * boot time the kernel moves by seconds, so a listing begun within
 * this of it may be older than the process and is read again.
 */
const SPEAKS_AFTER_MS = 60_000;

/**
 * How old a listing may be and still say a process runs. One kept
 * longer can say who was absent, which never changes, and not who is
 * still there.
 */
const FOUND_STALE_MS = 2000;

/**
 * Whether a recorded process still runs: by its ticks when the record
 * names its boot and ticks and the machine can say both, so a suspend
 * never ends it; by core's account otherwise. A process this reader's
 * own table calls gone is then looked for among those counted in
 * another pid namespace ({@link standingElsewhere}), since a fence's
 * pi and a cloud room's seat each count their own.
 */
export async function tickedStanding(
	owner: SpacedOwner,
	facts: TickFacts = tickFacts,
): Promise<Standing> {
	// The process first, its conversation after: a conversation closed
	// in a host that still runs is gone whatever a namespace holds.
	const process = owner.session === undefined ? owner : processOf(owner);
	// A pid the record says was counted elsewhere is not asked of this
	// table at all: whoever wears it here is somebody else, and might
	// have started in the same second.
	const here = countedElsewhere(process, facts)
		? "gone"
		: ((await standingByTicks(process, facts)) ??
			(await ownerStanding(process, facts)));
	const standing =
		here === "gone" ? await standingElsewhere(process, facts) : here;
	return standing === "running" && owner.session !== undefined
		? (facts.sessionStanding?.(owner) ?? hostedStanding(owner))
		: standing;
}

/**
 * Whether the record says its pid was counted in another namespace
 * than the reader's. Only when both are known: a record from before
 * namespaces were kept, or a machine that names none, is judged by the
 * reader's table as before.
 */
function countedElsewhere(
	owner: SpacedOwner,
	facts: Pick<ProcessFacts, "pidSpace">,
): boolean {
	if (owner.pidSpace === undefined) return false;
	const asking = facts.pidSpace?.();
	return asking !== undefined && asking !== owner.pidSpace;
}

/** The process a hosted conversation's record names, without the conversation. */
function processOf(owner: SpacedOwner): SpacedOwner {
	return {
		pid: owner.pid,
		startedAt: owner.startedAt,
		...(owner.bootId === undefined ? {} : { bootId: owner.bootId }),
		...(owner.startTicks === undefined ? {} : { startTicks: owner.startTicks }),
		...(owner.pidSpace === undefined ? {} : { pidSpace: owner.pidSpace }),
	};
}

/**
 * Where a process stands that the reader's own table calls gone.
 *
 * That table answers only for pids counted where the reader is. A pid
 * counted in another namespace names somebody else in it, or nobody,
 * so its word ends a process only where the record says the pid was
 * counted here. Otherwise the process is looked for among those the
 * reader sees counted below it, by the pid it calls itself and its
 * start. The machine's own namespace sees every process, so there one
 * not found has ended; a reader in a namespace of its own sees only
 * what it holds, so there one counted elsewhere and not found can't be
 * told, which every caller that frees something reads as still there.
 *
 * A record from before namespaces were kept is ended by a reader beside
 * it as before, since it can't be told from one that reader counted,
 * and is still found from above. Where no namespace is read, as on a
 * Mac, there is none to be counted in and the table's word stands.
 */
async function standingElsewhere(
	owner: SpacedOwner,
	facts: TickFacts,
): Promise<Standing> {
	const boot = facts.bootId?.();
	if (
		owner.bootId !== undefined &&
		boot !== undefined &&
		boot !== owner.bootId
	) {
		return "gone";
	}
	const asking = facts.pidSpace?.();
	if (asking === undefined || owner.pidSpace === asking) return "gone";
	const elsewhere = owner.pidSpace !== undefined;
	const untold = elsewhere ? "unknown" : "gone";
	if (facts.nested === undefined) return untold;
	const first = await facts.nested(owner.startedAt + SPEAKS_AFTER_MS);
	const stale =
		first !== undefined &&
		holds(first, owner) &&
		Date.now() - first.began > FOUND_STALE_MS;
	const listing = stale ? await facts.nested(Date.now() - 1) : first;
	const seesAll = asking === MACHINES_OWN;
	if (listing === undefined) return seesAll ? "unknown" : untold;
	if (holds(listing, owner)) return "running";
	return seesAll ? "gone" : untold;
}

/** Whether `listing` holds the process `owner` names. */
function holds(listing: NestedListing, owner: SpacedOwner): boolean {
	return listing.processes.some((one) => isIt(one, owner));
}

/**
 * Whether `one`, a process counted below the reader, is the one `owner`
 * names: it calls itself that pid, started when the record says, by
 * ticks where the record keeps them and its boot, and is counted in
 * the namespace the record names, where both say one.
 */
function isIt(one: NestedProcess, owner: SpacedOwner): boolean {
	if (one.pid !== owner.pid) return false;
	if (
		owner.pidSpace !== undefined &&
		one.pidSpace !== undefined &&
		one.pidSpace !== owner.pidSpace
	) {
		return false;
	}
	return owner.startTicks !== undefined && owner.bootId !== undefined
		? one.startTicks === owner.startTicks
		: sameProcess(one.startedAt, owner.startedAt);
}

/**
 * An owner as a record keeps it, with the pid namespace `facts` counts
 * its pid in, so a reader in another never takes that pid for one of
 * its own.
 */
export function inItsSpace<T extends Owner>(
	owner: T,
	facts: Pick<ProcessFacts, "pidSpace">,
): T & { readonly pidSpace?: string } {
	const pidSpace = facts.pidSpace?.();
	return pidSpace === undefined ? owner : { ...owner, pidSpace };
}

/**
 * The machine's facts, each process asked about once, as core's
 * `askedOnce` does, with the ticks and the listing of nested processes
 * carried through, which it drops.
 */
export function askedOnceWithTicks(facts: TickFacts): TickFacts {
	return {
		...askedOnce(facts),
		...(facts.startTicks ? { startTicks: facts.startTicks } : {}),
		...(facts.nested ? { nested: facts.nested } : {}),
	};
}

/**
 * The owner a record names, its ticks kept only when they are a count,
 * so a malformed field is dropped rather than deciding anything.
 */
export function keepTicks(owner: Owner): TickedOwner {
	if (!("startTicks" in owner)) return owner;
	const { startTicks, ...rest } = owner;
	return typeof startTicks === "number" && Number.isSafeInteger(startTicks)
		? { ...rest, startTicks }
		: rest;
}

/**
 * One key per process: its pid and start, in ticks where the record
 * has them, since core's start in milliseconds is worked out afresh
 * each time it is read and moves with the boot clock.
 */
export function processKey(owner: TickedOwner): string {
	const process =
		owner.startTicks === undefined
			? `${owner.pid}@${owner.startedAt}`
			: `${owner.pid}@t${owner.startTicks}`;
	return owner.session === undefined
		? process
		: `${process}/${owner.host}/${owner.session}`;
}

async function standingByTicks(
	owner: TickedOwner,
	facts: TickFacts,
): Promise<Standing | undefined> {
	if (owner.startTicks === undefined || owner.bootId === undefined) {
		return undefined;
	}
	const boot = facts.bootId?.();
	if (boot === undefined || !facts.startTicks) return undefined;
	if (boot !== owner.bootId) return "gone";
	const ticks = await facts.startTicks(owner.pid);
	if (ticks === undefined) return undefined;
	return ticks === owner.startTicks ? "running" : "gone";
}
