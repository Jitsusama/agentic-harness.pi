/**
 * The person's words and acts from outside the window, through the steer
 * inboxes: a talk, an answer, a pause, a move or a carry.
 */

import { basename } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { sessionKeyOf, withSession } from "../../../lib/core/session/index.ts";
import { PERSON_TALKED } from "../../../lib/internal/priority/typed.ts";
import { startAgainOf } from "../../../lib/internal/reload/start-again.ts";
import { userTextOf } from "../../../lib/internal/session/driven.ts";
import { isMoveTarget } from "../../../lib/internal/session/move.ts";
import type { RestartAsk } from "../../../lib/internal/session/park.ts";
import { turnedAway } from "../../../lib/internal/session/turned-away.ts";
import { answerSteerWaiting, saySteered } from "../../../lib/jobs/steer.ts";
import { loadedQuest } from "../../../lib/mesh/address.ts";
import {
	giveSteer,
	inboxOf,
	inWrittenOrder,
	isPersonsTalk,
	type Steer,
	steerWrittenAt,
	waitingSteers,
} from "../../../lib/mesh/steer.ts";
import {
	isFromPerson,
	orderedAsWritten,
	takenFrom,
} from "../../../lib/mesh/steer-who.ts";
import { lowerLook } from "../look-want.ts";
import { sayEndedLooks } from "../looks-clock.ts";
import { leavesPaused } from "../pausing.ts";
import {
	answerLookSteered,
	answerSteered,
	createSteering,
	LOOK_GONE,
	markAnswer,
	steerDelivery,
	steerText,
	takenAtNextLook,
} from "../steer.ts";
import type { MeshState } from "./mesh.ts";

/**
 * How long after a session starts it first takes its steer inboxes.
 * Pi refuses a second turn beside the first prompt, so what waited
 * through a restart is taken once that prompt is under way, as a steer
 * into its run, or as a turn of its own when there was none.
 */
const FIRST_STEER_MS = 3000;

/**
 * Another's words handed to a session its person holds: a message of
 * the harness's with no turn, read once the person resumes it.
 */
export const HELD_TALK = "mesh-held-talk";

/**
 * Put the person's words in the prompt, unsent, for them to read and
 * send: what a to-do's drawer fills when it brings this session forward.
 * A prompt they were already typing in is left as it is, and the words
 * shown beside it, so nothing of theirs is lost.
 */
function fillPrompt(ctx: ExtensionContext | undefined, text: string): void {
	if (!ctx?.hasUI) return;
	if (ctx.ui.getEditorText().trim() === "") {
		ctx.ui.setEditorText(text);
		return;
	}
	ctx.ui.notify(
		`Your prompt already has words in it, so this was left out of it: ${text}`,
		"info",
	);
}

