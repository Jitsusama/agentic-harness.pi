/**
 * What a Mac reads short of as a council's reviewers start on it.
 *
 * Linux reads a round's room from its pressure files and `meminfo`
 * (lib/internal/machine/room.ts). A Mac keeps no such figure, so it reads the rule
 * the machine queue reads there (room-darwin.ts): the kernel's pressure
 * level, a swap-out within the last minute, or too little memory
 * available. On 25 November a Mac swapped hard while rounds still
 * started on it, as the Linux rule read a missing file as room, and
 * Joel's window froze; so rounds waited on this reading until 4
 * December, when a council sat five minutes on it and the person ruled
 * the waiting out. A round starts all the same now, and its answer
 * says what this read short.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { SYSCTL_PATH } from "../../../internal/boot-token.ts";
import { machineLockDir } from "../../../internal/priority/folder.ts";
import {
	darwinShort,
	historyIn,
	keptAt,
	type MemoryFigures,
	type SwapHistory,
	type Swapped,
	swapoutsReadIn,
	sysctlValues,
} from "../../../internal/priority/room-darwin.ts";

/**
 * How long one reading of a Mac, or its failure, serves every round in
 * this process, so however many rounds a process starts together, it
 * runs `sysctl` and `vm_stat` once for them.
 */
export const MAC_READING_SERVES_MS = 20_000;

/**
 * How long `sysctl` or `vm_stat` may take before it is stopped and read
 * as a Mac too short to answer.
 */
export const PROGRAM_TIMEOUT_MS = 5_000;

/**
 * How long past its timeout a program's answer is waited for before it
 * counts as timed out anyway, for a child the kill never ends.
 */
const PROGRAM_GRACE_MS = 1_000;

/** Apple's own `vm_stat`, by its path, as {@link SYSCTL_PATH} is. */
export const VM_STAT_PATH = "/usr/bin/vm_stat";

/** One round's reading of its machine's room, asked as it starts. */
export interface RoundRoom {
	/** What the machine reads short of now, or nothing. */
	short(): Promise<string | undefined>;
}

/**
 * A Mac's figures as its programs gave them, a figure one didn't give
 * read as NaN, with which programs ran out of time and which failed.
 */
export interface MacFigures extends MemoryFigures {
	/** Programs stopped for taking too long, as a Mac swapping hard does. */
	readonly slow?: readonly string[];
	/** Programs that failed some other way, each with why. */
	readonly failed?: readonly string[];
}

/** A Mac's figures, dated when read, with the swap history they joined. */
export interface MacReading {
	readonly at: number;
	readonly figures: MacFigures;
	/** The readings the swap rule compares against, this one last. */
	readonly seen: readonly Swapped[];
}

/** Where a round's reading of a Mac comes from. */
export interface MacSources {
	readonly reading: () => Promise<MacReading>;
}

/**
 * A round's room on a Mac, read by the queue's rule over the swap
 * history every session there shares. It says what reads short: a
 * figure that says short alone, whatever the others, or a `sysctl` or
 * `vm_stat` that ran out of time, as a Mac swapping hard makes them. A
 * Mac whose figures can't be read, or that has no reading a minute old
 * to tell a swap by, says nothing, as a Linux reading that fails says
 * nothing: nothing waits on it, so there is nothing to explain.
 */
export function macRoundRoom(sources: MacSources = thisMac()): RoundRoom {
	return {
		short: async () => {
			let read: MacReading;
			try {
				read = await sources.reading();
			} catch {
				return undefined;
			}
			const slow = read.figures.slow ?? [];
			if (slow.length > 0) {
				return `${slow.join(" and ")} took past ${PROGRAM_TIMEOUT_MS / 1000} s to answer, as on a Mac swapping hard`;
			}
			return darwinShort(read.figures, read.seen);
		},
	};
}

/**
 * The figures from `sysctl`'s and `vm_stat`'s answers, a figure neither
 * names read as NaN, so a lost count is told from none.
 */
export function macFiguresFrom(sysctl: string, vmStat: string): MemoryFigures {
	const values = sysctlValues(sysctl);
	const number = (name: string) => Number(values.get(name) ?? Number.NaN);
	return {
		availablePercent: number("kern.memorystatus_level"),
		pressureLevel: number("kern.memorystatus_vm_pressure_level"),
		swapouts: swapoutsReadIn(vmStat) ?? Number.NaN,
	};
}

const run = promisify(execFile);

/** What one program answered, or how it failed to. */
export type ProgramAnswer =
	| { readonly text: string }
	| { readonly slow: true }
	| { readonly failed: string };

/** Runs a program by its path, giving the text it prints. */
export type ProgramRunner = (
	path: string,
	args: readonly string[],
) => Promise<ProgramAnswer>;

