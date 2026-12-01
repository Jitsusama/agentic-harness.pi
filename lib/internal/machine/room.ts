/**
 * Whether the machine has the room to start heavy work: a council's
 * reviewers (review-integration's ask-round), or a hosted conversation's
 * fresh process as it rolls onto new code (host/service/stale-child.ts).
 *
 * A council starts several pis at once, each holding a pi's worth of
 * memory and busy on the CPU for minutes. Rounds used to start a fixed
 * three minutes apart whatever the machine had to spare, so on 24
 * November one waited about 30 minutes behind ten others on a machine
 * with room for all of them, and on a starved one three minutes was no
 * guard at all. The rule then became memory alone, and on 26 November
 * optimus sat at CPU `some avg60` of 46 to 54 from 17:47 with 24
 * councils' supervisors running at 18:33, since nothing read the CPU.
 * The rule now (A210E4CA, velocity, 26 November) is three readings
 * together: memory `full avg60` under 5, at least 16 GiB of
 * `MemAvailable`, and CPU `some avg60` under 40. On a machine with
 * less than 32 GiB in all, the floor is half of what it has, since 16
 * GiB free could never come there and its rounds would never start.
 *
 * A quiet machine may start rounds closer together. From 05:46Z to
 * 06:16Z on 27 November exactly one round started a minute while CPU
 * `some avg60` read 7 to 20, memory `full avg60` 0.2 to 1.0 and about
 * 23 GB was available, with 84 rounds waiting: the spacing bound, not
 * the bars. So while CPU `some avg60` is under 25, memory `full avg60`
 * under 2 and at least 20 GiB is available (A210E4CA, velocity), the
 * line may use its shortest spacing.
 *
 * CPU alone is a bar a round may pass in time, since optimus sat at
 * CPU `some` 40 to 54 from 17:45 that day and every round held by it
 * alone would have waited for hours (A210E4CA, 26 November). Memory is
 * never passed: a start that runs the machine out of it stalls
 * everything on it.
 *
 * The CPU bar reads the user's slices rather than the machine where it
 * can (A210E4CA, velocity, 27 November): at 18:43 that day the
 * machine's CPU `some avg60` read 66.7, of which the jobs slice, which
 * runs at the lowest weight and waits by design, was 60, the agents'
 * slice 16 and Joel's own slices under 0.3. The machine-wide figure
 * held every round on the jobs slice's designed stall. So CPU is short
 * when the agents' slice's `some avg60` is at or past 20, or Joel's app
 * or session slice's at or past 2; the machine's own figure, against
 * 40, is read only where any of the three can't be, as on another
 * layout.
 *
 * The memory bar reads the same slices (85PKB2, 30 November): that
 * day to 22:4xZ, 113 rounds were held on the machine's memory `full
 * avg60` of 5 to 6.1, waiting a median of 12 minutes and at worst 86,
 * none with `MemAvailable` under its floor. At 22:5xZ the machine read
 * 2.59 while the agents', app and session slices read 0.00 and the jobs
 * slice, at its own `memory.high`, 1.61: the jobs slice's designed
 * reclaim held the line again. So memory is short when any of the
 * three slices' `full avg60` is at or past 5; the machine's own figure
 * is read only where any of them can't be. `MemAvailable` stays the
 * machine's, since it is the memory every slice shares.
 *
 * `MemAvailable` reads memory only as it stands, and a round's
 * reviewers load a minute or more after it starts, so a round started
 * beside a young one judged the room the young one had yet to take, as
 * a Mac's did on 26 November (round-running.ts). So a round's start can
 * name what is kept back for the rounds not yet settled, and the floor
 * is judged on `MemAvailable` less that (85PKB2, 1 December).
 *
 * A roll reads the CPU alone (`cpuShort`): on 27 November an install
 * move at 02:53 rolled conversations together and optimus's CPU `some
 * avg60` went from 20.6 to 64.7 (A210E4CA), and a roll held on memory
 * too could keep a child on stale code for hours.
 */

import { readFile } from "node:fs/promises";
import type { RoomHeld } from "../../core/review/ask/start-spacing.ts";

/** The kernel's memory pressure, where Linux keeps it. */
export const MEMORY_PRESSURE_FILE = "/proc/pressure/memory";

/** The kernel's CPU pressure, where Linux keeps it. */
export const CPU_PRESSURE_FILE = "/proc/pressure/cpu";

/** The kernel's memory counts, where Linux keeps them. */
export const MEMINFO_FILE = "/proc/meminfo";

/** The memory `full avg60` at and past which a round waits for room. */
export const MEMORY_FULL_AVG60_AT_MOST = 5;

/** The CPU `some avg60` at and past which a round waits for room. */
export const CPU_SOME_AVG60_AT_MOST = 40;

