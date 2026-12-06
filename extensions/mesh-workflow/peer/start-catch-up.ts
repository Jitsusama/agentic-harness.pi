/**
 * A start's catch-up on what the session missed, behind the steer
 * inbox's first look, so a Pause left there holds what is caught up
 * on.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { Peer } from "../../../lib/mesh/peer.ts";
import { CATCH_UP_FAILED } from "../delivery.ts";
import type { Handing } from "./handing.ts";
import type { Hearing } from "./hearing.ts";
import type { MeshState } from "./mesh.ts";
import type { Steerer } from "./steerer.ts";

/**
 * How far back a peer that has never read anything catches up.
 *
 * An hour rather than everything: what was said before then was said
 * to peers that were there, and a new one handed a day of other peers'
 * coordination has nothing to do with it but read it.
 */
const FIRST_CATCH_UP_MS = 60 * 60 * 1000;

/**
 * Read the steer inbox first, then catch `peer` up on what it missed,
 * saying where either failed.
 */
export function catchUpAtStart(
	m: MeshState,
	f: Handing & Steerer & Hearing,
	started: ExtensionContext,
	peer: Peer,
): void {
	const since =
		m.transport.lastRead(peer.addresses) ?? `${Date.now() - FIRST_CATCH_UP_MS}`;
	m.caughtUpFrom = since;
	const front = m.front;
	// Started again or ended meanwhile, this start has nothing more to say.
	const standing = () => m.front === front && m.peer === peer;
	// A Pause left in its inbox is taken seconds from now, so what
	// waits there is read first: nothing caught up on meanwhile starts
	// a run on a session its person paused.
	f.steer(m.paths.steer, f.readWhatWasHeld);
	const left = f.pauseLeft();
	// Only the days a message after `since` can rest in: listing every
	// day's folder took 325 ms of a wake on 15 November, for ids then
	// passed by as read. What rests in the days before is never taken,
	// since a watcher and the minute's look list only the top.
	// Counted as heard and not yet handed over from the moment it is
	// taken, so no park is made while a start reads what it missed.
	void f
		.under(async () => {
			const missed = await f.catchUp(since);
			// Routed whole before the start counts as caught up, as on the
			// thread before, so what waited and the look passed over come after.
			await left;
			return f.route(missed, true);
		})
		.catch((error: unknown) => {
			// Only a throw routing what was caught up on, since one taking a
			// message holds that one alone (catchUp), or listing it: a folder
			// that won't list or a file that won't read is none, as on the
			// thread before. What it caught up on stays held, so the marker
			// holds and the next start has it. Said, rather than a rejection
			// nothing handles: in the session's log whatever the screen, and
			// on the screen where there is one.
			if (!standing()) return;
			const why = error instanceof Error ? error.message : String(error);
			m.pi.appendEntry(CATCH_UP_FAILED, { why });
			if (!started.hasUI) return;
			started.ui.notify(
				`Mesh: catching up at start failed (${why}), so some messages sent before this start may reach this session only once it starts again.`,
				"warning",
			);
		})
		.finally(() => {
			// Started again meanwhile, the new start's catch-up says when.
			if (!standing()) return;
			m.startCaughtUp = true;
			f.readWhatWaited();
			f.lookIfPassedOver();
		});
}