/**
 * A runner that gives `path` `timeoutMs` before it kills it, and
 * answers slow `graceMs` past that for a child the kill can't end
 * yet, as one stuck in the kernel on a swapping Mac, so a reading
 * always settles.
 */
export function boundedRunner(
	timeoutMs: number,
	graceMs: number,
): ProgramRunner {
	return async (path, args) => {
		let bound: NodeJS.Timeout | undefined;
		const outOfTime = new Promise<ProgramAnswer>((settle) => {
			bound = setTimeout(() => settle({ slow: true }), timeoutMs + graceMs);
			bound.unref();
		});
		const answered = run(path, [...args], {
			encoding: "utf8",
			timeout: timeoutMs,
			// A reader stuck on a swapping Mac may sit out a TERM, and the next
			// look would start another beside it; these only read, so KILL.
			killSignal: "SIGKILL",
		}).then(
			({ stdout }): ProgramAnswer => ({ text: stdout }),
			(error: unknown): ProgramAnswer => failureOf(path, error),
		);
		try {
			return await Promise.race([answered, outOfTime]);
		} finally {
			clearTimeout(bound);
		}
	};
}

/** Runs `path` with the Mac's own timeout and its bound. */
export const runBounded: ProgramRunner = boundedRunner(
	PROGRAM_TIMEOUT_MS,
	PROGRAM_GRACE_MS,
);

/** How a program failed: killed by its timeout, or why else. */
function failureOf(path: string, error: unknown): ProgramAnswer {
	if (typeof error === "object" && error !== null) {
		if ("killed" in error && error.killed === true) return { slow: true };
		if ("code" in error && error.code !== undefined) {
			return { failed: `${path} failed (${String(error.code)})` };
		}
	}
	return { failed: `${path} failed` };
}

/**
 * What this Mac's kernel says now, asked of `sysctl` and `vm_stat` at
 * once, by their paths and off the main thread, as a Mac short of
 * memory answers slowly. Each is read apart, so what one says still
 * counts when the other fails.
 */
export async function macFiguresNow(
	runner: ProgramRunner = runBounded,
): Promise<MacFigures> {
	const programs = [
		{
			path: SYSCTL_PATH,
			args: ["kern.memorystatus_level", "kern.memorystatus_vm_pressure_level"],
		},
		{ path: VM_STAT_PATH, args: [] },
	] as const;
	const answers = await Promise.all(
		programs.map(({ path, args }) => runner(path, args)),
	);
	const slow: string[] = [];
	const failed: string[] = [];
	const texts = answers.map((answer, at) => {
		const name = programs[at]?.path.split("/").at(-1) ?? "a program";
		if ("text" in answer) return answer.text;
		if ("slow" in answer) slow.push(name);
		else failed.push(answer.failed);
		return "";
	});
	return {
		...macFiguresFrom(texts[0] ?? "", texts[1] ?? ""),
		...(slow.length > 0 ? { slow } : {}),
		...(failed.length > 0 ? { failed } : {}),
	};
}

/**
 * One reading of the Mac at a time for every round in this process,
 * read again once it is {@link MAC_READING_SERVES_MS} old and dated once
 * read. A failure serves as long, so a Mac that can't answer is asked
 * no more often than one that can. Each reading joins `history`, which
 * every session there shares with the queue.
 */
export function sharedReading(
	figures: () => Promise<MacFigures>,
	clock: () => number,
	history: SwapHistory,
): () => Promise<MacReading> {
	let kept: { done?: number; reading: Promise<MacReading> } | undefined;
	return () => {
		const done = kept?.done;
		if (
			kept === undefined ||
			(done !== undefined && clock() - done >= MAC_READING_SERVES_MS)
		) {
			const next: { done?: number; reading: Promise<MacReading> } = {
				reading: figures().then(
					(read) => {
						const at = clock();
						next.done = at;
						const seen = Number.isFinite(read.swapouts)
							? keptAt(history.load(), { at, swapouts: read.swapouts })
							: [];
						if (seen.length > 0) history.save(seen);
						return { at, figures: read, seen };
					},
					(error: unknown) => {
						next.done = clock();
						throw error;
					},
				),
			};
			// Every caller awaits the reading; this keeps a failure no round
			// has asked for yet from reading as unhandled.
			next.reading.catch(() => undefined);
			kept = next;
		}
		return kept.reading;
	};
}

/** The history the queue keeps beside its locks, which every session reads. */
const SHARED_HISTORY = historyIn(() => machineLockDir());

const THIS_MAC = sharedReading(macFiguresNow, Date.now, SHARED_HISTORY);

function thisMac(): MacSources {
	return { reading: THIS_MAC };
}
