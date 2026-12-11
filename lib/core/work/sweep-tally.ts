/**
 * Where a sweep's reads went: calls, seconds and megabytes by step,
 * counted and never acted on.
 *
 * On 10 December one machine's sweep read 6023 MB off its disk in a
 * run of 311 s that took no tree, held 5.3 GB at its most, and ran
 * again every 95 minutes. Its journal said each tree's status and how
 * long it took, and nothing of which step read the megabytes: a status,
 * a walk of refs, another provider's judging or the quests' own files.
 * What to cut was a guess, and a cut made on a guess keeps the reading
 * and loses a judgement.
 *
 * So a run that asks counts around each step what the kernel says its
 * own cgroup has read off every disk, which takes in the git each step
 * starts. A sweep asks git one command at a time, so what was read
 * between a step's start and its end is that step's; where two ran
 * beside each other the line says so, since the bytes are then in
 * both. What was read between the tally's start and its line by no
 * step (the quests' files, the trees' own stamps, another provider's
 * judging) is said as everything else. What the program read before
 * its sweep began, and after the line, is in neither, so the line's
 * megabytes are fewer than the unit's own count.
 *
 * Only reads are said. What the cgroup holds as a call ends is the
 * whole run's, files the kernel keeps included, and names no step.
 *
 * It changes nothing a sweep does: it reads one small file of the
 * kernel's twice a step, keeps a few numbers, and says one line.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Exec } from "../exec/index.ts";

/** What a tally reads of the machine, for tests to stand in for. */
export interface TallyReads {
	/** A clock in milliseconds; `performance.now` by default. */
	clock?: () => number;
	/**
	 * The bytes this run and what it started have read off disk so far,
	 * or nothing where the machine won't say.
	 */
	readBytes?: () => number | undefined;
}

/** A sweep's tally of its steps. */
export interface Tally {
	/** Run `step`, counting it and what was read while it ran. */
	around<T>(step: string, run: () => Promise<T>): Promise<T>;
	/** The run's one line, or nothing where no step ran. */
	said(): string | undefined;
}

/** What one step added up to. */
interface Step {
	name: string;
	calls: number;
	ms: number;
	read: number;
}

/** The most steps a line names before it sums the rest. */
const STEPS_NAMED = 8;

const MB = 1024 * 1024;

/** A tally that reads the machine through `reads`. */
export function createTally({
	clock = () => performance.now(),
	readBytes = () => undefined,
}: TallyReads = {}): Tally {
	const steps = new Map<string, Step>();
	const began = readBytes();
	// The calls under way, each marked once another ran beside it.
	const under = new Set<{ beside: boolean }>();
	let beside = 0;
	return {
		async around(name, run) {
			const call = { beside: under.size > 0 };
			for (const other of under) other.beside = true;
			under.add(call);
			// Kept from its start, so steps that read alike stay as they came.
			const step = steps.get(name) ?? {
				name,
				calls: 0,
				ms: 0,
				read: 0,
			};
			steps.set(name, step);
			const before = readBytes();
			const from = clock();
			try {
				return await run();
			} finally {
				step.calls += 1;
				step.ms += clock() - from;
				const after = readBytes();
				if (before !== undefined && after !== undefined) {
					step.read += Math.max(0, after - before);
				}
				under.delete(call);
				if (call.beside) beside += 1;
			}
		},
		said() {
			if (steps.size === 0) return undefined;
			const ended = readBytes();
			const counted = began !== undefined && ended !== undefined;
			// Heaviest reader first, then slowest; equals stay as they came.
			const ordered = [...steps.values()].sort(
				(one, other) => other.read - one.read || other.ms - one.ms,
			);
			const named = ordered.slice(0, STEPS_NAMED).map((step) => {
				const read = counted ? ` ${megabytes(step.read)} MB read` : "";
				return `${step.name} ${callsSaid(step.calls)} ${seconds(step.ms)} s${read}`;
			});
			const rest = ordered.slice(STEPS_NAMED);
			const parts = [...named];
			if (rest.length > 0) {
				const sum = (pick: (step: Step) => number) =>
					rest.reduce((total, step) => total + pick(step), 0);
				const read = counted
					? ` ${megabytes(sum((step) => step.read))} MB read`
					: "";
				parts.push(
					`${rest.length} more steps ${callsSaid(sum((step) => step.calls))} ${seconds(sum((step) => step.ms))} s${read}`,
				);
			}
			if (counted) {
				const inSteps = ordered.reduce((total, step) => total + step.read, 0);
				const elsewhere = Math.max(0, ended - began - inSteps);
				parts.push(`everything else ${megabytes(elsewhere)} MB read`);
			}
			if (!counted) {
				parts.push(
					"what they read isn't said, since this run's cgroup keeps no count of it",
				);
			}
			if (counted && beside > 0) {
				parts.push(
					`${callsSaid(beside)} ran beside another, so what they read is counted in each`,
				);
			}
			return `its reads by step: ${parts.join("; ")}`;
		},
	};
}

