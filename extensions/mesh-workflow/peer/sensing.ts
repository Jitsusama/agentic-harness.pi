/**
 * The session's sense watcher, announced on pi's bus for the watches
 * other extensions run: a watch of a change's checks asks the node for
 * word of the change through this session's senses rather than reading
 * its forge on a clock (`lib/mesh/sense-watch.ts`).
 *
 * A watcher lasts as long as its load. A watch outlives the load that
 * began it, as a checks watch does a reload, and a watcher kept with
 * it would hold a second wait on the tray beside the new load's, one
 * more for each reload, where a node allows a session four. So as its
 * session shuts down, while the peer still stands to lower senses
 * through, the watcher loses every watch, which then looks on its own
 * clock as it did before, and lowers what it said. A sense a watch
 * said and never lowered, its process killed first, is lowered as the
 * session next starts: it is marked as a watch's, and no watch of the
 * new load holds one yet.
 */

import {
	announceSenseWatcher,
	createSenseWatcher,
	type OwnSenseWatcher,
} from "../../../lib/mesh/sense-watch.ts";
import { commandTray } from "../../../lib/mesh/sensed.ts";
import { SENSED_RUNS } from "../../../lib/mesh/sensed-below.ts";
import type { MeshState } from "./mesh.ts";

/** What announcing the watcher gives the parts that make and end the peer. */
export interface SensingLoad {
	/** The session's peer is made: its watcher answers from here on. */
	startSensing(): void;
	/** The session shuts down: end its watcher while its peer stands. */
	endSensing(): void;
}

/** Announce this session's watcher to whatever asks on its bus. */
export function announceSensing(m: MeshState): SensingLoad {
	let started = false;
	let watcher: OwnSenseWatcher | undefined;
	const endSensing = (): void => {
		started = false;
		watcher?.end("the load of the session that watched it ended");
		watcher = undefined;
		// The spawner the session's reads ran below closes with it.
		SENSED_RUNS.retire(m.peer?.session);
	};
	const startSensing = (): void => {
		// A session started again with no shutdown between ends the same.
		endSensing();
		for (const one of m.peer?.senses ?? []) {
			if (one.watch) m.peer?.unsense(one.id);
		}
		started = true;
	};
	if (m.pi.events) {
		announceSenseWatcher(m.pi.events, () => {
			// Until the peer is made, and once the session has ended, no
			// watcher answers, so a watch looks on its own clock.
			if (!started) return undefined;
			watcher ??= createSenseWatcher({
				cell: () => m.peer,
				tray: commandTray(
					() => m.peer?.signature,
					() => m.peer?.session,
				),
			});
			return watcher;
		});
	}
	return { startSensing, endSensing };
}