/**
 * The `MemAvailable`, in GiB, under which a round waits for room, on
 * a machine with at least twice that in all.
 */
export const MEM_AVAILABLE_GIB_AT_LEAST = 16;

/** The agents' slice's CPU `some avg60` at and past which a round waits. */
export const AGENTS_CPU_SOME_AVG60_AT_MOST = 20;

/** Joel's own slices' CPU `some avg60` at and past which a round waits. */
export const PERSON_CPU_SOME_AVG60_AT_MOST = 2;

/** The slices whose CPU pressure the bar reads, with each one's bar. */
const SLICE_BARS = {
	agents: AGENTS_CPU_SOME_AVG60_AT_MOST,
	app: PERSON_CPU_SOME_AVG60_AT_MOST,
	session: PERSON_CPU_SOME_AVG60_AT_MOST,
} as const;

/** A slice of the user's service manager whose CPU pressure is read. */
export type Slice = keyof typeof SLICE_BARS;

/** The CPU `some avg60` a quiet machine stays under. */
export const QUIET_CPU_SOME_AVG60_UNDER = 25;

/** The memory `full avg60` a quiet machine stays under. */
export const QUIET_MEMORY_FULL_AVG60_UNDER = 2;

/** The `MemAvailable`, in GiB, a quiet machine has at least. */
export const QUIET_MEM_AVAILABLE_GIB_AT_LEAST = 20;

/** The share of all its memory a smaller machine must have free. */
const SMALL_MACHINE_SHARE = 0.5;

const KIB_PER_GIB = 1024 * 1024;

/**
 * Memory kept back from `MemAvailable` for work that has started but
 * not yet taken what it will, and who it is kept for, said in a hold.
 */
export interface KeptBack {
	readonly gib: number;
	readonly for: string;
}

/** The readings a round's room is judged by, each a file's text. */
export interface MachineReads {
	readonly memoryPressure: () => Promise<string>;
	readonly cpuPressure: () => Promise<string>;
	readonly meminfo: () => Promise<string>;
	/**
	 * One slice's CPU pressure; where it is missing, or any slice can't be
	 * read, the machine's own is read instead.
	 */
	readonly sliceCpuPressure?: (slice: Slice) => Promise<string>;
	/**
	 * One slice's memory pressure; where it is missing, or any slice can't
	 * be read, the machine's own is read instead.
	 */
	readonly sliceMemoryPressure?: (slice: Slice) => Promise<string>;
}

/** Where this user's service manager keeps `slice`'s CPU pressure. */
export function sliceCpuPressureFile(uid: number, slice: Slice): string {
	return `${sliceFolder(uid, slice)}/cpu.pressure`;
}

/** Where this user's service manager keeps `slice`'s memory pressure. */
export function sliceMemoryPressureFile(uid: number, slice: Slice): string {
	return `${sliceFolder(uid, slice)}/memory.pressure`;
}

/** The cgroup folder of `slice` under the service manager of the user `uid` names. */
function sliceFolder(uid: number, slice: Slice): string {
	return `/sys/fs/cgroup/user.slice/user-${uid}.slice/user@${uid}.service/${slice}.slice`;
}

/**
 * Reads `slice`'s CPU pressure under the service manager of the user
 * `uid` names, refusing where there is no user id, as off Unix.
 */
export function readSliceCpuPressure(
	slice: Slice,
	uid: number | undefined,
	readText: (path: string) => Promise<string> = (path) =>
		readFile(path, "utf8"),
): Promise<string> {
	return uid === undefined
		? Promise.reject(new Error("no user id here"))
		: readText(sliceCpuPressureFile(uid, slice));
}

/**
 * Reads `slice`'s memory pressure under the service manager of the user
 * `uid` names, refusing where there is no user id, as off Unix.
 */
export function readSliceMemoryPressure(
	slice: Slice,
	uid: number | undefined,
	readText: (path: string) => Promise<string> = (path) =>
		readFile(path, "utf8"),
): Promise<string> {
	return uid === undefined
		? Promise.reject(new Error("no user id here"))
		: readText(sliceMemoryPressureFile(uid, slice));
}

/** Where Linux keeps each reading. */
const LINUX_READS: MachineReads = {
	memoryPressure: () => readFile(MEMORY_PRESSURE_FILE, "utf8"),
	cpuPressure: () => readFile(CPU_PRESSURE_FILE, "utf8"),
	meminfo: () => readFile(MEMINFO_FILE, "utf8"),
	sliceCpuPressure: (slice) => readSliceCpuPressure(slice, process.getuid?.()),
	sliceMemoryPressure: (slice) =>
		readSliceMemoryPressure(slice, process.getuid?.()),
};

