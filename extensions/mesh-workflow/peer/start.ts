/**
 * A session starting as a peer: its presence, leases and clocks, a fresh
 * watch on the mesh, and a catch-up on what it missed.
 */

import {
	type FoundClassifier,
	findClassifier,
} from "../../../lib/classifier/jev.ts";
import {
	hosted,
	sessionCwd,
	sessionEnv,
	sessionKeyOf,
	sessionOwner,
} from "../../../lib/core/session/index.ts";
import { fenceKindOf } from "../../../lib/internal/carry/fence.ts";
import { sessionOpened } from "../../../lib/internal/carry/under-way.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { tellAwaited } from "../../../lib/internal/priority/awaited.ts";
import { singleFlight } from "../../../lib/internal/process/single-flight.ts";
import { isPersonWords } from "../../../lib/internal/session/driven.ts";
import { sessionLeft } from "../../../lib/internal/session/left.ts";
import { carriedBy } from "../../../lib/internal/session/rollover.ts";
import { showWants } from "../../../lib/internal/session/wants.ts";
import { writerHold } from "../../../lib/internal/session/writer-hold.ts";
import { settledWithin } from "../../../lib/internal/settled.ts";
import { waitsOf } from "../../../lib/jobs/waits.ts";
import { loadedQuest } from "../../../lib/mesh/address.ts";
import { MESH_SESSION_ENV } from "../../../lib/mesh/hand.ts";
import { landingKeeper } from "../../../lib/mesh/landing-history.ts";
import { carryLeases, ownLeases } from "../../../lib/mesh/lease.ts";
import { ledAreasAt } from "../../../lib/mesh/led-areas.ts";
import { census } from "../../../lib/mesh/liveness.ts";
import {
	ownChangesBeside,
	proposingQuest,
} from "../../../lib/mesh/looks/own-changes.ts";
import { nodeSocket, tiesAt } from "../../../lib/mesh/node.ts";
import { localPeer } from "../../../lib/mesh/peer.ts";
import {
	MOST_GROUPS,
	questEnded,
	windowTitle,
} from "../../../lib/mesh/presence.ts";
import { keepPresent, whenPresent } from "../../../lib/mesh/present.ts";
import { createReadFront } from "../../../lib/mesh/reading.ts";
import { KEEP_MS } from "../../../lib/mesh/retention.ts";
import { ownerLinesAt, ownersFile } from "../../../lib/mesh/subjects.ts";
import { usageFromLog } from "../../../lib/mesh/usage.ts";
import { heldAgain, keptIn } from "../../../lib/mesh/worker-leases.ts";
import {
	heldBefore,
	keptWaits,
	PRESENCE_KEPT,
	presenceKeptIn,
} from "../../../lib/mesh/worker-presences.ts";
import { JUDGE_MS, SLOW_LOOKUP } from "../../../lib/prose/claims.ts";
import { identifyCurrentTerminal } from "../../../lib/terminal/resolve.ts";
import type { TerminalSessionHandle } from "../../../lib/terminal/types.ts";
import { createActs } from "../acts.ts";
import { CATCH_UP_FAILED } from "../delivery.ts";
import { type Entry, handedIn, leftToIn, saidIn } from "../glances.ts";
import { hostedPresence } from "../in-place.ts";
import { keptOffIn, quietIn } from "../quiet.ts";
import { keepHub } from "../tools/above.ts";
import { uncountedToldIn } from "../uncounted-told.ts";
import { markOwnerRunning, settleFromVerdicts } from "../wait.ts";
import { carryOwnChanges, keepOwnChanges } from "./bus.ts";
import type { Handing } from "./handing.ts";
import type { Hearing } from "./hearing.ts";
import type { HeavyWork } from "./heavy.ts";
import { keepLooksFor, LOOKS_CHECK_MS } from "./looks.ts";
import {
	isEphemeral,
	MESH_CLASSIFIER_ENV,
	MESH_ENV,
	type MeshState,
} from "./mesh.ts";
import type { SensingLoad } from "./sensing.ts";
import type { Steerer } from "./steerer.ts";
import type { Waits } from "./waits.ts";
import { sweepWaits } from "./waits-swept.ts";