/** A count of calls, said. */
function callsSaid(calls: number): string {
	return calls === 1 ? "1 call" : `${calls} calls`;
}

/** Milliseconds as seconds to a tenth. */
function seconds(ms: number): string {
	return (Math.round(ms / 100) / 10).toFixed(1);
}

/** Bytes as whole megabytes. */
function megabytes(bytes: number): number {
	return Math.round(bytes / MB);
}

/** A subcommand of git's as it names one: small letters and hyphens. */
const SUBCOMMAND = /^[a-z][a-z-]{0,39}$/u;

/**
 * The step a command counts under: git by its subcommand, read past
 * the folder it runs in and what it sets, and anything else by its
 * program's name. A word that isn't a subcommand's shape is not said
 * back, since the line goes to a journal. An option of git's own that
 * takes its value as a second word, other than those two, would have
 * that value read as the subcommand; no call of a sweep's passes one.
 */
export function stepOf(command: string, args: readonly string[]): string {
	if (command !== "git") return SUBCOMMAND.test(command) ? command : "other";
	for (let at = 0; at < args.length; at++) {
		const arg = args[at] ?? "";
		if (arg === "-C" || arg === "-c") {
			at += 1;
		} else if (!arg.startsWith("-")) {
			return SUBCOMMAND.test(arg) ? `git ${arg}` : "git";
		}
	}
	return "git";
}

/** `exec`, each command counted in `tally` under its step. */
export function talliedExec(exec: Exec, tally: Tally): Exec {
	return (command, args) =>
		tally.around(stepOf(command, args), () => exec(command, args));
}

/** A kernel file's text, or nothing where it can't be read. */
function kernelText(path: string): string | undefined {
	try {
		return readFileSync(path, "utf8");
	} catch {
		// Off Linux, or a controller this cgroup doesn't keep.
		return undefined;
	}
}

/** Whether a device sits on another, as its folder of the kernel's says. */
function sitsOnAnother(device: string): boolean {
	try {
		return readdirSync(`/sys/dev/block/${device}/slaves`).length > 0;
	} catch {
		// No such folder: a drive of its own, or a kernel that keeps none.
		return false;
	}
}

/**
 * The folder of this process's cgroup, or nothing where it can't be
 * told or is the root, which is every process's.
 */
function cgroupFolder(
	text: (path: string) => string | undefined,
	proc: string,
	cgroups: string,
): string | undefined {
	const line = (text(proc) ?? "")
		.split("\n")
		.find((entry) => entry.startsWith("0::/"));
	const own = line?.slice(3);
	// The kernel names no cgroup by a path that climbs; one that does
	// is not this process's, and is joined to nothing.
	return own === undefined || own === "/" || own.split("/").includes("..")
		? undefined
		: join(cgroups, own);
}

/** The process that started `pid`, as the kernel says, or nothing. */
function starterOf(
	text: (path: string) => string | undefined,
	pid: number,
): number | undefined {
	const stat = text(`/proc/${pid}/stat`);
	// The name a process gives itself may hold spaces and brackets, so
	// the fields are counted from its last bracket: a state, then this.
	const fields = stat
		?.slice(stat.lastIndexOf(")") + 1)
		.trim()
		.split(" ");
	const starter = Number(fields?.[1]);
	return Number.isInteger(starter) && starter > 0 ? starter : undefined;
}

/** How far up its starters a process is followed, at most. */
const STARTERS_MOST = 32;

/**
 * Whether this process's cgroup holds it alone: every process the
 * kernel lists there is this one, one that started it, as a unit's is
 * that starts a script that starts the run, or one it started, however
 * far down, and the cgroup has none below it. What such a cgroup has
 * read is then this run's and what it starts, since the ones above it
 * wait on it. A shell's or a host's holds others, whose reads would be
 * laid on the run's steps; a cgroup below holds reads the kernel
 * counts here and members it doesn't list here. It is one look, so a
 * run asks as it begins and again as it ends, and what came and went
 * between the two is not seen. Answers no where the cgroup, its
 * members, a member's starter or this process's own id can't be read.
 */
