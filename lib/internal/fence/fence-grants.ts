/**
 * What a machine grants that the agent fence would hide.
 *
 * The fence lays the whole disk writable, then empties the session's
 * runtime folder and lays its own `/dev`; so of a machine's grants
 * (`../sandbox/machine-grants.ts`), only those in one of those two are
 * missing inside it. A World node keeps its Delta token in the worker's
 * runtime folder and grants it, and grants `/dev/kvm`: without them a
 * fenced lane's git finds no credential for Delta and asks for a name.
 * Everything else a grant names the fence already shows as it is, and
 * binding it again, read-only, would take from a fenced command what it
 * writes today, such as a repository's packed refs.
 *
 * Of the runtime folder, a grant is bound back only below it, never the
 * folder itself, which would undo its emptying, and never one that is,
 * holds or lies in a door the fence keeps out (`NEVER_THROUGH`) or the
 * GitHub door's sessions, where every session's folder lies. The fence
 * lays the grants before its own doors, so a door it lays wins.
 *
 * Of `/dev`, a grant is bound back only below it, never `/dev` itself,
 * which would lay the host's every device back, and never in a folder
 * the fence lays there of its own: `/dev/dri`, where it lays the render
 * nodes and keeps out the card nodes (`fence-gpu.ts`), and its own
 * terminals and shared memory. A granted folder of devices is left out
 * where it's laid (`grantArgs`), since a folder brings whatever is in it.
 */

import type { MachineGrants } from "../sandbox/machine-grants.ts";
import { NEVER_THROUGH } from "./fence.ts";
import { GITHUB_SESSIONS } from "./fence-github.ts";

/** The folder the fence lays its own devices in. */
const DEVICES = "/dev";

/** The fence's own folders in `/dev`, as paths from it. */
const OWN_DEVICES: readonly string[] = ["dri", "pts", "shm"];

/** What the fence keeps out of the runtime folder, as paths from it. */
const KEPT_OUT: readonly string[] = [
	...NEVER_THROUGH.filter((name) => !name.startsWith("/")),
	GITHUB_SESSIONS,
];

/**
 * Whether `path`, a path from the runtime folder, is, holds or lies in
 * `name`, whose trailing `*` stands for any rest of its last part.
 */
function meets(path: string, name: string): boolean {
	const starred = name.endsWith("*");
	const stem = starred ? name.slice(0, -1) : name;
	const within = starred
		? path.startsWith(stem)
		: path === stem || path.startsWith(`${stem}/`);
	return within || stem.startsWith(`${path}/`);
}

/**
 * The entries of `grants` that lie below `runtimeDir`, in its plainest
 * form as `fenceRuntimeDir` gives it, and meet nothing the fence keeps
 * out there, or in `/dev`, which the fence empties and lays afresh, so
 * they are bound back.
 */
export function grantsTheFenceHides(
	grants: MachineGrants,
	runtimeDir: string | undefined,
): MachineGrants {
	const inRuntime = (path: string) => {
		if (!(runtimeDir && path.startsWith(`${runtimeDir}/`))) return false;
		const from = path.slice(runtimeDir.length + 1);
		return !KEPT_OUT.some((name) => meets(from, name));
	};
	const inDevices = (path: string) => {
		if (!path.startsWith(`${DEVICES}/`)) return false;
		const from = path.slice(DEVICES.length + 1);
		return from !== "" && !OWN_DEVICES.some((name) => meets(from, name));
	};
	const hides = (path: string) => inDevices(path) || inRuntime(path);
	return {
		read: grants.read.filter(hides),
		write: grants.write.filter(hides),
	};
}
