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
 * namespace reads otherwise is in one of its own, as is one whose
 * namespace can't be read on Linux: taking a pid that names nobody for
 * one that does is what made rooms deaf, and the other mistake only
 * costs a process the pid half of knowing what it sent. Off Linux
 * there are no pid namespaces, and the pid names its process.
 *
 * It is wider than first in a namespace: pis that share a container
 * are told apart from each other by address alone too.
 */

import { readlinkSync } from "node:fs";
import { processGlobal } from "./process-global.ts";

/** How Linux names the machine's own pid namespace, on every machine. */
export const MACHINES_OWN = "pid:[4026531836]";

/**
 * What is known of this process's namespace: what a suite said it is,
 * over what is read, and the reading, taken once, since a process
 * never leaves the pid namespace it was started in.
 */
const said = processGlobal<{
	apart?: boolean;
	read?: { readonly name: string | undefined };
}>("pi:pid-namespace", () => ({}));

/**
 * This process's pid namespace as Linux names it, or none where it
 * can't be read, as on a Mac, which has none.
 */
export function pidNamespaceHere(): string | undefined {
	if (said.read === undefined) {
		let name: string | undefined;
		try {
			name = readlinkSync("/proc/self/ns/pid");
		} catch {
			// No /proc, as off Linux: left as nothing read.
		}
		said.read = { name };
	}
	return said.read.name;
}

/**
 * Whether a process with `pid`, whose namespace reads `name`, is in a
 * pid namespace of its own; `linux` says whether it runs where there
 * are such namespaces to read.
 */
export function isOwnPidNamespace(
	pid: number,
	name: string | undefined,
	linux: boolean,
): boolean {
	if (pid === 1) return true;
	if (name === undefined) return linux;
	return name !== MACHINES_OWN;
}

/** Whether this process is in a pid namespace of its own. */
export function inOwnPidNamespace(): boolean {
	return (
		said.apart ??
		isOwnPidNamespace(
			process.pid,
			pidNamespaceHere(),
			process.platform === "linux",
		)
	);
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
