/**
 * How much a process group has read and written, from `/proc`.
 *
 * A clock that ends a command which will never finish can tell one
 * still working from one that is stuck by whether its processes still
 * read or write: on 1 December two pushes of four commits read 54 to
 * 94 MB of a repository under a disk throttle for over ten minutes,
 * and were ended as hung while still reading. A stuck git, waiting on
 * a network that stopped answering, reads and writes nothing.
 *
 * The figure is the sum of `rchar` and `wchar`, every byte the group's
 * processes passed through `read` and `write`, files, pipes and
 * sockets alike. A process that exits takes its bytes out of the sum,
 * so a caller asks whether the figure changed, never whether it grew.
 */

import { readdirSync, readFileSync } from "node:fs";

/** What `/proc/<pid>/io` names the bytes read and written. */
const IO_FIELDS = ["rchar", "wchar"] as const;

/**
 * The bytes the processes of group `group` have read and written, or
 * undefined where none of its processes can be read, as off Linux.
 */
export function groupIo(group: number): number | undefined {
	let names: string[];
	try {
		names = readdirSync("/proc");
	} catch {
		// No /proc, as on macOS: there is no figure to give.
		return undefined;
	}
	let sum: number | undefined;
	for (const name of names) {
		const pid = Number(name);
		if (!Number.isInteger(pid) || pid <= 0) continue;
		if (groupOf(pid) !== group) continue;
		const bytes = ioOf(pid);
		if (bytes !== undefined) sum = (sum ?? 0) + bytes;
	}
	return sum;
}

/** The process group of `pid`, from its stat line, or undefined. */
function groupOf(pid: number): number | undefined {
	let stat: string;
	try {
		stat = readFileSync(`/proc/${pid}/stat`, "utf8");
	} catch {
		// The process exited since the folder was listed.
		return undefined;
	}
	// The command's name sits in brackets and may hold spaces or brackets
	// itself, so the fields are read after its last closing bracket:
	// state, parent, then the group.
	const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
	const group = Number(fields[2]);
	return Number.isInteger(group) ? group : undefined;
}

/** The bytes `pid` has read and written, or undefined if unreadable. */
function ioOf(pid: number): number | undefined {
	let io: string;
	try {
		io = readFileSync(`/proc/${pid}/io`, "utf8");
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
