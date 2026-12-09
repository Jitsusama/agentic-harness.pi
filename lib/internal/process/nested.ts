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
 * The pid a process counts itself as in the innermost namespace it is
 * in, from its status as a reader above sees it; nothing for a process
 * counted where the reader is, or a kernel that doesn't say.
 */
export function innermostPid(_status: string): number | undefined {
	return undefined;
}

/**
 * Every process `reads` lists that counts its pids below `here`, the
 * reader's own namespace, or nothing where the reading can't be
 * trusted.
 */
export function nestedFromProc(
	_here: string | undefined,
	_reads: NestedReads,
): NestedListing | undefined {
	return undefined;
}
