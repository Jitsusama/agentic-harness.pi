/**
 * A peer's state as the extension loads: its transport, presences, leases
 * and the helpers that pause, move and talk for it, before any session
 * starts.
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { hosted } from "../../../lib/core/session/host.ts";
import { sessionCwd } from "../../../lib/core/session/index.ts";
import { endConversation } from "../../../lib/core/session/owner.ts";
import { stoppingFromOutside } from "../../../lib/internal/away/state.ts";
import { behindItsInstall } from "../../../lib/internal/carry/current-code.ts";
import { toThePerson } from "../../../lib/internal/carry/room-takes.ts";
import {
	type CarryHold,
	carryUnderWay,
	holdForCarry,
} from "../../../lib/internal/carry/under-way.ts";
import { packageRoot } from "../../../lib/internal/fence/installed-only.ts";
import { machineBooted } from "../../../lib/internal/machine/booted.ts";
import { everyRealmsDir } from "../../../lib/internal/paths.ts";
import { withQuestLock } from "../../../lib/internal/quest/io.ts";
import { createReloadHold } from "../../../lib/internal/reload/hold.ts";
import { sandboxName } from "../../../lib/internal/sandbox/sandbox.ts";
import { carriedEnvironment } from "../../../lib/internal/session/carried-environment.ts";
import {
	forgetUntrusted,
	leaveUntrusted,
} from "../../../lib/internal/session/carried-trust.ts";
import {
	CUT_OFF_ENTRY,
	cutByMove,
} from "../../../lib/internal/session/cut-off-record.ts";
import type { SessionEvent } from "../../../lib/internal/session/events.ts";
import type { Landing } from "../../../lib/internal/session/landings.ts";
import { writeMoveNote } from "../../../lib/internal/session/move.ts";
import { moveHolder } from "../../../lib/internal/session/move-waiting.ts";
import {
	PARK_NOW_ASK,
	type ParkNowAsk,
} from "../../../lib/internal/session/park.ts";
import { sayWriteFailed } from "../../../lib/internal/write-whole.ts";
import { findJobHost } from "../../../lib/jobs/host.ts";
import { loadedQuest } from "../../../lib/mesh/address.ts";
import type { Crossings } from "../../../lib/mesh/crossing.ts";
import { createDamper } from "../../../lib/mesh/damping.ts";
import { HAND_LINES } from "../../../lib/mesh/hand-lines.ts";
import { releaseThroughHost } from "../../../lib/mesh/host-close.ts";
import { createBoard, type LeaseEvent } from "../../../lib/mesh/lease.ts";
import { ownPid, senderIdentity } from "../../../lib/mesh/message.ts";
import { meshTransport } from "../../../lib/mesh/node-transport.ts";
import { createAwaiting, createOwing } from "../../../lib/mesh/owed.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { createReadFront } from "../../../lib/mesh/reading.ts";
import { heedingNoReceptor } from "../../../lib/mesh/receptor.ts";
import {
	SWEEP_EVERY_MS,
	SWEPT_STAMP,
	sweeper,
} from "../../../lib/mesh/retention.ts";
import { inboxOf, RESUMED_TEXT } from "../../../lib/mesh/steer.ts";
import { toldIn } from "../../../lib/mesh/told.ts";
import {
	folderTransport,
	type Transport,
} from "../../../lib/mesh/transport.ts";
import type { Want, WantKind } from "../../../lib/mesh/want.ts";
import {
	heldAwayIn,
	offeringAgain,
} from "../../../lib/mesh/worker-given-up.ts";
import {
	HAND_LEASES,
	leasesLeftToNode,
	saidWithHands,
	watchHands,
} from "../../../lib/mesh/worker-held-leases.ts";
import { saidAsHeld } from "../../../lib/mesh/worker-leases.ts";
import {
	createWorkerLink,
	keptIn,
	REACHED_AGAIN,
	refusalText,
	type WorkerLink,
} from "../../../lib/mesh/worker-link.ts";
import { presentedPresences } from "../../../lib/mesh/worker-presences.ts";
import {
	createWorkerSends,
	type WorkerSends,
} from "../../../lib/mesh/worker-sends.ts";
import { steerInboxes, workerSocket } from "../../../lib/mesh/worker-socket.ts";
import {
	keptByAnother,
	type TidyKind,
} from "../../../lib/mesh/worker-tidies.ts";
import type { Settling } from "../acts.ts";
import { carriedHandOverOf, carriedNoteOf } from "../carried-window.ts";
import { CARRY_NOTE, carryThisSession, lookUnderHold } from "../carrying.ts";
import { HELD_ELSEWHERE, WORKER_REFUSED } from "../delivery.ts";
import { createGlances } from "../glances.ts";
import { handOverOf } from "../in-place.ts";
import { createLeasing, queueKept, type TakenCall } from "../leases.ts";
import { createMoving, holdsOf, moveNoteOf } from "../moving.ts";
import {
	createOrderedCarrying,
	orderedHolds,
	refuseInHandover,
} from "../ordered-carry.ts";
import { createPausing, NOTHING_WAKES, resumedBy } from "../pausing.ts";
import { createTalks, talkUnwritten } from "../talks.ts";
import type { HubTiming } from "../tools/above.ts";
import { uncountedTelling } from "../uncounted-told.ts";
import { type Waiting, watchSettling } from "../wait.ts";
import { handLinesSaid } from "./hand-lines.ts";
import type { Left, MeshPaths, MeshState } from "./mesh.ts";
import { createWaits } from "./waits.ts";

/** The state one peer starts with, on the mesh at these paths. */
export function createState(
	pi: ExtensionAPI,
	paths: MeshPaths,
	env: NodeJS.ProcessEnv,
	settling: Settling,
	waitCheckMs: number,
	lookAgainMs: number,
	hubTiming: HubTiming = {},
): MeshState {
	const messages = join(paths.mesh, "messages");
	// Its arrivals come through the node, so hearing one reads no file.
	const local = meshTransport(paths.mesh);
	// On a machine that keeps no mesh of its own, the node behind its worker
	// socket carries what is sent and heard (lib/mesh/worker-link.ts).
	// A presence the node refused for an address another session holds
	// leaves this peer answering to it no longer, as hearing.ts does for
	// the node's word that a send was refused so, and offers it again
	// later, since the node's word doesn't say whose the address is. A
	// peer gone with its load offers nothing.
	const offering = offeringAgain((address) => m.peer?.answerAgain(address));
	// What this session sends where a node carries its mesh: the node's
	// write is the only one of a message a worker sends.
	const sends = createWorkerSends(local);
	// What this session holds, for the link to say to its node: what it
	// holds in memory, which it has once it starts, and never its file
	// read back, which the node writes and takes away too.
	// Where the node keeps the lease folder, its hands' leases go inside
	// its own list (lib/mesh/worker-held-leases.ts).
	const leasesDir = join(paths.mesh, "leases");
	const handsDir = join(paths.mesh, HAND_LEASES);
	const hands = createBoard(handsDir);
	// A node from before it took leases keeps none said to it, so there
	// the session's own write stands, as where the folder is its own.
	const nodeKeepsLeases = () =>
		keptByAnother(leasesDir) && (linked?.leasesTaken() ?? true);
	const holds = {
		// Fitted to the node's bounds either way: a node asked with a
		// list past them refuses it, whoever keeps the folder.
		now: (): readonly unknown[] | undefined =>
			saidWithHands(
				m.own?.leases,
				nodeKeepsLeases()
					? hands.all().filter((one) => one.handOf === m.peer?.session)
					: [],
			),
	};
	// What of the messages' folder the node says it tidies, which this
	// session's sweep leaves to it (lib/mesh/worker-tidies.ts).
	const nodes: { tidies: readonly TidyKind[] } = { tidies: [] };
	const linked = workerLinkFor(
		pi,
		env,
		messages,
		local,
		sends,
		() => holds.now(),
		() => heldLeases?.writeHeld(),
		(kinds) => {
			nodes.tidies = kinds;
		},
		(address) => {
			if (!m.peer?.heldElsewhere(address)) return false;
			// An offer again the node refused, said when it was first given up.
			if (!offering.givenUp(address)) return true;
			pi.appendEntry(HELD_ELSEWHERE, {
				address,
				from: "the node's worker socket",
				why: `the node refused this session's presence because a session it holds answers to ${address}, so this session no longer answers to it and signs as ${m.peer.signature}, offering it again after a minute and then less often`,
			});
			return false;
		},
	);
	// A hand's lease taken or given up is said as it happens: the folder
	// its hands keep theirs in is watched for as long as the link holds,
	// whoever keeps the lease folder now, since that is asked at each say.
	// What a hand would say to a peer its work overlaps is laid beside
	// the node's messages for this session to say, as its folder changes
	// (lib/mesh/hand-lines.ts).
	const handLines = handLinesSaid({
		dir: join(paths.mesh, HAND_LINES),
		peer: () => m.peer,
		send: (draft) => transport.send(draft),
		sent: (message) => seen.add(message.id),
		log: (type, data) => pi.appendEntry(type, data),
	});
	const unwatchHands = linked
		? watchHands(handsDir, linked.leasesChanged, () => m.peer?.session)
		: undefined;
	const unwatchLines = linked ? handLines.watch() : undefined;
	const workerLink: WorkerLink | undefined =
		linked && unwatchHands
			? {
					...linked,
					close() {
						unwatchHands();
						unwatchLines?.();
						linked.close();
					},
				}
			: linked;
	// Everything here reads a receptor's name as nothing, but delivery and
	// mesh_read, which ask the node to vouch for it (lib/mesh/receptor.ts).
	const { transport, asWrittenOff, asWrittenOffNow, asWrittenNow } =
		heedingNoReceptor(workerLink ? sends.over(workerLink) : local);
	// A host writes presence and leases off its thread; one that can't
	// land is said once in the session's log and the host's journal, and
	// written again.
	const failed = sayWriteFailed((type, data) => pi.appendEntry(type, data));
	const kept = createPresences(join(paths.mesh, "presence"), { failed });
	// On a room the presence folder is the node's own store, where the
	// node's write is the only one (worker-presences.ts).
	const presenceDir = join(paths.mesh, "presence");
	const nodeKeepsPresence = () =>
		workerLink !== undefined && keptByAnother(presenceDir);
	const presences = workerLink
		? presentedPresences(kept, workerLink, nodeKeepsPresence)
		: kept;
	const glances = createGlances();
	const damper = createDamper();
	// Where a node carries the mesh it keeps the session's lease file
	// too, told the leases as they change (lib/mesh/worker-leases.ts),
	// and where it keeps the folder the session writes none there
	// (lib/mesh/worker-held-leases.ts).
	const written = createBoard(leasesDir, { failed });
	const heldLeases = workerLink
		? leasesLeftToNode(written, {
				nodeKeeps: nodeKeepsLeases,
				hands,
				own: () => m.peer?.session,
			})
		: undefined;
	const board =
		workerLink && heldLeases
			? saidAsHeld(heldLeases, () => m.peer?.session, workerLink.leasesChanged)
			: written;
	const crossings: Crossings = {
		others: () =>
			everyRealmsDir("state", "mesh-workflow")
				.filter((dir) => dir !== paths.mesh && existsSync(dir))
				.map((dir) => ({
					dir,
					transport: folderTransport(join(dir, "messages")),
				})),
		notes: join(paths.mesh, "crossings"),
		...senderIdentity(),
	};
	// Lets go of what is past its time, at most hourly on the machine,
	// off the turn: every conversation a host starts makes one of these.
	// Inboxes the machine's node names are the node's to tidy, never a
	// session's: a wrong name, such as a home, would have each folder in
	// it untouched a week removed as an inbox nobody answers.
	const swept =
		paths.steer !== undefined && paths.steer !== steerInboxes()
			? paths.steer
			: undefined;
	const tidy = sweeper(
		{
			transport,
			presences,
			board,
			...(swept !== undefined ? { inboxes: swept } : {}),
			needs: paths.mesh,
			// On a room the node tidies the messages' folder, its own store
			// there; a folder this account keeps stays this session's to sweep
			// (worker-tidies.ts).
			nodeTidies: () =>
				nodes.tidies.length > 0 && keptByAnother(messages) ? nodes.tidies : [],
		},
		SWEEP_EVERY_MS,
		Date.now,
		join(paths.mesh, SWEPT_STAMP),
	);
	// Heavy work that ended before this runtime had its leases to release.
	const unowned: LeaseEvent[] = [];
	// Bash calls taken up from a restart or a move before it had its leases.
	const takenUnowned: TakenCall[] = [];
	// Background jobs judged waits by their whole command (leases/heavy-calls.ts).
	const waitingCalls = new Map<string, string>();
	const leasing = createLeasing({
		board,
		presences,
		transport,
		own: () => m.own,
		peer: () => m.peer,
		sent: (message) => seen.add(message.id),
		queueKept: () => queueKept(env),
		booted: () => machineBooted(),
		told: toldIn(join(paths.mesh, "told")),
	});
	// Messages other peers have answered, so a question to the machine
	// that one peer took up starts no turn of the rest. A question that
	// asks each peer is answered for this one only by its own reply.
	const answered = new Set<string>();
	// Questions this peer left to the peer answering them, by id, kept
	// until answered so one let go reaches this peer after all.
	const left = new Map<string, Left>();
	// Answers this peer owes and is owed, so a question put to it is
	// asked again and one it put is said to be stuck (lib/mesh/owed.ts).
	const owing = createOwing();
	const awaiting = createAwaiting();
	// What this session's quest has waiting on the person (wait.ts).
	const waiting: Waiting | undefined = paths.waiting
		? {
				folder: paths.waiting,
				quest: () =>
					m.peer ? loadedQuest(m.peer.session, paths.sessions) : undefined,
				window: () =>
					m.peer ? presences.of(m.peer.session)?.title : undefined,
				owner: () =>
					m.peer
						? {
								session: m.peer.session,
								address: m.peer.signature,
								// Fenced by any name, the stage's default included.
								sandbox: sandboxName() ? "strict" : "none",
							}
						: undefined,
				locked: <T>(quest: string, change: () => T): T => {
					const dir = join(paths.quests, quest);
					return existsSync(dir) ? withQuestLock(dir, change) : change();
				},
				heard: (items) => {
					settleWatch?.heard(items);
					waits.watchSettled();
				},
			}
		: undefined;
	// What this session raised for the person, heard when it settles.
	const settleWatch = waiting ? watchSettling(waiting) : undefined;
	const wanting = new Map<WantKind, Want>();
	const unlanded: Landing[] = [];
	const undone: SessionEvent[] = [];
	const unproposed: string[] = [];
	// Every id already looked at, so a watcher that reports one twice,
	// as inotify does for a rename, is handed over once.
	const seen = new Set<string>();
	// A turn a note would start waits for a reload that is waiting: the
	// note is said now, without it, and the landing starts it (hold.ts).
	const holdTurn = createReloadHold();
	// What became of each steer that asked to be followed (talks.ts).
	const talks = createTalks({
		session: () => m.peer?.session ?? "",
		inboxes: () =>
			m.steerRoot === undefined
				? []
				: (m.peer?.addresses ?? []).map((address) =>
						inboxOf(m.steerRoot ?? "", address),
					),
		unwritten: (id, inbox, why) => {
			try {
				if (m.ctx?.hasUI)
					m.ctx.ui.notify(talkUnwritten(id, inbox, why), "warning");
			} catch {
				// A stale context's screen is gone; the session answers all the same.
			}
		},
	});
	// The session's id, or its peer's while its context has gone stale,
	// whose every read throws: a carry, its refusal and what is said of
	// them go on without the context.
	const sessionOf = (): string | undefined => {
		try {
			return m.ctx?.sessionManager.getSessionId() ?? m.peer?.session;
		} catch {
			// Stale: the peer was named for the same session.
			return m.peer?.session;
		}
	};
	// Said on screen where there is one; a stale screen says nothing, and
	// never stops what saying it went with.
	const notify = (text: string, type: "info" | "warning") => {
		try {
			if (m.ctx?.hasUI) m.ctx.ui.notify(text, type);
		} catch {
			// A stale context's screen is gone; the journal keeps what matters.
		}
	};
	// A host's standard error is its journal; plain pi's window said it.
	const journal = (text: string) => {
		if (!hosted()) return;
		process.stderr.write(`pausing ${sessionOf() ?? "unknown"}: ${text}\n`);
	};
	// A carry that outlives its hold is said, so the park that may end it
	// next isn't taken for an ordinary one. Called from a bare timer, it
	// never throws: a host would end every conversation for a warning.
	// One that carried says its close never landed, as a failed host close
	// leaves it, since a second carry would now write its work again.
	const lapsed = (hold: CarryHold, carried: boolean) => {
		const text = carried
			? `a carry to ${hold.to} carried, but this session's close never landed in its whole time, so it lets the session go; a park, a restart or a second carry may now go, and a second carry would write its work again.`
			: `a carry to ${hold.to} has held this session its whole time and lets it go; a park, a restart or a second carry may now go beside it.`;
		try {
			journal(text);
		} catch {
			// A journal that can't be written leaves the screen to say it.
		}
		notify(text, "warning");
	};
	// The hold an ordered carry took at its order, which its own looks at
	// what holds the session set aside.
	let orderedHold: CarryHold | undefined;
	// A carried session's window joins it where it went (carried-window.ts);
	// a host's conversation has no window of its own, so it leaves the
	// windows viewing it a note of where it went.
	const carriedHandOver = (to: string) => {
		if (!m.peer) return undefined;
		if (m.hostKey !== undefined) return carriedNoteOf(m.peer.session, to, env);
		return m.ctx?.hasUI
			? carriedHandOverOf({ env, pid: ownPid(), session: m.peer.session }, to)
			: undefined;
	};
	// Pause, Resume, Stop, Close and Carry from outside the window (pausing.ts).
	const pausing = createPausing({
		now: Date.now,
		idle: () => m.ctx?.isIdle?.() ?? true,
		abort: () => {
			// Stopped from outside, not by the person: away mode stays on.
			// The inbox watch runs outside any hosted dispatch, so the mark
			// names this session; with no session there is no run to stop.
			if (!m.ctx) return;
			stoppingFromOutside(m.ctx);
			m.ctx.abort?.();
		},
		paused: () => m.peer?.paused ?? false,
		heldBy: () => m.peer?.pausedBy,
		setPaused: (paused, by) => m.peer?.setPaused(paused, by),
		carryOn: (by) => pi.sendUserMessage(by ? resumedBy(by) : RESUMED_TEXT),
		tell: (text) => notify(text, "info"),
		journal,
		// Plain pi waits until it is idle, so the run just ended winds down
		// first; a host closes it as a Close over its socket does.
		close: (by, failed, closed) => {
			if (m.ctx) endConversation(m.ctx, by, failed, closed);
			else if (failed) throw new Error("the session has no context to close");
		},
		carriedHandOver,
		carry: async (to) => {
			if (!m.ctx) throw new Error("the session isn't there to carry.");
			// Judged by `behind` before its run was ended.
			await carryThisSession(m.ctx, to, { timing: { lapsed }, judged: true });
		},
		carryUnderWay: () => {
			const session = sessionOf();
			return session === undefined ? undefined : carryUnderWay(session);
		},
		behind: () => behindItsInstall(packageRoot()),
		// Under the carry's hold, so the look is under way to whoever asks,
		// and said with the way on, since the person asked for this carry.
		untakenBy: (to) => {
			const session = sessionOf();
			if (session === undefined) return undefined;
			return lookUnderHold(session, to, undefined, { lapsed })?.then((why) =>
				why === undefined ? undefined : toThePerson(why),
			);
		},
		heard: () => m.heard?.(),
		park: () => askToPark(false),
		parkable: () => askToPark(true),
	});
	// Its park watch answers (park-workflow watch.ts), a check without
	// parking; with none, the session has nothing that would wake it.
	function askToPark(check: boolean): string | undefined {
		const session = sessionOf();
		if (session === undefined) return "the session isn't there to park";
		const ask: ParkNowAsk = { session, ...(check ? { check } : {}) };
		pi.events.emit(PARK_NOW_ASK, ask);
		if (ask.parked === true || ask.ready === true) return undefined;
		return ask.why ?? NOTHING_WAKES;
	}
	// A host's conversation has no window of its own to hand over.
	const handOver = () =>
		m.ctx?.hasUI && m.peer && m.hostKey === undefined
			? handOverOf({
					env,
					pid: ownPid(),
					args: process.argv.slice(2),
					session: m.peer.session,
					sessionFile: m.ctx.sessionManager.getSessionFile(),
				})
			: undefined;
	// A carry its orchestrator ordered through the node, or the node chose
	// (ordered-carry.ts).
	const ordering = createOrderedCarrying({
		idle: () => m.ctx?.isIdle?.() ?? true,
		abort: () => {
			// Ended from outside, as Pause ends a run: away mode stays on.
			if (!m.ctx) return;
			stoppingFromOutside(m.ctx);
			m.ctx.abort?.();
		},
		holds: (runEnded, to) =>
			orderedHolds(
				{
					ctx: m.ctx,
					events: pi.events,
					prompts: m.prompts,
					board,
					session: m.peer?.session ?? "",
					ownCarry: orderedHold,
					to,
				},
				runEnded,
			),
		hold: (to) => {
			const hold = holdForCarry(sessionOf() ?? "", to, { lapsed });
			orderedHold = hold;
			return {
				release: () => {
					hold.release();
					if (orderedHold === hold) orderedHold = undefined;
				},
				carried: () => hold.carried(),
			};
		},
		carry: async (to, notBefore) => {
			if (!m.ctx) throw new Error("the session isn't there to carry.");
			// Judged by its holds before its run was waited on.
			await carryThisSession(m.ctx, to, {
				...(orderedHold ? { hold: orderedHold } : { timing: { lapsed } }),
				judged: true,
				...(notBefore === undefined ? {} : { notBefore }),
			});
		},
		refuse: async (why, at) => {
			if (!m.peer) throw new Error("the session isn't on the mesh yet");
			await refuseInHandover(m.peer.session, why, at);
		},
		tell: (text) => notify(text, "info"),
		journal,
		// Another carry than this ordering's own, as a person's Carry is.
		carrying: () => {
			const session = sessionOf();
			return (
				session !== undefined &&
				carryUnderWay(session, orderedHold ? { except: orderedHold } : {}) !==
					undefined
			);
		},
		close: (by, failed, closed) => {
			if (!m.ctx) throw new Error("the session has no context to close");
			endConversation(m.ctx, by, failed, closed);
		},
		carriedHandOver,
		carryOn: (text) => pi.sendUserMessage(text),
		// Every job still running; the carry names only those that read as
		// waits, since a fleet or a round is carried rather than stopped, so
		// only a shell job's label is read when its command wasn't kept.
		stopping: () => {
			const waits = new Set(waitingCalls.values());
			return (findJobHost(pi.events)?.running?.() ?? []).map((job) => ({
				label: job.label,
				waits: job.kind === "shell" ? waits.has(job.id) || undefined : false,
			}));
		},
		// Idle, pi writes it into the log at once, so the log carries it.
		note: (text) =>
			pi.sendMessage(
				{ customType: CARRY_NOTE, content: text, display: true },
				{ triggerTurn: false },
			),
	});
	// The hold this window's moves keep on a session's reload, which knows
	// the session it holds, so a stop lets go of that one after its peer
	// has gone.
	const reloadHold = moveHolder();
	// Move into a host or out of one, from outside the window (moving.ts).
	const moving = createMoving({
		holdReloads: (to) => reloadHold.hold(m.peer?.session, to),
		letReloadsGo: () => reloadHold.letGo(),
		holds: () => holdsOf(m.ctx, pi.events, m.prompts),
		hosted: () => m.hostKey !== undefined,
		moving: () => m.peer?.moving,
		setMoving: (one) => m.peer?.setMoving(one),
		calledOff: (off) => m.peer?.callOffMove(off),
		note: (to) => {
			if (!m.ctx || !m.peer)
				throw new Error("the session isn't there to move.");
			const said = presences.of(m.peer.session);
			const quest = said?.quest;
			const pid = said?.owner?.pid;
			if (pid === undefined)
				throw new Error("its presence names no owner to watch end.");
			const title = m.ctx.sessionManager.getSessionName();
			// The fence and spawner go with it, as a holder's restart takes them.
			const carried = carriedEnvironment(env);
			writeMoveNote(
				moveNoteOf(
					m.ctx,
					{
						session: m.peer.session,
						cwd: sessionCwd(m.ctx),
						addresses: m.peer.addresses,
						...(quest ? { quest } : {}),
						...(title ? { title } : {}),
						...(m.hostKey ? { from: m.hostKey } : {}),
						pid,
						...(carried ? { env: carried } : {}),
					},
					to,
				),
			);
			// What its host decided of the folder goes with it to plain pi.
			if (to === "pi" && m.ctx.isProjectTrusted())
				forgetUntrusted(m.peer.session);
			else if (to === "pi") leaveUntrusted(m.peer.session, sessionCwd(m.ctx));
		},
		handOver,
		keyedAt: () => m.keyedAt,
		tell: (text) => {
			if (m.ctx?.hasUI) m.ctx.ui.notify(text, "info");
		},
		close: (by) => {
			if (m.ctx) endConversation(m.ctx, by);
		},
		// Through its host, so a window viewing it carries on as plain pi.
		release: async (by) => {
			const owner = m.peer ? presences.of(m.peer.session)?.owner : undefined;
			return (
				owner !== undefined && (await releaseThroughHost(owner, by)) === "ended"
			);
		},
		// Plain pi reads the record on its return and carries the run on.
		cutRun: (by) => {
			if (!m.ctx || m.hostKey === undefined) return;
			pi.appendEntry(CUT_OFF_ENTRY, cutByMove(by, Date.now()));
			stoppingFromOutside(m.ctx);
			m.ctx.abort?.();
		},
	});
	const m: MeshState = {
		pi,
		paths,
		env,
		settling,
		waitCheckMs,
		lookAgainMs,
		hubTiming,
		transport,
		asWrittenOff,
		asWrittenOffNow,
		asWrittenNow,
		presences,
		nodeKeepsPresence,
		workerLink,
		sayHandLines: linked ? handLines.say : () => {},
		glances,
		damper,
		board,
		crossings,
		tidy,
		unowned,
		takenUnowned,
		waitingCalls,
		leasing,
		answered,
		left,
		owing,
		awaiting,
		waiting,
		settleWatch,
		wanting,
		unlanded,
		undone,
		unproposed,
		seen,
		holdTurn,
		talks,
		pausing,
		handOver,
		ordering,
		moving,
		own: undefined,
		live: undefined,
		untellAwaited: undefined,
		flows: Promise.resolve([]),
		unhearPresent: undefined,
		leftTo: undefined,
		signed: undefined,
		resumes: undefined,
		waitClock: undefined,
		acts: undefined,
		ctx: undefined,
		peer: undefined,
		quiet: false,
		keptOff: 0,
		woken: false,
		startCaughtUp: false,
		turnAsked: false,
		handedNow: 0,
		turnHeld: false,
		call: undefined,
		hideWants: undefined,
		settleClock: undefined,
		onNoModelUntold: undefined,
		toldOnNoModel: false,
		endingsUntold: [],
		classifier: undefined,
		stopWatching: undefined,
		caughtUpFrom: undefined,
		front: createReadFront(),
		lookClock: undefined,
		hub: undefined,
		looksClock: undefined,
		steering: undefined,
		steerRoot: undefined,
		restartAsked: undefined,
		prompts: 0,
		atRunEnd: [],
		keyedAt: Number.NEGATIVE_INFINITY,
		unhearKeys: undefined,
		hostKey: undefined,
	};
	const waits = createWaits(m);
	return m;
}

