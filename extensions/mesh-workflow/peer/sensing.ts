/**
 * The session's sense watcher, announced on pi's bus for the watches
 * other extensions run: a watch of a change's checks asks the node for
 * word of the change through this session's senses rather than reading
 * its forge on a clock (`lib/mesh/sense-watch.ts`).
 *
 * A watch outlives the load that began it: a reload makes the peer
 * anew, and a watch begun before still ends, lowering its sense, under
 * the load that is gone. So a watcher reaches the peer through a slot
 * each load points at its own, never through the peer it began with,
 * whose presence a later write would put back as it stood then. The
 * slot is pointed as the session's peer is made (`start.ts`).
 */

import {
	type SessionRef,
	sessionSlot,
} from "../../../lib/core/session/index.ts";
import {
	announceSenseWatcher,
	createSenseWatcher,
	type SenseWatcher,
	type SensingCell,
} from "../../../lib/mesh/sense-watch.ts";
import { commandTray } from "../../../lib/mesh/sensed.ts";
import type { MeshState } from "./mesh.ts";

/** The slot keeping how a session's watchers reach its peer. */
const SENSING_SLOT = "agentic-harness.mesh-workflow.sensing.v1";

/** The session's peer as its newest load holds it. */
interface Sensing {
	cell?: () => SensingCell | undefined;
	/** The session's address, for the tray's command. */
	address?: () => string | undefined;
	/** The session's id, which a host's node tells its sessions apart by. */
	session?: () => string | undefined;
}

/** What announcing the watcher gives the part that makes the peer. */
export interface SensingPointed {
	/** Point the session's watchers at this load's peer, once it is made. */
	pointSensing(session: SessionRef): void;
}

/** Announce this session's watcher to whatever asks on its bus. */
export function announceSensing(m: MeshState): SensingPointed {
	let sensing: Sensing | undefined;
	const pointSensing = (session: SessionRef): void => {
		sensing = sessionSlot<Sensing>(SENSING_SLOT, session, () => ({}));
		sensing.cell = () => m.peer;
		sensing.address = () => m.peer?.signature;
		sensing.session = () => m.peer?.session;
	};
	if (!m.pi.events) return { pointSensing };
	let watcher: SenseWatcher | undefined;
	announceSenseWatcher(m.pi.events, () => {
		// Pointed as the peer is first made; once the session has ended, a
		// watch is told it has no address rather than given no watcher.
		const through = sensing;
		if (through === undefined) return undefined;
		watcher ??= createSenseWatcher({
			cell: () => through.cell?.(),
			tray: commandTray(
				() => through.address?.(),
				() => through.session?.(),
			),
		});
		return watcher;
	});
	return { pointSensing };
}
