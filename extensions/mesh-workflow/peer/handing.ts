/**
 * Handing messages to the model: in full or as a glance, with a turn or
 * without, and what waited once the mesh settles or a hold ends.
 */

import type { ConcludedEvent } from "../../../lib/internal/quest/fields/concluded.ts";
import { createPutOff } from "../../../lib/internal/reload/hold.ts";
import { firstPromptPending } from "../../../lib/internal/session/first-prompt.ts";
import type { NoModelEvent } from "../../../lib/internal/session/no-model.ts";
import { asksEach, type Message } from "../../../lib/mesh/message.ts";
import { owesAnswer } from "../../../lib/mesh/owed.ts";
import { turnsOwnWindow } from "../../../lib/mesh/own-window.ts";
import { isStopped } from "../../../lib/mesh/stop.ts";
import { depthOf } from "../../../lib/mesh/thread.ts";
import {
	digest,
	GLANCE,
	GLANCES,
	holdsOver,
	NOTED,
	noted,
} from "../delivery.ts";
import type { HoldEnd } from "../leases.ts";
import { folds, QUIET_STATUS, quietStatus } from "../quiet.ts";
import { tellOnNoModel, tellOrchestrator } from "../tells.ts";
import { keptAbove } from "../tools/above.ts";
import { delivered, type Heeded, type MeshState, STOPPED } from "./mesh.ts";
import { ownWindowNow } from "./own-window.ts";

/**
 * What starts the turn a note put off for a reload, when no reload came
 * to start it.
 */
const TURN_PUT_OFF =
	"The mesh messages above reached you while a reload of your harness waited. Act on them now.";

/**
 * How many endings a session keeps, the newest, while it has nobody to
 * tell them to: enough for a spell with no hub, and bounded for a session
 * that never finds one.
 */
const ENDINGS_KEPT = 10;

/** What starts the turn of a session woken from parking with messages waiting. */
const WOKEN_TO_READ =
	"Woken from parking. The mesh messages above reached you since your last turn and nothing has acted on them yet: read them and act on what is yours.";

/**
 * What starts the turn of a session whose start held its messages back
 * for a pause waiting in its inbox, once that pause turned out not to
 * hold it.
 */
const HELD_TO_READ =
	"No pause holds this session. The mesh messages above were handed over while one waited for it, and nothing has acted on them yet: read them and act on what is yours.";

/**
 * How many mesh notes came after the newest answer of the model on this
 * branch: handed over, and read by no turn yet.
 */
function handedSinceLastTurn(branch: readonly unknown[]): number {
	let handed = 0;
	for (let at = branch.length - 1; at >= 0; at -= 1) {
		const entry = branch[at];
		if (typeof entry !== "object" || entry === null) continue;
		if ("message" in entry && isAssistant(entry.message)) break;
		if ("customType" in entry && entry.customType === NOTED) handed += 1;
	}
	return handed;
}

function isAssistant(message: unknown): boolean {
	return (
		typeof message === "object" &&
		message !== null &&
		"role" in message &&
		message.role === "assistant"
	);
}

