/**
 * A session starting as a peer: what every start resets and reads of
 * its log, then each piece of a start in its order, its presence,
 * what it picks up again, its hearing, its looks and its catch-up.
 */

import {
	hosted,
	sessionKeyOf,
	sessionOwner,
} from "../../../lib/core/session/index.ts";
import { sessionOpened } from "../../../lib/internal/carry/under-way.ts";
import { startTurnedAway } from "../../../lib/internal/carry/went.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { tellAwaited } from "../../../lib/internal/priority/awaited.ts";
import { questWorkspacesRoot } from "../../../lib/internal/quest/workspace/workspace-root.ts";
import { sessionLeft } from "../../../lib/internal/session/left.ts";
import { carriedBy } from "../../../lib/internal/session/rollover.ts";
import {
	awayForNow,
	turnedAway,
} from "../../../lib/internal/session/turned-away.ts";
import { writerHold } from "../../../lib/internal/session/writer-hold.ts";
import { carryLeases } from "../../../lib/mesh/lease.ts";
import { nodeSocket } from "../../../lib/mesh/node.ts";
import { MESH_CARRY } from "../../../lib/mesh/own-window.ts";
import { keepPresent, whenPresent } from "../../../lib/mesh/present.ts";
import { createReadFront } from "../../../lib/mesh/reading.ts";
import { markCarriedStill } from "../carrying.ts";
import { type Entry, leftToIn } from "../glances.ts";
import { keptOffIn, quietIn } from "../quiet.ts";
import { uncountedToldIn } from "../uncounted-told.ts";
import { carryLooks, carryOwnChanges } from "./bus.ts";
import type { Handing } from "./handing.ts";
import type { Hearing } from "./hearing.ts";
import type { HeavyWork } from "./heavy.ts";
import { isEphemeral, MESH_ENV, type MeshState } from "./mesh.ts";
import type { SensingLoad } from "./sensing.ts";
import { catchUpAtStart } from "./start-catch-up.ts";
import { hearAfresh } from "./start-hearing.ts";
import { pickUpKept } from "./start-kept.ts";
import { keepLooksClock } from "./start-looks.ts";
import { presenceAtStart } from "./start-presence.ts";
import type { Steerer } from "./steerer.ts";
import type { Waits } from "./waits.ts";

/** The name the mesh carries its peer's session under across a rollover. */
export const CARRY_NAME = MESH_CARRY;

/**
 * Where the node serves, read from `env` alone. Made out here because
 * the connection keeps it past this load, and a closure made in
 * session_start would keep that session and its harness with it.
 */
function nodeAt(env: NodeJS.ProcessEnv): () => string | undefined {
	return () => nodeSocket(env);
}

/**
 * Whether a start on `started`'s session is turned away as carried to
 * another machine: marked so by the start that turned it away, or, for
 * an extension that starts before that one, by what its carry left
 * here, read as that one reads it. A reload goes by the mark alone, as
 * that one passes a reload by: a session opened here before its carry
 * is a peer until that carry has carried (carrying.ts), so one
 * reloaded after it has carried, its close not landed, is no peer
 * either. While its carry is under way yet it is the session it was,
 * marked only for now, and a peer as before: a host's conversation
 * closed part-way and opened again would else be left open and unheard
 * by a carry that then failed.
 */
function carriedAway(
	env: NodeJS.ProcessEnv,
	started: MeshState["ctx"] & object,
	reload: boolean,
): boolean {
	const session = started.sessionManager.getSessionId();
	if (turnedAway(session) !== undefined && !awayForNow(session)) return true;
	if (reload) return false;
	const away = startTurnedAway({
		workspaces: questWorkspacesRoot(),
		session,
		here: thisMachine(env),
		log: started.sessionManager.getSessionFile(),
		env,
		now: Date.now(),
	});
	return away !== undefined;
}

/** The session a rolled-over log carried on from, as the mesh carried it. */
function previousSession(carried: unknown): string | undefined {
	const session = (carried as { session?: unknown } | undefined)?.session;
	return typeof session === "string" && session !== "" ? session : undefined;
}

