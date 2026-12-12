/**
 * The clock a start sets over the person's looks: those whose change
 * or quest ended are resolved, asks follow what they are of, and what
 * every quest has waiting is swept, and what the person said of
 * themselves in a seat on another machine is taken as this machine's
 * word.
 */

import { withSession } from "../../../lib/core/session/index.ts";
import { takeSeatsWord } from "../../../lib/internal/away/from-seats.ts";
import { onRoom } from "../../../lib/internal/away/room.ts";
import { singleFlight } from "../../../lib/internal/process/single-flight.ts";
import { loadedQuest } from "../../../lib/mesh/address.ts";
import { census } from "../../../lib/mesh/liveness.ts";
import type { HandedOn } from "../../../lib/mesh/looks/handed-on.ts";
import { looksListed } from "../../../lib/mesh/looks/looks.ts";
import type { Peer } from "../../../lib/mesh/peer.ts";
import { questEnded } from "../../../lib/mesh/presence.ts";
import { seatsSaying } from "../../../lib/mesh/presence-person.ts";
import { endLooksThrough, lowerLook } from "../look-want.ts";
import { endPickedLook, looksSays, sayListedLooks } from "../looks-clock.ts";
import { markOwnerRunning } from "../wait.ts";
import { keepLooksFor, LOOKS_CHECK_MS } from "./looks.ts";
import { looksTriedAgain } from "./looks-again.ts";
import type { MeshState } from "./mesh.ts";
import { askAboutThisQuests } from "./own-landed.ts";
import { sweepWaits } from "./waits-swept.ts";

/** The looks from before a rollover, as a start hands them to its clock. */
interface LooksHanding {
	/**
	 * The handing on its start began: how many were handed on and how
	 * many stayed, or nothing where it failed whole.
	 */
	readonly first: Promise<HandedOn | undefined>;
	/** The same handing on, begun again. */
	readonly again: () => Promise<HandedOn | undefined>;
}

/**
 * Set the clock anew for `peer`, where this machine keeps looks.
 * `handing` is what its start still hands it, the looks from before a
 * rollover, answering how many stayed behind: the first word of its
 * looks waits on it, and no tick does. Those that stayed are tried
 * again at each tick, by a try of their own that holds no tick up. The
 * session is told of them only where this clock still stands by then,
 * so one that ended meanwhile, or another started in its place, is
 * told nothing.
 */
export function keepLooksClock(
	m: MeshState,
	peer: Peer,
	handing?: LooksHanding,
): void {
	clearInterval(m.looksClock);
	const looksDir = m.paths.looks;
	if (looksDir) {
		const asking = peer.session;
		const questsDir = m.paths.quests;
		// A tick that comes while the last still reads is passed over.
		const keeping = singleFlight<string, void>();
		/** The session and the quest it has loaded now. */
		const holding = () => {
			const quest = loadedQuest(asking, m.paths.sessions);
			return { session: asking, ...(quest ? { quest } : {}) };
		};
		// A quest ended in another session, or before this one began.
		const ended = (one: string) => questEnded(questsDir, one);
		// A look that also stands as a want ends with it, both ways
		// (look-want.ts): a pick on the want ends the look through this
		// start's peer, and a look a tick finds ended lowers its want.
		const lower = (kind: string, target: string, showing?: number) =>
			withSession(asking, () => lowerLook(kind, target, undefined, showing));
		withSession(asking, () =>
			endLooksThrough((look, given) =>
				endPickedLook(peer, looksDir, holding(), look, given),
			),
		);
		// What the start's handing on leaves behind, tried again.
		const left = handing ? looksTriedAgain(m.pi, handing.again) : undefined;
		m.looksClock = setInterval(() => {
			const owner = holding();
			// Shutdown clears the clock, and a new start replaces it.
			const clock = m.looksClock;
			const stands = () => m.looksClock === clock;
			// A call that lays a look while this tick reads says its own.
			const before = looksSays(peer);
			keeping(looksDir, () =>
				keepLooksFor(
					m.pi,
					looksDir,
					owner,
					ended,
					stands,
					m.presences,
					(held) => sayListedLooks(peer, looksDir, owner, held, before, lower),
				),
			).catch(() => {
				// The looks unreadable now: kept again on the next tick.
			});
			// Outside the ticks' one flight, so a try that is slow to list
			// the folder passes no tick over.
			left?.tick(stands).catch(() => {
				// It could not be tried now: tried again on the next tick.
			});
			// What he said of himself in a seat on another machine is this
			// machine's word once read here; a room keeps no word.
			if (!onRoom()) {
				Promise.resolve(m.presences.listed())
					.then((all) => takeSeatsWord(seatsSaying(all)))
					.catch(() => {
						// Unreadable now: read again on the next tick.
					});
			}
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
		// A start, a reload and a rollover each make a peer that holds no
		// looks, so those that stand are said now and not a tick from now:
		// read off the thread, and none of a quest that has ended, which
		// the first tick resolves.
		const clock = m.looksClock;
		const first = async () => {
			// Waited on outside the ticks' one flight, so a handing on that
			// never ends passes no tick over.
			const handed = await handing?.first;
			if (m.looksClock !== clock) return;
			left?.began(handed);
			const before = looksSays(peer);
			await keeping(looksDir, async () => {
				const listed = await looksListed(looksDir);
				if (m.looksClock !== clock) return;
				const standing = listed.filter(
					(look) => look.quest === undefined || !ended(look.quest),
				);
				sayListedLooks(peer, looksDir, holding(), standing, before);
			});
		};
		first().catch(() => {
			// The looks unreadable now: said at the first tick.
		});
	}
}
