/**
 * Asks the machine's node how the sessions trees were cut for stand,
 * for whatever takes trees whose owners have ended
 * (lib/core/work/node-stands.ts). Nothing is asked yet.
 */

import type { Exec } from "../../lib/core/exec/index.ts";
import type { UseSigns } from "../../lib/core/work/in-use.ts";

/** What the reading stands on, each its own on this machine by default. */
export interface NodeReading {
	/** Runs the node's reader. */
	exec?: Exec;
	/** The worker socket of each realm's node this machine runs. */
	sockets?: () => readonly string[];
	/** The folder of tree records the reader is given. */
	records?: string;
	/** The folder holding each quest's scratch folder. */
	workspaces?: string;
	/** The time now, in milliseconds since the epoch. */
	now?: () => number;
}

/** The node's signs of a tree in use. None is read yet. */
export function nodeSigns(
	_reading: NodeReading = {},
): Required<Pick<UseSigns, "nodeStands" | "leftAlive">> {
	return {
		nodeStands: async () => ({ stands: new Map() }),
		leftAlive: async () => new Set<string>(),
	};
}