/** How this peer hands what reached it to its model. */
export function createHanding(m: MeshState) {
	const showQuiet = () => {
		if (!m.ctx?.hasUI) return;
		m.ctx.ui.setStatus(
			QUIET_STATUS,
			m.quiet ? quietStatus(m.keptOff, m.ctx.ui.theme) : undefined,
		);
	};

	const tellNoModel = (event: NoModelEvent) => {
		if (m.toldOnNoModel) return;
		if (!m.peer) {
			m.onNoModelUntold = event;
			return;
		}
		const above = keptAbove(m.peer.orchestratedBy, m.hub)?.address;
		// No hub found yet on a quest with no mark: kept until one is
		// (start-hearing.ts), rather than counted told when nobody heard it.
		if (above === undefined) {
			m.onNoModelUntold = event;
			return;
		}
		m.onNoModelUntold = event;
		const message = tellOnNoModel(
			m.peer,
			above,
			m.transport,
			event,
			m.presences.all(),
		);
		// Counted told only once it was, so one that threw is kept and tried
		// again at the next find.
		m.toldOnNoModel = true;
		m.onNoModelUntold = undefined;
		if (message) m.seen.add(message.id);
	};

	/**
	 * Tell this peer's orchestrator that a quest or document ended, with
	 * what waited before it. On a quest with no mark and no hub kept yet,
	 * as after the node was down, it waits until a find keeps one
	 * (start-hearing.ts) rather than going nowhere; with no event, what waited is
	 * told. Each is kept with the quest it ended under, and told only while
	 * the session is still on it, since the hub of a quest it moved to
	 * would hear of work that is not under it. It never throws: its caller
	 * on the bus still has the talk and the person's looks to close.
	 */
	const tellConcluded = (event?: ConcludedEvent) => {
		const quest = m.peer?.quest;
		const waiting = [
			...m.endingsUntold,
			...(event === undefined ? [] : [{ event, quest }]),
		].slice(-ENDINGS_KEPT);
		const above = keptAbove(m.peer?.orchestratedBy, m.hub)?.address;
		if (m.peer === undefined || above === undefined) {
			m.endingsUntold = waiting;
			return;
		}
		m.endingsUntold = waiting.filter((one) => one.quest === quest);
		try {
			for (const one of [...m.endingsUntold]) {
				const message = tellOrchestrator(
					m.peer,
					above,
					m.transport,
					one.event,
					m.presences.all(),
				);
				// Taken off only once told, so a tell that throws leaves it and
				// the rest kept.
				m.endingsUntold = m.endingsUntold.slice(1);
				if (message) m.seen.add(message.id);
			}
		} catch {
			// A mesh that can't be written to now, as a full or read-only
			// messages folder: what is left stays kept and is told with the
			// next ending or the next find that keeps a hub.
		}
	};

	// The turn a note would start is put off for a waiting reload, and
	// for one waiting its turn in the machine's line: the note is said
	// now, without it, and the landing starts it. If no reload takes it
	// within the hold, one turn starts then for every note put off
	// (hold.ts).
	const putOff = createPutOff({
		idle: () => m.ctx?.isIdle?.() ?? false,
		start: () =>
			m.pi.sendMessage(
				{ customType: NOTED, content: TURN_PUT_OFF, display: false },
				{ triggerTurn: true },
			),
	});
	const putOffTurn = putOff.put;

	/** These were handed over, or need nothing more: the marker follows. */
	const handedOver = (messages: readonly Message[]) => {
		const to = m.front.handed(messages.map((one) => one.id));
		if (to !== undefined && m.peer) m.transport.markRead(m.peer.signature, to);
	};

	/** Damping said on screen, where the person sees it and the model not. */
	const say = (damped: readonly string[]) => {
		if (damped.length === 0 || !m.ctx?.hasUI) return;
		m.ctx.ui.notify(
			`Mesh: held back (${[...new Set(damped)].join("; ")})`,
			"info",
		);
	};

	/** A line on screen now, and for the model with its next turn. */
	const glance = (message: Message, why: string) => {
		m.pi.appendEntry(GLANCE, { message, why });
		m.glances.add(message);
		// Recorded in the session, so a reload finds it waiting still.
		handedOver([message]);
	};

	/**
	 * What waited to act, less what came from a peer stopped since: a
	 * stop reaches what is already waiting, which becomes a glance.
	 */
	const unstopped = (waiting: readonly Heeded[]): Heeded[] => {
		const everyone = m.presences.all();
		return waiting.filter(({ message }) => {
			if (!isStopped(message, m.peer?.stops ?? [], everyone)) return true;
			glance(message, STOPPED);
			return false;
		});
	};

	/**
	 * Messages in full, carrying whatever glances are waiting. A turn
	 * takes whatever waits to act with it, since it is the turn they
	 * were waiting for. A session its person paused gets them without
	 * a turn, to read once resumed, and so does its person's own window
	 * for what an agent put to it, to read with the person's next line
	 * (lib/mesh/own-window.ts). `worded` is how each of `heeded`
	 * reads to the model, where that is not as it was sent: what rides
	 * along was never handed before, so it reads as sent. The turn's
	 * details, from which the screen draws its one line a message, keep
	 * every message as sent; its content, which the model reads and the
	 * expanded view shows, is as worded.
	 */
	const note = (
		heeded: readonly Heeded[],
		asked: boolean,
		lead?: string,
		worded: (message: Message) => Message = (message) => message,
	) => {
		// In its person's own window only what the session itself waits
		// on starts a turn; an agent's ask is kept for the person to read.
		const kept =
			asked &&
			ownWindowNow(m) &&
			!heeded.some(({ heed }) => turnsOwnWindow(heed));
		const turn = asked && !m.pausing.paused && !kept;
		const riding = turn ? unstopped(m.acts?.take() ?? []) : [];
		const all = [...heeded, ...riding];
		if (all.length === 0) return;
		const messages = all.map(({ message }) => message);
		if (turn) m.leasing.answering(messages);
		for (const { message, heed } of all) {
			// No answer reaches back to another realm, and none is read by
			// the machine's node, so neither is owed.
			if (turn && heed.addressed && owesAnswer(message)) {
				m.owing.owe(message);
			}
		}
		const carried = m.glances.take();
		const content = noted(
			[
				...heeded.map(({ message }) => worded(message)),
				...riding.map(({ message }) => message),
			],
			carried,
			m.peer?.addresses,
		);
		// What asked for a turn, or answers this peer, shows on a quiet
		// screen though a pause held its turn back.
		const forThisPeer =
			asked || all.some(({ heed }) => heed.awaited || heed.addressed);
		// pi's own first prompt, still to come, is the turn that reads it.
		const putOff = turn && (firstPromptPending() || putOffTurn());
		if (turn) m.turnAsked = true;
		else m.handedNow += messages.length;
		// What asked a turn and got none, for a pause: asked again where
		// the pause turns out to hold nothing (readWhatWasHeld).
		// Never for his own window, which keeps it until he reads it.
		if (asked && !turn && !kept) m.turnHeld = true;
		m.pi.sendMessage(
			{
				customType: NOTED,
				content: lead ? `${lead}\n\n${content}` : content,
				display: true,
				details: delivered(messages, carried, {
					turn,
					why: all.map(({ heed }) => heed.why),
					...(forThisPeer ? { forThisPeer } : {}),
				}),
			},
			{ triggerTurn: turn && !putOff },
		);
		if (m.quiet && folds({ messages, turn, forThisPeer })) {
			m.keptOff += messages.length;
			showQuiet();
		}
		handedOver(messages);
		m.damper.handed(messages);
	};

	/**
	 * What waited to act, once the mesh has settled: a turn for what is
	 * still worth one and affordable, and a note for the rest, such as a
	 * group's question another peer has answered meanwhile.
	 */
	const settled = async (arrived: Heeded[]) => {
		if (!m.ctx || !m.peer) return;
		const waiting = unstopped(arrived);
		// A question another peer has a turn for is left to it, unless it
		// asks each peer, when another's answer is not this one's.
		const listener = m.peer.listener;
		const each = waiting.map(({ message }) => asksEach(message, listener));
		const answerers = await Promise.all(
			waiting.map(({ message }, at) =>
				message.intent === "question" && !each[at]
					? m.leasing.answeredBy(message).catch(() => undefined)
					: undefined,
			),
		);
		if (!m.ctx || !m.peer) return;
		const read = (id: string) => m.transport.read(id);
		const idle = m.ctx.isIdle?.() ?? false;
		const damped: string[] = [];
		const now = waiting.map(({ message, heed }, at): Heeded => {
			if (
				m.answered.has(message.id) &&
				message.intent === "question" &&
				!each[at]
			) {
				return {
					message,
					heed: { attention: "note", why: `${heed.why}, answered already` },
				};
			}
			const answerer = answerers[at];
			if (answerer !== undefined) {
				m.left.set(message.id, { message, heed, by: answerer });
				return {
					message,
					heed: {
						attention: "note",
						why: `${heed.why}, being answered by ${answerer}`,
					},
				};
			}
			// A busy peer reads a note once the model's current call ends,
			// which may be the run's last, leaving it for the person to
			// speak. What this peer waits on or is asked is steered in.
			if (!idle && !heed.awaited && !heed.addressed)
				return { message, heed: { attention: "note", why: heed.why } };
			const held = m.damper.damp(message, heed, depthOf(message, read));
			if (held.attention !== heed.attention) damped.push(held.why);
			return { message, heed: held };
		});
		say(damped);
		const glanced = now.filter(({ heed }) => heed.attention === "glance");
		for (const { message, heed } of glanced) glance(message, heed.why);
		const full = now.filter(({ heed }) => heed.attention !== "glance");
		const turn = full.some(({ heed }) => heed.attention === "act");
		note(
			full.map(({ message, heed }) => ({
				message,
				heed: turn ? heed : { ...heed, attention: "note" },
			})),
			turn,
		);
	};

	/** The glances waiting, as a digest of their own, or nothing. */
	const glanceDigest = () => {
		const carried = m.glances.take();
		if (carried.length === 0) return undefined;
		return {
			customType: GLANCES,
			content: digest(carried, m.peer?.addresses),
			// Each was shown on screen as it arrived; showing them again
			// would only say the same thing twice.
			display: false,
			details: delivered([], carried),
		};
	};

	/**
	 * Holds this peer waited on that are over: a turn to carry on while
	 * idle, and a note mid-run. It is this peer's own work resuming, not
	 * another's interruption, so damping leaves it be.
	 */
	const resumed = (ends: HoldEnd[]) => {
		if (!m.ctx || ends.length === 0) return;
		const turn = (m.ctx.isIdle?.() ?? false) && !m.pausing.paused;
		const carried = m.glances.take();
		const putOff = turn && (firstPromptPending() || putOffTurn());
		m.pi.sendMessage(
			{
				customType: NOTED,
				content: holdsOver(ends, carried, m.peer?.addresses),
				display: true,
				details: delivered([], carried, {
					turn,
					why: ends.map(({ how }) => `a hold this peer waited on, ${how}`),
				}),
			},
			{ triggerTurn: turn && !putOff },
		);
	};

	/**
	 * Once a session woken from parking has caught up, a turn over what
	 * was handed over since its last turn, unless one is asked already.
	 * Without it a key that woke a session left it to the person to type
	 * something before it read anything (7 November, three orchestrators).
	 */
	const readWhatWaited = () => {
		if (!m.woken || !m.startCaughtUp || !m.ctx) return;
		m.woken = false;
		askToRead(WOKEN_TO_READ);
	};

	/**
	 * Once a start's first look has found no pause to hold it, a turn
	 * over what the start handed over without one while a pause waited
	 * in its inbox, where any of it asked a turn: news that asks none
	 * starts none here either. A Pause taken back before the look, or
	 * taken by another session of its address, held the turn of the
	 * message that woke the session and nothing asked it again: the
	 * session sat idle on a question and parked with it unanswered (the
	 * round on #2911).
	 */
	const readWhatWasHeld = () => {
		if (m.turnHeld) askToRead(HELD_TO_READ);
	};

	/** A turn, said in `words`, over what was handed over since the last. */
	const askToRead = (words: string) => {
		if (!m.ctx) return;
		// A first prompt to come, a run under way, or an act's turn held
		// for the mesh to settle, reads them itself.
		if (
			m.turnAsked ||
			m.pausing.paused ||
			firstPromptPending() ||
			(m.acts?.pending() ?? false)
		) {
			return;
		}
		// What his own window kept is read with his next line, not a
		// turn of the mesh's making. What it waits on is no such thing:
		// where a pause held that turn, it is asked once the pause is gone.
		if (ownWindowNow(m) && !m.turnHeld) return;
		let waiting = 0;
		try {
			if (!(m.ctx.isIdle?.() ?? false)) return;
			waiting =
				m.handedNow +
				handedSinceLastTurn(m.ctx.sessionManager.getBranch?.() ?? []);
		} catch {
			// A stale context: a reload replaced it, and its start reads afresh.
			return;
		}
		if (waiting === 0) return;
		m.turnAsked = true;
		m.pi.sendMessage(
			{ customType: NOTED, content: words, display: true },
			{ triggerTurn: true },
		);
	};

	// Work under way on what it heard and hasn't yet handed over.
	let hearing = 0;
	// Parks waiting for work on what it heard to end.
	const waiters: (() => void)[] = [];

	/**
	 * `work` counted as a message heard and not yet handed over, for as
	 * long as it runs: a route waiting on the node and the classifier, a
	 * start reading what it missed, what waited to act being handed over.
	 * Each takes seconds, and a park made meanwhile would leave the line
	 * untaken (bus.ts).
	 */
	const under = async <T>(work: () => Promise<T>): Promise<T> => {
		hearing += 1;
		try {
			return await work();
		} finally {
			hearing -= 1;
			for (const done of waiters.splice(0)) done();
		}
	};

	/**
	 * Whether a message heard is still on its way to being handed over:
	 * one under way, or one waiting to act once the mesh settles.
	 */
	const hearingNow = () => hearing > 0 || (m.acts?.pending() ?? false);

	/**
	 * Settles as work on what was heard next ends, or answers nothing
	 * where none is under way: more may be under way still, or heard
	 * since, so whoever asked asks again until it answers nothing. What
	 * waited to act is handed over now rather than once the mesh
	 * settles, since a Park waits on it.
	 */
	const heard = (): Promise<void> | undefined => {
		const waiting = m.acts?.take() ?? [];
		if (waiting.length > 0) void under(() => settled(waiting));
		if (hearing === 0) return undefined;
		return new Promise((resolve) => {
			waiters.push(resolve);
		});
	};
	m.heard = heard;

	return {
		under,
		hearingNow,
		showQuiet,
		tellNoModel,
		tellConcluded,
		putOffTurn,
		runBegan: putOff.ran,
		handedOver,
		say,
		glance,
		unstopped,
		note,
		settled,
		glanceDigest,
		resumed,
		readWhatWaited,
		readWhatWasHeld,
	};
}

/** What createHanding gives the modules after it. */
export type Handing = ReturnType<typeof createHanding>;
