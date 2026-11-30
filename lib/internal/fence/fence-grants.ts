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
 */

import type { MachineGrants } from "../sandbox/machine-grants.ts";

/** The folder the fence lays its own devices in. */
const DEVICES = "/dev";

/**
 * The entries of `grants` that lie in `runtimeDir`, in its plainest form
 * as `fenceRuntimeDir` gives it, or in `/dev`, which the fence empties
 * and lays afresh, so they are bound back.
 */
export function grantsTheFenceHides(
	grants: MachineGrants,
	runtimeDir: string | undefined,
): MachineGrants {
	const hidden = [DEVICES, ...(runtimeDir ? [runtimeDir] : [])];
	const hides = (path: string) =>
		hidden.some((folder) => path === folder || path.startsWith(`${folder}/`));
	return {
		read: grants.read.filter(hides),
		write: grants.write.filter(hides),
	};
}