/**
 * What keeps a round from starting now, said for its answer, or nothing
 * when the machine has room; passable when only CPU is short. Every
 * reading that is short is said. A reading the machine doesn't keep, as
 * on an old kernel, or can't give, says nothing: a round held on a
 * reading that never comes would never start. A Mac keeps none of
 * these, so it reads mac-room.ts instead.
 */
export async function machineShort(
	reads: MachineReads = LINUX_READS,
	kept?: KeptBack,
): Promise<RoomHeld | undefined> {
	const { memory, cpu, available, total } = await readings(reads);
	const slices = await sliceReadings(reads.sliceCpuPressure, "some");
	const memorySlices = await sliceReadings(reads.sliceMemoryPressure, "full");
	const floor = Math.min(
		MEM_AVAILABLE_GIB_AT_LEAST,
		(total ?? Number.POSITIVE_INFINITY) * SMALL_MACHINE_SHARE,
	);
	const short = [
		...(memorySlices === undefined
			? [
					memory !== undefined && memory >= MEMORY_FULL_AVG60_AT_MOST
						? {
								reading: MEMORY_READING,
								said: `the machine's memory full avg60 was ${memory}, at or past ${MEMORY_FULL_AVG60_AT_MOST}, ${NO_SLICE_SAID}`,
							}
						: undefined,
				]
			: memorySlicesShort(memorySlices)),
		availableShort(available, floor, kept),
		...(slices === undefined
			? [
					cpu !== undefined && cpu >= CPU_SOME_AVG60_AT_MOST
						? {
								reading: CPU_READING,
								said: `the machine's CPU some avg60 was ${cpu}, at or past ${CPU_SOME_AVG60_AT_MOST}, ${NO_SLICE_SAID}`,
							}
						: undefined,
				]
			: slicesShort(slices)),
	].filter((each) => each !== undefined);
	if (short.length === 0) return undefined;
	// Two slices short are one reading the line is held on, not two.
	const held = [...new Set(short.map((each) => each.reading))];
	return {
		said: short.map((each) => each.said).join("; "),
		readings: held,
		passable: held.every((reading) => reading === CPU_READING),
	};
}

/**
 * `MemAvailable` under its floor, once what `kept` names is kept back
 * from it, said as the reading a round is held on; nothing where it
 * can't be read or is above.
 */
function availableShort(
	available: number | undefined,
	floor: number,
	kept: KeptBack | undefined,
): { reading: string; said: string } | undefined {
	if (available === undefined) return undefined;
	const keeps = kept !== undefined && kept.gib > 0 ? kept : undefined;
	const left = available - (keeps?.gib ?? 0);
	if (left >= floor) return undefined;
	const once =
		keeps === undefined
			? ""
			: `, ${tenthsDown(Math.max(0, left))} GiB once ${tenthsUp(keeps.gib)} GiB is kept back for ${keeps.for}`;
	return {
		reading: AVAILABLE_READING,
		said: `MemAvailable was ${tenthsDown(available)} GiB${once}, under ${tenthsUp(floor)}`,
	};
}

/**
 * Whether the machine is quiet enough for rounds to start at the line's
 * shortest spacing. Only every reading inside its bar says so: a
 * machine that keeps no reading, as a Mac keeps no pressure, is never
 * quiet, and keeps its usual spacing.
 */
export async function machineQuiet(
	reads: MachineReads = LINUX_READS,
): Promise<boolean> {
	const { cpu, available, ...machine } = await readings(reads);
	const memorySlices = await sliceReadings(reads.sliceMemoryPressure, "full");
	const memory =
		memorySlices === undefined
			? machine.memory
			: Math.max(...Object.values(memorySlices));
	return (
		memory !== undefined &&
		memory < QUIET_MEMORY_FULL_AVG60_UNDER &&
		cpu !== undefined &&
		cpu < QUIET_CPU_SOME_AVG60_UNDER &&
		available !== undefined &&
		available >= QUIET_MEM_AVAILABLE_GIB_AT_LEAST
	);
}

/**
 * What keeps a roll from starting now, or nothing when the CPU has
 * room: its `some avg60` at or past the bar a council's round waits on.
 * A machine that doesn't keep it, as a Mac, always has room.
 */
export async function cpuShort(
	read: () => Promise<string> = LINUX_READS.cpuPressure,
): Promise<string | undefined> {
	const cpu = await pressureAvg60(read, "some");
	return cpu !== undefined && cpu >= CPU_SOME_AVG60_AT_MOST
		? `CPU some avg60 was ${cpu}, at or past ${CPU_SOME_AVG60_AT_MOST}`
		: undefined;
}

/** The readings a round's room is judged by, each nothing where it can't be had. */
interface Readings {
	readonly memory: number | undefined;
	readonly cpu: number | undefined;
	readonly available: number | undefined;
	readonly total: number | undefined;
}