export function aloneInCgroup({
	text = kernelText,
	proc = "/proc/self/cgroup",
	cgroups = "/sys/fs/cgroup",
	self = "/proc/self/stat",
}: {
	/** A kernel file's text, or nothing where it can't be read. */
	text?: (path: string) => string | undefined;
	proc?: string;
	cgroups?: string;
	/** This process's own line of the kernel's, which opens with its id. */
	self?: string;
} = {}): boolean {
	const folder = cgroupFolder(text, proc, cgroups);
	if (folder === undefined) return false;
	const listed = text(join(folder, "cgroup.procs"));
	const below = text(join(folder, "cgroup.stat"))
		?.split("\n")
		.find((line) => line.startsWith("nr_descendants "));
	const pid = Number(text(self)?.split(" ")[0]);
	// The kernel lists a member of another namespace as 0, which no
	// process here is: an id that reads as 0 is an id not read.
	if (listed === undefined || !Number.isInteger(pid) || pid <= 0) return false;
	if (below?.trim() !== "nr_descendants 0") return false;
	const members = listed
		.split("\n")
		.filter((line) => line !== "")
		.map(Number);
	if (!members.includes(pid)) return false;
	const above = new Set([pid]);
	let at: number | undefined = pid;
	for (let up = 0; up < STARTERS_MOST; up++) {
		at = starterOf(text, at);
		if (at === undefined) break;
		above.add(at);
	}
	// One it started leads up to it; a starter's other child leads past.
	const startedHere = (member: number): boolean => {
		let from: number | undefined = member;
		for (let up = 0; up < STARTERS_MOST; up++) {
			from = starterOf(text, from);
			if (from === undefined) return false;
			if (from === pid) return true;
		}
		return false;
	};
	return members.every((member) => above.has(member) || startedHere(member));
}

/** A device as io.stat names one: its two numbers. */
const DEVICE = /^\d{1,10}:\d{1,10}$/u;

/**
 * What this process's cgroup has read off every disk, as the kernel
 * says: the cgroup is the one `/proc/self/cgroup` names, which every
 * command the process starts stays in, so a git it runs is counted.
 * Nothing is answered where the cgroup can't be told, keeps no such
 * count, or is the root, whose count is every cgroup's below it.
 *
 * The kernel lists a read under each device it passed through, so one
 * off an encrypted disk is under the drive and again under the device
 * that sits on it: a unit's count on one machine listed 22881828864
 * bytes under each, and a sum said twice what was read. So the drives'
 * bytes are added and a device that sits on another is left out;
 * where no drive is listed, the devices that are get added. What sits
 * on what is asked once a device.
 */
export function cgroupReads({
	text = kernelText,
	stacked = sitsOnAnother,
	proc = "/proc/self/cgroup",
	cgroups = "/sys/fs/cgroup",
}: {
	/** A kernel file's text, or nothing where it can't be read. */
	text?: (path: string) => string | undefined;
	/** Whether the device of these two numbers sits on another. */
	stacked?: (device: string) => boolean;
	proc?: string;
	cgroups?: string;
} = {}): { readBytes: () => number | undefined } {
	const folder = cgroupFolder(text, proc, cgroups);
	const sits = new Map<string, boolean>();
	const onAnother = (device: string): boolean => {
		const known = sits.get(device) ?? stacked(device);
		sits.set(device, known);
		return known;
	};
	return {
		readBytes() {
			if (folder === undefined) return undefined;
			const stat = text(join(folder, "io.stat"));
			if (stat === undefined) return undefined;
			let drives = 0;
			let onDrives = 0;
			let anyDrive = false;
			for (const row of stat.split("\n")) {
				const [device = "", ...fields] = row.split(" ");
				const said = fields.find((field) => field.startsWith("rbytes="));
				const count = Number(said?.slice("rbytes=".length));
				if (!DEVICE.test(device) || said === undefined) continue;
				if (!Number.isFinite(count)) continue;
				if (onAnother(device)) {
					onDrives += count;
				} else {
					anyDrive = true;
					drives += count;
				}
			}
			return anyDrive ? drives : onDrives;
		},
	};
}