/** Steering for this peer, from the person's inboxes. */
export function createSteerer(m: MeshState) {
	/**
	 * The talk steered into the run under way that pi has yet to read,
	 * each from its steer until pi reads those very words as a user's
	 * message, or the run settles, as job-workflow holds a typed line. So a
	 * call that starts after it moves to the background too, and none once
	 * the last is read. pi reads one steer a turn, so another's message
	 * read first, a typed line or a peer's, leaves the talk waiting.
	 *
	 * The words are matched whole, as pi 1.6.1 matches its own queue: it
	 * keeps a steer as the one text part it was sent as. A message of
	 * several parts is read joined by spaces (userTextOf), so talk pi ever
	 * split would wait until the run settles rather than be let go early.
	 * pi settles a run only as it ends (agent_settled, after its own
	 * compactions), never between turns, so talk held past its read stays
	 * marked no longer than that run.
	 */
	const unread: string[] = [];
	let answering: (() => void) | undefined;
	/** Stop answering, so a reload's next steerer answers alone. */
	const stopAnswering = () => {
		answering?.();
		answering = undefined;
		unread.length = 0;
	};
	/** pi read `text`, so it no longer waits, if it was talk that did. */
	const read = (text: string | undefined) => {
		const at = text === undefined ? -1 : unread.indexOf(text);
		if (at >= 0) unread.splice(at, 1);
	};
	m.pi.on("session_start", () => {
		stopAnswering();
		answering = answerSteerWaiting(m.pi.events, () => unread.length > 0);
	});
	m.pi.on("session_shutdown", stopAnswering);
	m.pi.on("message_start", (event) => {
		read(userTextOf({ type: "message", message: event.message }));
	});
	m.pi.on("agent_settled", () => {
		unread.length = 0;
	});

	/**
	 * The person's words from outside the window, as their own message:
	 * a turn when idle, otherwise as steerDelivery says for a steer: into
	 * the run under way for the person's talk, else once that run ends. A
	 * look's answer comes with no steer, and waits for the run to end.
	 * Talk read into the run is said as a typed line is, and waits as one
	 * does until pi reads it or the run settles, so a call that can move to the
	 * background moves rather than hold it, running or started since
	 * (lib/jobs).
	 */
	const steered = (
		text: string,
		idle: boolean,
		steer?: Pick<Steer, "now" | "text" | "act" | "from">,
	) => {
		turned = true;
		const afterRun = idle ? undefined : "followUp";
		const deliverAs = steer ? steerDelivery(steer, idle) : afterRun;
		if (deliverAs !== "steer") {
			m.pi.sendUserMessage(text, deliverAs ? { deliverAs } : undefined);
			return;
		}
		// Marked before it is sent, so pi's reading it, however soon, clears
		// it, and let go at once if pi refuses it as it is sent. pi says a
		// refusal that comes later as an error of its own, not to the
		// sender, so that talk stays marked until the run settles.
		unread.push(text);
		try {
			m.pi.sendUserMessage(text, { deliverAs });
		} catch (error) {
			read(text);
			throw error;
		}
		saySteered(m.pi.events);
	};

	/**
	 * An answer the person gave from the launcher: an open ask takes it
	 * as typed, a look resolves and its answer goes to the agent, or,
	 * when either has moved on, the window says so.
	 */
	const answerFromAway = (one: Steer, inbox: string) => {
		// What his list says of an answer nothing took, where what it
		// answers gave words of its own.
		let why: string | undefined;
		const taken = answerTaken(one, (onHisList) => {
			why = onHisList;
		});
		// Under its talk, when the node gave it one, so the person's list
		// tells an answer taken from one lost (WCJQSG's b49dc87a).
		if (one.id) {
			markAnswer(inbox, one.id, m.peer?.session ?? "", taken, new Date(), why);
		}
	};

	/**
	 * What this session says of itself where it takes nothing here, as
	 * one being carried does (carrying.ts): words handed to it as a
	 * user's message would come to nothing unsaid.
	 */
	const takesNothing = (): string | undefined => {
		const session = m.peer?.session;
		return session ? turnedAway(session) : undefined;
	};

	/** Give the answer to what it answers, saying whether it was taken. */
	const answerTaken = (one: Steer, lost: (why: string) => void): boolean => {
		const at = m.ctx;
		if (!at) return false;
		const tell = (text: string, onHisList?: string) => {
			if (at.hasUI) at.ui.notify(text, "info");
			if (onHisList !== undefined) lost(onHisList);
		};
		// Taken by nothing, so the person's list says the answer was lost
		// rather than taken, and the window says why.
		const away = takesNothing();
		if (away !== undefined) {
			tell(away);
			return false;
		}
		if (one.look === undefined) {
			return answerSteered(one, sessionKeyOf(at), tell);
		}
		if (!(m.paths.looks && m.peer)) {
			tell(LOOK_GONE);
			return false;
		}
		const quest = loadedQuest(m.peer.session, m.paths.sessions);
		const own = m.peer.session;
		const answering = { session: own, ...(quest ? { quest } : {}) };
		const taken = answerLookSteered(
			one,
			m.paths.looks,
			answering,
			(text) => steered(text, at.isIdle?.() ?? true),
			tell,
		);
		// Where a look stood as a want too (look-want.ts), the want goes
		// with it, and the session's looks are said now and not at the
		// clock's next tick, so no reader lists an answered look on.
		// Whether the answer was taken or not: one that came for a look
		// already gone finds its want as stale as one just answered.
		sayEndedLooks(m.peer, m.paths.looks, answering, (kind, target, showing) =>
			withSession(own, () => lowerLook(kind, target, undefined, showing)),
		);
		return taken;
	};

	// The start these are of, counted, whether its first look has begun,
	// what settles its read of the inboxes, and that read's promise. A
	// start says for itself whether a pause waits, so what an earlier one
	// said never stands, and neither does a read that ends too late.
	let starts = 0;
	let lookBegan = false;
	// Whether words or a resume taken since this start began a turn or
	// went into a run: that turn reads what was handed over.
	let turned = false;
	let lookBegins: (() => void) | undefined;
	let left: Promise<void> = Promise.resolve();
	// Set as an order is put back in its inbox for the start that follows
	// (ordered-carry.ts), with the restart last heard asked by then,
	// unless that one says the seat restarts already. The seat's follower
	// says on the bus that it restarts, just after or before by its own
	// look, and while it does its inboxes are left as they lie, the order
	// in them: they are watched until the process has quit, and an order
	// taken in that time would be asked again, or end with it.
	// A follower that reloads the session says on no bus that it restarts:
	// it says for itself that the session leaves, until its reload has
	// landed or failed, and is believed for as long.
	let putBack: { readonly heard: RestartAsk | undefined } | undefined;
	const followerLeaves = (): boolean => {
		try {
			return startAgainOf(m.ctx)?.leaves?.() === true;
		} catch {
			// Its context throws once its runtime is given up for the next,
			// whose inboxes these are from then.
			return true;
		}
	};
	const leavesForStart = (): boolean => {
		if (putBack === undefined) return false;
		const asked = m.restartAsked;
		const quitting =
			(asked !== putBack.heard && asked?.restarting === true) ||
			followerLeaves();
		// A quit that didn't hold, or that was never asked, leaves the
		// order to this seat, which takes it again at its next look.
		if (!quitting) putBack = undefined;
		return quitting;
	};

	/**
	 * Reads what waits in this peer's inboxes as it starts, taking none
	 * of it, and counts the session paused from now where that leaves it
	 * paused. A Pause pressed on a parked row wakes nothing and is taken
	 * only at the first look, FIRST_STEER_MS on; a message that woke the
	 * session meanwhile is caught up on at once, and without this the
	 * run it asks started on a session its person paused. Settles once
	 * that is known, or as the first look begins, which takes the inbox
	 * itself: a read that ends after that says nothing, since nothing
	 * would unsay it. An inbox that can't be listed, or a steer that
	 * can't be read, holds nothing (waitingSteers).
	 */
	const readLeft = (root: string, mine: number): Promise<void> => {
		const peer = m.peer;
		if (!peer) return Promise.resolve();
		return new Promise<void>((settle) => {
			lookBegins = settle;
			const read = Promise.all(
				peer.addresses.map((address) => waitingSteers(inboxOf(root, address))),
			).then((waiting) => {
				// Started again, ended, or looked at meanwhile: said by no one.
				if (mine !== starts || lookBegan || m.peer !== peer) return;
				if (leavesPaused(inWrittenOrder(waiting.flat()))) {
					m.pausing.ahead(true);
				}
			});
			void read.then(settle, settle);
		});
	};

	/**
	 * Steering for this session's addresses, when the mesh has inboxes.
	 * `held` asks the turn a start held for a pause that waited in its
	 * inbox, once its first look has read every inbox and found none to
	 * hold it, and nothing it took there started a turn of its own.
	 */
	const steer = (root: string | undefined, held: () => void = () => {}) => {
		m.steering?.stop();
		m.steering = undefined;
		m.steerRoot = root;
		starts += 1;
		const mine = starts;
		lookBegan = false;
		turned = false;
		left = Promise.resolve();
		putBack = undefined;
		m.pausing.ahead(false);
		if (root === undefined) return;
		m.steering = createSteering({
			root,
			addresses: () => m.peer?.addresses ?? [],
			leaves: leavesForStart,
			deliver: (one, inbox) => {
				// Never the person's carry: `by` names whom the steer claims
				// carries it, an orchestrator or this machine's node, not proof
				// of who wrote it (lib/mesh/steer.ts).
				// A carry is judged by what the last one latched, and one that
				// never left lets that go only as its mark is looked at: so it
				// is looked at here, before the carry its node tries again.
				if (one.ordered || one.act === "carry") takesNothing();
				if (one.ordered) {
					const { ordered } = one;
					// Put back as its node wrote it, by a seat that starts again
					// first: the start that follows takes it up from this inbox,
					// which this seat leaves as it lies from here.
					void m.ordering.order(takenFrom(ordered, inbox), (endedRun) => {
						const written = orderedAsWritten(ordered, endedRun);
						giveSteer(root, basename(inbox), written);
						const heard = m.restartAsked;
						// One quitting already keeps none to tell a later ask from.
						const quits = heard?.restarting === true;
						putBack = { heard: quits ? undefined : heard };
					});
					return;
				}
				if (one.act === "carry") {
					if (one.to !== undefined) void m.pausing.carry(one.to, one.from);
					return;
				}
				if (one.act === "fill") {
					fillPrompt(m.ctx, one.text);
					return;
				}
				if (one.act === "move") {
					if (isMoveTarget(one.to)) m.moving.move(one.to);
					return;
				}
				if (one.act === "answer") {
					answerFromAway(one, inbox);
					return;
				}
				// A resume, a talk or typing says the person is at the desk; a
				// cell's resume says only that a cell woke it.
				if ((one.act === "resume" && isFromPerson(one.from)) || !one.act) {
					m.moving.cancel();
				}
				// Resume with words is a talk; any other act is only the act.
				if (one.act && !(one.act === "resume" && one.text)) {
					const held = m.peer?.paused ?? false;
					// Its time, so a Stop written before the run it would end is dropped.
					m.pausing.act(one.act, one.from, one.at);
					// A resume that lifted a pause carried on with a turn.
					if (one.act === "resume" && held && !(m.peer?.paused ?? false)) {
						turned = true;
					}
					return;
				}
				// Its time, so a Pause written after it isn't taken as ended by it.
				m.pausing.talked(one.at, one.from);
				const idle = m.ctx?.isIdle?.() ?? true;
				// Words that wait for the run to end are read as it ends, idle.
				const said = steerText(one, {
					busy: steerDelivery(one, idle) === "steer",
				});
				m.talks.opened(one, inbox, said);
				// A session that takes nothing: its talk says why no reply is
				// coming rather than standing at delivered, and its words stay
				// out of a log the session is leaving.
				const away = takesNothing();
				if (away !== undefined) {
					m.talks.turned(one.id, away);
					return;
				}
				// Still paused after them: another's words, to a session its
				// person holds. Handed over with no turn, to read once resumed,
				// so the pause holds without a run started to be ended. In a run
				// still ending, pi appends them once the turn's tool results are
				// in, so they outlast the run's end. Its talk gets no reply.
				if (m.pausing.paused) {
					m.pi.sendMessage(
						{ customType: HELD_TALK, content: said, display: true },
						{ triggerTurn: false },
					);
					m.talks.held(one.id);
					return;
				}
				// The turn it starts, or the run it goes into, is one the person
				// waits on, as on one typed; when they were written goes with
				// them, since a session can take them long after.
				if (isPersonsTalk(one)) {
					const at = steerWrittenAt(one);
					m.pi.events.emit(PERSON_TALKED, {
						intoRun: !idle,
						...(at === undefined ? {} : { at }),
					});
				}
				steered(said, idle, one);
			},
			setAside: (inbox, names) => {
				if (!m.ctx?.hasUI) return;
				m.ctx.ui.notify(
					`Talk: set aside ${names.join(", ")} in ${inbox}, which held no text to deliver.`,
					"warning",
				);
			},
			undelivered: (one, inbox) => {
				if (!m.ctx?.hasUI) return;
				m.ctx.ui.notify(
					`Talk: ${one.file} in ${inbox} was taken but could not be delivered, so it is gone: send it again.`,
					"warning",
				);
			},
		});
		left = readLeft(root, mine);
		setTimeout(() => {
			if (mine === starts) {
				lookBegan = true;
				lookBegins?.();
			}
			let read = false;
			void Promise.resolve(m.steering?.look())
				.then((whole) => {
					read = whole === true;
				})
				.catch(takenAtNextLook)
				.finally(() => {
					if (mine !== starts) return;
					// Taken or not, what waits now says for itself when it is.
					m.pausing.ahead(false);
					// Every inbox read and no pause landed: the turn held for
					// one is asked. An inbox that couldn't be read may hold
					// the Pause still, a session that ended has no steering
					// left to read one, and a turn started at this look reads
					// what was handed over itself.
					if (read && !turned) held();
				});
		}, FIRST_STEER_MS).unref?.();
	};

	/**
	 * Settles once this start knows whether a pause was left for it, for
	 * the start to wait on before it hands anything over; at the latest
	 * as its first look begins, and at once where it has no inboxes.
	 */
	const pauseLeft = (): Promise<void> => left;

	return { steered, answerFromAway, steer, pauseLeft };
}

/** What createSteerer gives the modules after it. */
export type Steerer = ReturnType<typeof createSteerer>;