/**
 * How far back a peer that has never read anything catches up.
 *
 * An hour rather than everything: what was said before then was said
 * to peers that were there, and a new one handed a day of other peers'
 * coordination has nothing to do with it but read it.
 *
 * One that starts paused was there before, and no message wakes a peer
 * that parked paused (parked.ts), so this catch-up alone reads what was
 * put to it meanwhile. Its marker is let go with the messages it names,
 * a week on, so with none it reaches back as far as a message is kept.
 */
const FIRST_CATCH_UP_MS = 60 * 60 * 1000;

/** The name the mesh carries its peer's session under across a rollover. */
export const CARRY_NAME = "mesh";

/** What a session is told when its work sets joined groups aside. */
export const SET_ASIDE = "mesh-set-aside";

/**
 * What a session is told of the joined `groups` a refresh set aside: it
 * hears none of them now, and why, and that they come back by themselves.
 */
export function setAsideSaid(groups: readonly string[]): string {
	return `This peer set aside ${groups.join(", ")}, which it joined: its work's groups now leave no room among the ${MOST_GROUPS} a peer may be in, so it hears nothing there until there is room again, when the set-aside groups that sort first come back by themselves. mesh_groups says what it is in; mesh_leave lets go of a group it no longer works on.`;
}

/** The session a rolled-over log carried on from, as the mesh carried it. */
/**
 * Where the node serves, read from `env` alone. Made out here because
 * the connection keeps it past this load, and a closure made in
 * session_start would keep that session and its harness with it.
 */
function nodeAt(env: NodeJS.ProcessEnv): () => string | undefined {
	return () => nodeSocket(env);
}

function previousSession(carried: unknown): string | undefined {
	const session = (carried as { session?: unknown } | undefined)?.session;
	return typeof session === "string" && session !== "" ? session : undefined;
}

/**
 * The terminal window this session runs in, for its presence, or nothing
 * when no driver names one. A driver that fails to say costs only the
 * field: the desktop then finds this peer by its title, as before.
 */
function terminalOf(): { terminal?: TerminalSessionHandle } {
	try {
		const terminal = identifyCurrentTerminal();
		return terminal ? { terminal } : {};
	} catch {
		return {};
	}
}

