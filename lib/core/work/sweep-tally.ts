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
 * own cgroup has read off every disk, and what it holds, which takes
 * in the git each step starts. A sweep asks git one command at a time,
 * so what was read between a step's start and its end is that step's;
 * where two ran beside each other the line says so, since the bytes
 * are then in both. What no step read (the quests' files, the trees'
 * own stamps, this program's start) is said as everything else.
 *
 * It changes nothing a sweep does: it reads two small files of the
 * kernel's a step, keeps a few numbers, and says one line at the end.
 */

import { readFileSync } from "node:fs";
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
	/**
	 * The bytes they hold now, the files the kernel keeps for them
	 * included, or nothing where it won't say. A step's held figure is
	 * the most read as a call of it ended.
	 */
	heldBytes?: () => number | undefined;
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
	held: number;
}

/** The most steps a line names before it sums the rest. */
const STEPS_NAMED = 8;

const MB = 1024 * 1024;

/** A tally that reads the machine through `reads`. */
export function createTally({
	clock = () => performance.now(),
	readBytes = () => undefined,
	heldBytes = () => undefined,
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
				held: 0,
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
				step.held = Math.max(step.held, heldBytes() ?? 0);
				under.delete(call);
				if (call.beside) beside += 1;
			}
		},
		said() {
			if (steps.size === 0) return undefined;
			const ended = readBytes();
			const counted = began !== undefined && ended !== undefined;
			const holds = heldBytes() !== undefined;
			// Heaviest reader first, then slowest; equals stay as they came.
			const ordered = [...steps.values()].sort(
				(one, other) => other.read - one.read || other.ms - one.ms,
			);
			const named = ordered.slice(0, STEPS_NAMED).map((step) => {
				const read = counted ? ` ${megabytes(step.read)} MB read` : "";
				const held = counted && holds ? ` ${megabytes(step.held)} MB held` : "";
				return `${step.name} ${callsSaid(step.calls)} ${seconds(step.ms)} s${read}${held}`;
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
 * back, since the line goes to a journal.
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

/** What the kernel says of this process's cgroup. */
export interface CgroupReads {
	/** The bytes it has read off every disk, as its io.stat adds up. */
	readBytes: () => number | undefined;
	/** The bytes it holds now, its memory.current. */
	heldBytes: () => number | undefined;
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

/**
 * What this process's cgroup has read and holds, as the kernel says:
 * the cgroup is the one `/proc/self/cgroup` names, which every command
 * the process starts stays in, so a git it runs is counted. Every
 * disk's bytes are added, as the unit's own count adds them. Nothing
 * is answered where the cgroup can't be told or keeps no such count.
 */
export function cgroupReads(
	text: (path: string) => string | undefined = kernelText,
	proc = "/proc/self/cgroup",
	cgroups = "/sys/fs/cgroup",
): CgroupReads {
	const line = (text(proc) ?? "")
		.split("\n")
		.find((entry) => entry.startsWith("0::/"));
	const own = line?.slice(3);
	// The kernel names no cgroup by a path that climbs; one that does
	// is not this process's, and is joined to nothing.
	const folder =
		own === undefined || own.split("/").includes("..")
			? undefined
			: join(cgroups, own);
	return {
		readBytes() {
			if (folder === undefined) return undefined;
			const stat = text(join(folder, "io.stat"));
			if (stat === undefined) return undefined;
			let bytes = 0;
			for (const device of stat.split("\n")) {
				const said = device
					.split(" ")
					.find((field) => field.startsWith("rbytes="));
				const count = Number(said?.slice("rbytes=".length));
				if (said !== undefined && Number.isFinite(count)) bytes += count;
			}
			return bytes;
		},
		heldBytes() {
			if (folder === undefined) return undefined;
			const held = Number((text(join(folder, "memory.current")) ?? "").trim());
			return Number.isFinite(held) && held > 0 ? held : undefined;
		},
	};
}