/** Reads memory and CPU pressure and memory counts at once. */
async function readings(reads: MachineReads): Promise<Readings> {
	const [memory, cpu, meminfo] = await Promise.all([
		pressureAvg60(reads.memoryPressure, "full"),
		pressureAvg60(reads.cpuPressure, "some"),
		readOrNothing(reads.meminfo),
	]);
	return {
		memory,
		cpu,
		available: meminfoGib(meminfo, "MemAvailable"),
		total: meminfoGib(meminfo, "MemTotal"),
	};
}

/**
 * Each slice's `avg60` on `line` of the pressure `read` gives, or
 * nothing where any can't be had.
 */
async function sliceReadings(
	read: ((slice: Slice) => Promise<string>) | undefined,
	line: "some" | "full",
): Promise<Record<Slice, number> | undefined> {
	if (read === undefined) return undefined;
	const [agents, app, session] = await Promise.all(
		(["agents", "app", "session"] as const).map((slice) =>
			pressureAvg60(() => read(slice), line),
		),
	);
	return agents === undefined || app === undefined || session === undefined
		? undefined
		: { agents, app, session };
}

/** Each slice at or past the memory bar, said as the memory reading it holds a round on. */
function memorySlicesShort(
	slices: Record<Slice, number>,
): { reading: string; said: string }[] {
	return Object.entries(slices)
		.filter(([, value]) => value >= MEMORY_FULL_AVG60_AT_MOST)
		.map(([slice, value]) => ({
			reading: MEMORY_READING,
			said: `${slice}.slice memory full avg60 was ${value}, at or past ${MEMORY_FULL_AVG60_AT_MOST}`,
		}));
}

/** Whether `name` is a slice the bar reads. */
function isSlice(name: string): name is Slice {
	return name in SLICE_BARS;
}

/** Each slice at or past its bar, said as the CPU reading it holds a round on. */
function slicesShort(
	slices: Record<Slice, number>,
): { reading: string; said: string }[] {
	return Object.entries(SLICE_BARS).flatMap(([slice, bar]) => {
		const value = isSlice(slice) ? slices[slice] : undefined;
		return value !== undefined && value >= bar
			? [
					{
						reading: CPU_READING,
						said: `${slice}.slice CPU some avg60 was ${value}, at or past ${bar}`,
					},
				]
			: [];
	});
}

/**
 * Why a hold on the machine's CPU figure reads it, so it is told from
 * a hold by a session still running code from before the slices.
 */
const NO_SLICE_SAID = "since a slice can't be read";

/** The readings a round can be held on, by the names the line shows. */
const MEMORY_READING = "memory full avg60";
const AVAILABLE_READING = "MemAvailable";
const CPU_READING = "CPU some avg60";

/** One pressure line's `avg60`, or nothing where it can't be had. */
async function pressureAvg60(
	read: () => Promise<string>,
	line: "some" | "full",
): Promise<number | undefined> {
	const text = await readOrNothing(read);
	const said = new RegExp(`^${line}\\b.*\\bavg60=(\\d+(?:\\.\\d+)?)`, "m").exec(
		text ?? "",
	)?.[1];
	return said === undefined ? undefined : Number(said);
}

/** One meminfo field in GiB, or nothing where it can't be had. */
function meminfoGib(
	text: string | undefined,
	field: "MemAvailable" | "MemTotal",
): number | undefined {
	const kib = new RegExp(`^${field}:\\s+(\\d+)\\s+kB`, "m").exec(
		text ?? "",
	)?.[1];
	return kib === undefined ? undefined : Number(kib) / KIB_PER_GIB;
}

/**
 * An amount said to a tenth, rounded down, so one just under its floor
 * never reads as the floor itself.
 */
function tenthsDown(gib: number): string {
	return (Math.floor(gib * 10) / 10).toFixed(1);
}

/** What multiplying a GiB by ten may add in error, in tenths. */
const FLOAT_SLACK = 1e-9;

/**
 * A floor said to a tenth, rounded up, so a reading under it, rounded
 * down, never reads as the floor. Only a float's own error is let go
 * (`FLOAT_SLACK`, far under a kilobyte), so a floor a kilobyte past a
 * tenth says the tenth above.
 */
function tenthsUp(gib: number): string {
	return (Math.ceil(gib * 10 - FLOAT_SLACK) / 10).toFixed(1);
}

/** A reading's text, or nothing where the machine doesn't keep it. */
async function readOrNothing(
	read: () => Promise<string>,
): Promise<string | undefined> {
	try {
		return await read();
	} catch {
		// No such file, as on a Mac or an old kernel: nothing says short.
		return undefined;
	}
}