/** Make this peer anew as each session starts. */
export function onSessionStart(
	m: MeshState,
	f: Waits & Handing & Steerer & Hearing & HeavyWork & SensingLoad,
) {
	m.pi.on("session_start", async (event, started) => {
		if (isEphemeral(started.sessionManager) || m.env[MESH_ENV] === "off") {
			return;
		}
		// A session this process rolled away from, started again, is no
		// peer: on 3 November one caught up on 13 messages the live
		// session it had become never got (lib/internal/session/left.ts).
		if (sessionLeft(started.sessionManager.getSessionId())) return;
		// A plain pi on a log a host holds ends at once, and its peer is
		// the host's: on 10 November one wrote its pid over it.
		if (!hosted() && (await writerHold(started.sessionManager.getSessionId())))
			return;
		// One a host closed part-way through its carry and opened again
		// lost its mark with that close, and takes nothing still.
		markCarriedStill(started.sessionManager.getSessionId());
		// A start on a session carried to another machine is turned away
		// (carried-away-workflow), and is no peer meanwhile: it would catch
		// up on what the session's copy there is owed, and start a turn on
		// it over the old log.
		if (carriedAway(m.env, started, event.reason === "reload")) return;
		m.ctx = started;
		// A front of its own before anything here waits, so a catch-up an
		// earlier start left reading knows itself overtaken from now on,
		// and neither takes nor says it caught up for this one.
		m.front = createReadFront();
		// Opened again in a host since its close, a carry still running from
		// before holds it until this opening closes (PV3TE0's round 10, F1).
		sessionOpened(sessionKeyOf(started));
		m.unhearKeys?.();
		m.unhearKeys = started.hasUI
			? started.ui.onTerminalInput((data) => {
					m.keyedAt = Date.now();
					m.screen.heard(m.peer, data, m.keyedAt);
					return undefined;
				})
			: undefined;
		// A held session is shown by whichever terminal joins it, and a
		// resize is the one sign of a join (terminal-modes-widget). A host
		// keeps its conversations' windows, which resize no process.
		m.unhearResize?.();
		m.unhearResize = undefined;
		if (started.hasUI && !hosted()) {
			const resized = () => m.screen.shownAnew(m.peer);
			process.stdout.on("resize", resized);
			m.unhearResize = () => process.stdout.off("resize", resized);
		}
		m.startCaughtUp = false;
		m.turnAsked = false;
		m.handedNow = 0;
		m.turnHeld = false;
		// The node hears this process end the moment it does, crash or
		// not; a reload keeps the one connection it already holds.
		keepPresent(nodeAt(m.env));
		f.askFlows();
		m.unhearPresent?.();
		m.unhearPresent = whenPresent(f.askFlows);
		// Named on its presence so others can ask the machine whether this
		// peer is still there; a peer the machine will not name is taken
		// as there, which only costs a sender a line.
		const owner = await sessionOwner(started).catch(() => undefined);
		const branch = (started.sessionManager.getBranch?.() ??
			[]) as readonly Entry[];
		const session = sessionKeyOf(started);
		// A log rolled over into a fresh one carries on as the same peer.
		const previous = previousSession(carriedBy(branch, CARRY_NAME));
		if (previous) {
			carryLeases(m.board, previous, session);
			carryOwnChanges(m, previous, session);
		}
		// Its looks are handed on off the thread, and only the first word
		// of its looks waits on that: a folder that never reads back
		// holds no start. Its clock is given the handing on to try again.
		const header = started.sessionManager.getHeader?.();
		const hand = previous
			? () => carryLooks(m, previous, session, { branch, header })
			: undefined;
		const handing = hand ? { first: hand(), again: hand } : undefined;
		await f.countLive();
		m.untellAwaited?.();
		m.untellAwaited = tellAwaited(f.awaited);
		// Said already before a reload is not said again.
		m.leftTo = leftToIn(branch);
		// Nor is what the node's reply said of groups it doesn't count.
		m.workerLink?.uncountedTold(uncountedToldIn(branch));
		m.quiet = quietIn(branch);
		m.keptOff = keptOffIn(branch);
		f.showQuiet();
		m.signed = undefined;
		const peer = presenceAtStart(m, started, {
			branch,
			session,
			owner,
			previous,
		});
		// A focus report that came before it was on the mesh again.
		m.screen.onMesh(peer);
		// Watches other extensions run may ask this load's watcher from
		// here on (sensing.ts).
		f.startSensing();
		// In the handler's order, which the pieces lean on: what is picked
		// up again is said before the hearing forgets what was seen and
		// keeps a hub anew.
		pickUpKept(m, f, started, branch, peer);
		hearAfresh(m, f, started, branch);
		keepLooksClock(m, peer, handing);
		catchUpAtStart(m, f, started, peer);
		f.identity();
		void m.tidy();
		if (started.hasUI) {
			const groups =
				peer.groups.length > 0 ? `, in ${peer.groups.join(", ")}` : "";
			started.ui.notify(
				`Mesh: this peer is ${peer.addresses.join(" or ")}${groups}`,
				"info",
			);
		}
	});
}
