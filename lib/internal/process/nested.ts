/**
 * The processes a reader sees that count their pids in a namespace
 * below its own.
 *
 * A fence and a cloud room's seat each start pi in a pid namespace of
 * its own, where pi is pid 2 whoever it is. A record such a pi writes
 * names that pid, which a reader outside looks up in its own table and
 * finds some other process, so the writer reads as ended while it
 * runs. The kernel does say, to a reader above, which pid each process
 * counts itself as: the last number of `NSpid` in its status. A start
 * in ticks reads the same from every namespace, so the pid a process
 * calls itself and its start name it from above as they do from inside.
 */

/** One process counted in a namespace below the reader's. */
export interface NestedProcess {
	/** The pid it counts itself as, in the innermost namespace it is in. */
	readonly pid: number;
	/** Its start in ticks since boot, the same from every namespace. */
	readonly startTicks: number;
	/** Its start in milliseconds, as a record without ticks names it. */
	readonly startedAt: number;
	/** The namespace it counts in, where its link can be read. */
	readonly pidSpace?: string;
}

/** One reading of them, and when it began, in milliseconds. */
export interface NestedListing {
	readonly began: number;
	readonly processes: readonly NestedProcess[];
	/**
	 * Whether the reading saw every process the machine runs: /proc
	 * listed the machine's first, and no process refused its status. One
	 * mounted to hide other accounts' processes fails one or the other.
	 */
	readonly whole: boolean;
}

/** What a listing is read through, so a suite can stand in for /proc. */
export interface NestedReads {
	/** The names in /proc. */
	readonly list: () => string[];
	/** A file's text. */
	readonly text: (path: string) => string;
	/** Where a link points. */
	readonly link: (path: string) => string;
	/** The start in ticks one stat line holds. */
	readonly ticksOf: (stat: string) => number | undefined;
	/** Clock ticks a second. */
	readonly ticksPerSecond: number;
	/** The clock, in milliseconds. */
	readonly now: () => number;
}

/**
 * Errors that mean a process has nothing to read: it ended since the
 * listing ({@link ENDED}), or it is another user's ({@link REFUSED}).
 * Any other, such as running out of files, means the reading missed
 * somebody and can't say who is absent.
 */
const ENDED = new Set(["ENOENT", "ESRCH"]);
const REFUSED = new Set(["EACCES", "EPERM"]);

/**
 * What `read` gives, or nothing where the process has nothing to read;
 * `refused` is told where that is because the read was not allowed.
 */
function readOf<T>(read: () => T, refused?: () => void): T | undefined {
	try {
		return read();
	} catch (error) {
		const code =
			error instanceof Error && "code" in error ? error.code : undefined;
		if (typeof code === "string" && ENDED.has(code)) return undefined;
		if (typeof code === "string" && REFUSED.has(code)) {
			refused?.();
			return undefined;
		}
		throw error;
	}
}

/** The machine's first process, which a /proc showing every process lists. */
const FIRST_PROCESS = "1";

/** Whether `said` is a pid as the kernel writes one. */
function isPid(said: string): boolean {
	return /^[1-9]\d*$/.test(said);
}

/**
 * The pid a process counts itself as in the innermost namespace it is
 * in, from its status as a reader above sees it; nothing for a process
 * counted where the reader is, or a kernel that doesn't say.
 */
export function innermostPid(status: string): number | undefined {
	const line = status.split("\n").find((one) => one.startsWith("NSpid:"));
	if (line === undefined) return undefined;
	// One pid for each namespace it is counted in, the reader's first.
	const counted = line.slice("NSpid:".length).trim().split(/\s+/);
	if (counted.length < 2 || !counted.every(isPid)) return undefined;
	const innermost = Number(counted.at(-1));
	return Number.isSafeInteger(innermost) ? innermost : undefined;
}

/** When the machine booted, in milliseconds, as /proc/stat says it. */
function bootedAt(system: string): number | undefined {
	const line = system.split("\n").find((one) => one.startsWith("btime "));
	const seconds = Number(line?.slice("btime ".length));
	return line !== undefined && Number.isSafeInteger(seconds)
		? seconds * 1000
		: undefined;
}

/**
 * The process /proc lists as `name`, where it is counted below `here`;
 * `unread` is told where its status or its start was not allowed to be
 * read, so it may be anybody.
 */
function nestedOne(
	name: string,
	here: string | undefined,
	booted: number,
	reads: NestedReads,
	unread: () => void,
): NestedProcess | undefined {
	const dir = `/proc/${name}`;
	// The link is one call and says most processes are counted here; it
	// refuses for another user's, whose status still reads.
	const pidSpace = readOf(() => reads.link(`${dir}/ns/pid`));
	if (pidSpace !== undefined && pidSpace === here) return undefined;
	const status = readOf(() => reads.text(`${dir}/status`), unread);
	const pid = status === undefined ? undefined : innermostPid(status);
	if (pid === undefined) return undefined;
	const stat = readOf(() => reads.text(`${dir}/stat`), unread);
	const startTicks = stat === undefined ? undefined : reads.ticksOf(stat);
	if (startTicks === undefined) return undefined;
	return {
		pid,
		startTicks,
		// The arithmetic core's start time does, so the two agree.
		startedAt: Math.round(booted + (startTicks * 1000) / reads.ticksPerSecond),
		...(pidSpace === undefined ? {} : { pidSpace }),
	};
}

/**
 * Every process `reads` lists that counts its pids below `here`, the
 * reader's own namespace, or nothing where the reading can't be
 * trusted: /proc unlisted, no boot time, or a read that failed for any
 * reason but its process having gone or being another user's.
 */
export function nestedFromProc(
	here: string | undefined,
	reads: NestedReads,
): NestedListing | undefined {
	const began = reads.now();
	try {
		const booted = bootedAt(reads.text("/proc/stat"));
		if (booted === undefined) return undefined;
		const processes: NestedProcess[] = [];
		const names = reads.list();
		// A /proc mounted to show one account's processes lists no first.
		let whole = names.includes(FIRST_PROCESS);
		for (const name of names) {
			if (!isPid(name)) continue;
			const one = nestedOne(name, here, booted, reads, () => {
				whole = false;
			});
			if (one !== undefined) processes.push(one);
		}
		return { began, processes, whole };
	} catch {
		// A reading that missed a process says nothing of who is absent.
		return undefined;
	}
}
