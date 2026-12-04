/**
 * Whether this process runs in a pid namespace of its own, where its
 * pid names it to nobody outside.
 *
 * A pid tells one process from another only among those that share a
 * namespace. A fenced lane is first in its own, pid 1. A pi on a cloud
 * room is started under the launcher's reaper, so every room's pi is
 * pid 2 in a namespace of its own: on 4 December each took every other
 * room's mesh line for one it had sent itself and heard none of them
 * (KP0L6A, 3c6c6b5e; the line telling this session so was itself
 * unheard).
 *
 * Linux names each pid namespace by a number, and the machine's own,
 * the one every other is made under, always has the same one
 * (`PROC_PID_INIT_INO` in the kernel's proc_ns.h). So a process whose
 * namespace reads otherwise is in one of its own. Off Linux, or where
 * /proc can't be read, the pid is taken to name its process, as before.
 */

import { readlinkSync } from "node:fs";
import { processGlobal } from "./process-global.ts";

/** How Linux names the machine's own pid namespace, on every machine. */
export const MACHINES_OWN = "pid:[4026531836]";

/** This process's pid namespace as Linux names it, or none where it can't be read. */
function namespaceHere(): string | undefined {
	try {
		return readlinkSync("/proc/self/ns/pid");
	} catch {
		// No /proc, as off Linux.
		return undefined;
	}
}

/** What a suite said this process is, over what would be read. */
const said = processGlobal<{ apart?: boolean }>("pi:pid-namespace", () => ({}));

/**
 * Whether a process with `pid`, in the namespace `named` reads, is in a
 * pid namespace of its own.
 */
export function inOwnPidNamespace(
	pid: number = process.pid,
	named: () => string | undefined = namespaceHere,
): boolean {
	if (said.apart !== undefined) return said.apart;
	if (pid === 1) return true;
	const name = named();
	return name !== undefined && name !== MACHINES_OWN;
}

/**
 * Take this process to be `apart`, in a namespace of its own, or not,
 * whatever would be read; undefined reads again. For tests, which run
 * on rooms and in fences as well as on a desktop and must read alike.
 */
export function takePidNamespaceAs(apart: boolean | undefined): void {
	if (apart === undefined) delete said.apart;
	else said.apart = apart;
}