/** Make this peer anew as each session starts. */
export function onSessionStart(
	m: MeshState,
	f: Waits & Handing & Steerer & Hearing & HeavyWork & SensingLoad,
) {
	m.pi.on("session_start", async (_event, started) => {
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
			? started.ui.onTerminalInput(() => {
					m.keyedAt = Date.now();
					return undefined;
				})
			: undefined;
		m.startCaughtUp = false;
		m.turnAsked = false;
		m.handedNow = 0;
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
		const host = hosted();
		m.hostKey = host?.key;
		// When the host opened this conversation, or reloaded it: a hosted
		// owner started long before, so the desktop reads this in place of
		// its start (XY9H5C [0181324d], 4 December).
		const openedAt = Date.now();
		// Where the node keeps the folder it removed this session's file
		// as its last connection closed, so its log says where it was.
		const kept = m.nodeKeepsPresence()
			? presenceKeptIn(branch, session, thisMachine(m.env))
			: undefined;
		// Taken once: a runtime that dies keeping nothing must not start
		// again from what the shutdown before it kept.
		if (m.nodeKeepsPresence() && keptWaits(branch)) {
			try {
				m.pi.appendEntry(PRESENCE_KEPT, { taken: new Date().toISOString() });
			} catch {
				// With no log to write to, none was kept there either.
			}
		}
		m.peer = localPeer({
			live: () => m.live,
			session,
			cwd: sessionCwd(started),
			records: m.paths,
			presences: heldBefore(m.presences, session, kept),
			// Read at each publish, so the desktop matches this peer's
			// window by its exact title after a quest renames the session.
			title: () =>
				windowTitle(
					started.sessionManager.getSessionName(),
					started.sessionManager.getCwd(),
				),
			...(owner ? { owner } : {}),
			...(host
				? {
						hosted: hostedPresence(
							host.key,
							session,
							started.sessionManager.getSessionFile(),
							openedAt,
							m.env,
						),
					}
				: {}),
			...(previous ? { previous } : {}),
			...terminalOf(),
			// Kept a month past the presence, for the desktop's Landed, each
			// change credited to the quest that proposed it where this machine's
			// record of proposals says (looks/own-changes.ts).
			history: landingKeeper(m.paths.mesh, {
				proposerOf: (url) =>
					m.paths.looks
						? proposingQuest(ownChangesBeside(m.paths.looks), url)
						: undefined,
			}),
			// Which mycelium matches against the machine it carries to.
			fence: fenceKindOf(m.env),
			// Its background commands hold heavy leases (leases/heavy-calls.ts),
			// so a node can tell an idle session from one an older harness runs.
			leases: { background: true },
			// The subjects it owns by the machine's config, read at each refresh so
			// a switch rewriting them is said with the next (subjects.ts).
			owners: () => ownerLinesAt(ownersFile(m.env)),
			// The areas its quest led in the machine's landings, kept beside them.
			ledAreas: (quest) => ledAreasAt(m.paths.mesh, quest),
			// A scope gained in the background, as a tree or a quest, can leave
			// no room for groups it joined, so it is told it no longer hears
			// them rather than finding out only from mesh_groups. Steered, it
			// waits for a run's tool calls to finish and starts no turn while
			// the session is idle, as it asks nothing of it now.
			onSetAside: (groups) =>
				m.pi.sendMessage(
					{
						customType: SET_ASIDE,
						content: setAsideSaid(groups),
						display: true,
					},
					{ deliverAs: "steer" },
				),
		});
		// Watches other extensions run may ask this load's watcher from
		// here on (sensing.ts).
		f.startSensing();
		for (const want of m.wanting.values()) m.peer.want(want);
		if (m.strip?.session === m.peer.session) m.peer.setStrip(m.strip.strip);
		// A move asked before a reload goes on waiting for the session.
		if (m.peer.moving) m.moving.look();
		// Read from the log pi holds, so the cutover need read no log.
		if (branch.some(isPersonWords)) m.peer.setDriven();
		// Today's usage, carried in its last presence or counted from its log.
		if (!m.peer.usage) {
			m.peer.setUsage(usageFromLog(branch, new Date()));
		}
		// The jobs its host noted before this peer was made, as at a reload.
		if (m.pi.events) {
			const waits = waitsOf(m.pi.events, m.peer.session);
			if (waits) m.peer.setWaits(waits);
		}
		m.hideWants?.();
		m.hideWants = showWants();
		for (const landing of m.unlanded.splice(0)) m.peer.landed(landing);
		for (const event of m.undone.splice(0)) m.peer.did(event);
		const proposed = m.unproposed.splice(0);
		if (proposed.length > 0) keepOwnChanges(m, proposed);
		// A line a hand laid before anything watched its folder.
		m.sayHandLines();
		if (m.onNoModelUntold) f.tellNoModel(m.onNoModelUntold);
		if (m.waiting) {
			settleFromVerdicts(m.waiting);
			markOwnerRunning(m.waiting, true);
			// The first look learns what waits; what settles after is told.
			try {
				m.settleWatch?.settled();
			} catch {
				// A file being replaced: the next change this session makes looks again.
			}
			f.watchSettled();
		}
		// Named to whatever this process starts, so a subagent knows whose
		// hands it is.
		if (hosted()) sessionEnv(started).set(MESH_SESSION_ENV, m.peer.session);
		else m.env[MESH_SESSION_ENV] = m.peer.session;
		m.glances.recover(branch);
		m.damper.recover(saidIn(branch));
		m.acts?.stop();
		m.acts = createActs(m.peer.session, m.settling, (waiting) => {
			void f.settled(waiting);
		});
		m.resumes?.stop();
		m.resumes = createActs(m.peer.session, m.settling, f.resumed);
		// Its holds and waits outlive a reload; what a run claimed does not.
		// Where a node keeps its lease file, the node took that away as the
		// last connection closed, so its log says what it held.
		m.own = m.workerLink
			? heldAgain(m.board, m.peer.session, keptIn(branch, m.peer.session))
			: ownLeases(m.board, m.peer.session);
		// Restored after a reboot, nothing it claimed is under way.
		m.leasing.forgetEarlierBoots();
		for (const event of m.unowned.splice(0)) f.claim(event);
		for (const [toolCallId, jobId, label] of m.takenUnowned.splice(0))
			f.heavyCalls.takenUp(toolCallId, jobId, label);
		clearInterval(m.waitClock);
		m.waitClock = undefined;
		f.watchWaits();
		// Looked for once a session, not once a message, and not waited
		// on: a message judged before it is found waits for it, briefly.
		const finding = findClassifier(
			started,
			m.env[MESH_CLASSIFIER_ENV],
			MESH_CLASSIFIER_ENV,
		).catch(
			(error): FoundClassifier => ({
				ok: false,
				reason: error instanceof Error ? error.message : String(error),
			}),
		);
		// Waited on no longer than JUDGE_MS from the session's start, so a
		// lookup that hangs costs the first sends that, not every send.
		const capped = settledWithin(finding, JUDGE_MS).then(
			(found): FoundClassifier => found ?? { ok: false, reason: SLOW_LOOKUP },
		);
		m.classifier = capped;
		// A lookup that ends late is read from then on, unless another
		// session has looked since; a reason it gives is its own, so it is
		// said once in its turn.
		void finding.then((found) => {
			if (m.classifier !== capped) return;
			m.classifier = Promise.resolve(found);
		});
		// A peer reads afresh: what another session took is not this one's,
		// and what this one handed over before a reload its entries say.
		m.seen.clear();
		m.left.clear();
		m.unjudgedSaid.clear();
		for (const id of handedIn(branch)) m.seen.add(id);
		// Watching before looking, so what lands between the two is heard
		// by one of them, and seen keeps it to once.
		m.stopWatching?.();
		m.stopWatching = undefined;
		try {
			m.stopWatching = m.transport.watch((id) => {
				const message = f.hear(id);
				if (message) void f.route([message]);
			});
		} catch (error) {
			// A transport that cannot be watched leaves this peer slow to
			// hear, which nothing else would show.
			if (started.hasUI) {
				started.ui.notify(
					`Mesh: cannot watch for messages (${error instanceof Error ? error.message : String(error)}), so this session looks for them once a minute instead.`,
					"warning",
				);
			}
		}
		clearInterval(m.lookClock);
		m.lookClock = setInterval(f.lookAgain, m.lookAgainMs);
		m.lookClock.unref?.();
		// Where the mesh's own tells and notices go on a quest with no
		// mark, found now and kept, since they are said without waiting. A
		// finding kept for want of anyone to hear it is told once one is.
		m.hub?.stop();
		m.hub = keepHub(
			() =>
				m.peer
					? {
							peer: m.peer,
							presences: m.presences,
							ties: () => tiesAt(nodeSocket(m.env), m.peer?.addresses ?? []),
						}
					: undefined,
			{
				...m.hubTiming,
				found: () => {
					if (m.onNoModelUntold) f.tellNoModel(m.onNoModelUntold);
					if (m.endingsUntold.length > 0) f.tellConcluded();
				},
			},
		);
		clearInterval(m.looksClock);
		const looksDir = m.paths.looks;
		if (looksDir) {
			const asking = m.peer.session;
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
					keepLooksFor(m.pi, looksDir, owner, ended, stands, m.presences),
				).catch(() => {
					// The looks unreadable now: kept again on the next tick.
				});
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
		const reach = m.peer.paused ? KEEP_MS : FIRST_CATCH_UP_MS;
		const since =
			m.transport.lastRead(m.peer.addresses) ?? `${Date.now() - reach}`;
		m.caughtUpFrom = since;
		// Only the days a message after `since` can rest in: listing every
		// day's folder took 325 ms of a wake on 15 November, for ids then
		// passed by as read. What rests in the days before is never taken,
		// since a watcher and the minute's look list only the top.
		const front = m.front;
		const peer = m.peer;
		// Started again or ended meanwhile, this start has nothing more to say.
		const standing = () => m.front === front && m.peer === peer;
		void f
			.catchUp(since)
			// Routed whole before the start counts as caught up, as on the
			// thread before, so what waited and the look passed over come after.
			.then((missed) => f.route(missed, true))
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
		f.steer(m.paths.steer);
		f.identity();
		void m.tidy();
		if (started.hasUI) {
			const groups =
				m.peer.groups.length > 0 ? `, in ${m.peer.groups.join(", ")}` : "";
			started.ui.notify(
				`Mesh: this peer is ${m.peer.addresses.join(" or ")}${groups}`,
				"info",
			);
		}
	});
}