/**
 * The link to the node's worker socket where the machine names one, each
 * message it hears kept in the folder at `messages`, and each refusal
 * shown without starting a turn, a presence refused for an address
 * another holds told to `heldAway`; none where it names none.
 */
function workerLinkFor(
	pi: ExtensionAPI,
	env: NodeJS.ProcessEnv,
	messages: string,
	local: Transport,
	sends: WorkerSends,
	leases: () => readonly unknown[] | undefined,
	leasesUntaken: () => void,
	tidies: (kinds: readonly TidyKind[]) => void,
	// Gives the address up, true where the refusal was already told.
	heldAway: (address: string) => boolean,
): WorkerLink | undefined {
	const socket = workerSocket(env);
	if (socket === undefined) return undefined;
	const keep = keptIn(messages);
	return createWorkerLink({
		socket,
		keep,
		went: sends.went,
		leases,
		leasesUntaken,
		tidies,
		lastRead: (address) => local.lastRead([address]),
		refused: (refusal) => {
			// Told once a give-up, not again at each offer the node refuses
			// (1OGSE7's round 000015 on #2740, D).
			const held = heldAwayIn(refusal);
			if (held !== undefined && heldAway(held)) return;
			pi.sendMessage(
				{
					customType: WORKER_REFUSED,
					content: refusalText(refusal),
					display: true,
				},
				{ triggerTurn: false },
			);
		},
		// Shown as a refusal is, without a turn: a group the node doesn't
		// count is one this session hears nothing from.
		uncounted: (words) =>
			pi.sendMessage(uncountedTelling(words), { triggerTurn: false }),
		reachedAgain: () =>
			pi.sendMessage(
				{
					customType: WORKER_REFUSED,
					content: REACHED_AGAIN,
					display: true,
				},
				{ triggerTurn: false },
			),
	});
}
