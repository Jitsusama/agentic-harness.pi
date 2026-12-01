/**
 * How much a process group has done, from `/proc`: what it read and
 * wrote, the pages it faulted in and the processor time it took.
 *
 * A clock that ends a command which will never finish can tell one
 * still working from one that is stuck by whether its processes still
 * read or write: on 1 December two pushes of four commits read 54 to
 * 94 MB of a repository under a disk throttle for over ten minutes,
 * and were ended as hung while still reading. A stuck git, waiting on
 * a network that stopped answering, reads and writes nothing.
 *
 * The figure is a sum of what moves while a process works: `rchar` and
 * `wchar`, every byte passed through `read` and `write`, files, pipes
 * and sockets alike; `read_bytes` and `write_bytes`, what reached the
 * disk, a page faulted in from a mapped file among them; the major
 * faults, since git reads its packs and their indexes mapped, which no
 * `read` counts; and the processor ticks, user and system, since
 * compressing deltas reads and writes nothing for minutes. It mixes
 * units, so it says only whether something moved. A process that exits
 * takes its share out of the sum, so a caller asks whether the figure
 * changed, never whether it grew.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** What `/proc/<pid>/io` names the bytes read and written. */
const IO_FIELDS = ["rchar", "wchar", "read_bytes", "write_bytes"] as const;

/**
 * Where, in a stat line's fields after the command's name, the major
 * faults and the user and system ticks lie (proc(5): fields 12, 14 and
 * 15, counted from the pid as 1).
 */
const STAT_WORK = [9, 11, 12] as const;

/**
 * What the processes of group `group` have done, as one figure that
 * changes while any of them works, or undefined where none of its
 * processes can be read, as off Linux. Read from `proc`, the system's
 * `/proc` unless another folder laid out as it is given.
 */
export function groupIo(group: number, proc = "/proc"): number | undefined {
	let names: string[];
	try {
		names = readdirSync(proc);
	} catch {
		// No /proc, as on macOS: there is no figure to give.
		return undefined;
	}
	let sum: number | undefined;
	for (const name of names) {
		const pid = Number(name);
		if (!Number.isInteger(pid) || pid <= 0) continue;
		const stat = statOf(join(proc, name));
		if (stat === undefined || stat.group !== group) continue;
		const bytes = ioOf(join(proc, name));
		if (bytes !== undefined) sum = (sum ?? 0) + bytes + stat.work;
	}
	return sum;
}

/**
 * The process group of the process whose folder is `at` and the work its
 * stat line counts (major faults and ticks), or undefined once it has
 * gone.
 */
function statOf(at: string): { group: number; work: number } | undefined {
	let stat: string;
	try {
		stat = readFileSync(join(at, "stat"), "utf8");
	} catch {
		// The process exited since the folder was listed.
		return undefined;
	}
	// The command's name sits in brackets and may hold spaces or brackets
	// itself, so the fields are read after its last closing bracket:
	// state, parent, then the group.
	const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
	const group = Number(fields[2]);
	if (!Number.isInteger(group)) return undefined;
	const work = STAT_WORK.reduce(
		(total, at) => total + (Number(fields[at]) || 0),
		0,
	);
	return { group, work };
}

/**
 * The bytes the process whose folder is `at` has read and written, or
 * undefined if unreadable.
 */
function ioOf(at: string): number | undefined {
	let io: string;
	try {
		io = readFileSync(join(at, "io"), "utf8");
	} catch {
		// Exited, or another account's: it adds nothing to the sum.
		return undefined;
	}
	let bytes = 0;
	for (const line of io.split("\n")) {
		const [field, value] = line.split(": ");
		if (IO_FIELDS.some((name) => name === field)) bytes += Number(value);
	}
	return bytes;
}
