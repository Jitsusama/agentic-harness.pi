/**
 * The clock a start sets over the person's looks: those whose change
 * or quest ended are resolved, asks follow what they are of, and what
 * every quest has waiting is swept.
 */

import { singleFlight } from "../../../lib/internal/process/single-flight.ts";
import { loadedQuest } from "../../../lib/mesh/address.ts";
import { census } from "../../../lib/mesh/liveness.ts";
import type { Peer } from "../../../lib/mesh/peer.ts";
import { questEnded } from "../../../lib/mesh/presence.ts";
import { markOwnerRunning } from "../wait.ts";
import { keepLooksFor, LOOKS_CHECK_MS } from "./looks.ts";
import type { MeshState } from "./mesh.ts";
import { askAboutThisQuests } from "./own-landed.ts";
import { sweepWaits } from "./waits-swept.ts";

/** Set the clock anew for `peer`, where this machine keeps looks. */
export function keepLooksClock(m: MeshState, peer: Peer): void {
	clearInterval(m.looksClock);
	const looksDir = m.paths.looks;
	if (looksDir) {
		const asking = peer.session;
		const questsDir = m.paths.quests;
		// A tick that comes while the last still reads is passed over.
		const keeping = singleFlight<string, void>();
		m.looksClock = setInterval(() => {
			const quest = loadedQuest(asking, m.paths.sessions);
			const owner = { session: asking, ...(quest ? { quest } : {}) };
			// A quest ended in another session, or before this one began.
			const ended = (one: string) => questEnded(questsDir, one);
			// Shutdown clears the clock, and a new start replaces it.
			const clock = m.looksClock;
			const stands = () => m.looksClock === clock;
			keeping(looksDir, () =>
				keepLooksFor(
					m.pi,
					looksDir,
					owner,
					ended,
					stands,
					m.presences,
					(held) => peer.setLooks(held),
				),
			).catch(() => {
				// The looks unreadable now: kept again on the next tick.
			});
			// How the quest's own changes stand, for the count on its strip.
			askAboutThisQuests(m, asking);
			// An ask follows what it is of: closed once that left his
			// list, opened where it stands with none said.
			void m.asksTrue?.(ended);
			// Asks a session of this quest left as it ended come here, so
			// Needs You sends the person to one that runs.
			if (m.waiting) {
				markOwnerRunning(m.waiting, true);
				const { folder, locked } = m.waiting;
				// What every quest has waiting, once in a while by one session.
				sweepWaits({
					folder,
					session: asking,
					presences: m.presences,
					judge: census,
					ended,
					locked: (quest, change) =>
						locked ? locked(quest, change) : change(),
				}).catch(() => {
					// Unreadable or unwritable now: swept again at a later turn.
				});
			}
		}, LOOKS_CHECK_MS);
		m.looksClock.unref?.();
	}
}
