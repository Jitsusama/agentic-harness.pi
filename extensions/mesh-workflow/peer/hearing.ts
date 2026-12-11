/**
 * Hearing the mesh: who is still there, taking each message once, judging
 * what attention it gets here, and chasing what went unanswered.
 *
 * Long because taking a message live, catching up on what was missed and
 * routing both share one read front, one marker and what was withdrawn
 * meanwhile, so a split by reason would pass that state between files;
 * the catch-up may move out once it no longer needs the live route's.
 */

// How long a message heard may take to judge.
import { JUDGE_MS } from "../../../lib/classifier/jev.ts";
import { hosted } from "../../../lib/core/session/index.ts";
import { singleFlight } from "../../../lib/internal/process/single-flight.ts";
import { lastRun, restingLine } from "../../../lib/internal/session/ending.ts";
import { firstPromptPending } from "../../../lib/internal/session/first-prompt.ts";
import { namesLanding } from "../../../lib/internal/session/landings.ts";
import {
	askWake,
	askWakeForMessage,
	isParked,
	parkedSessions,
} from "../../../lib/internal/session/park.ts";
import { settledWithin } from "../../../lib/internal/settled.ts";
import { heldElsewhereIn, sessionAddress } from "../../../lib/mesh/address.ts";
import {
	attend,
	type Concern,
	concernFrom,
	concernQuestionFor,
	concernState,
	type Heed,
	mentions,
	type Receiver,
} from "../../../lib/mesh/attention.ts";
import {
	bearingsIn,
	keeperStands,
	keepHeard,
} from "../../../lib/mesh/bearing.ts";
import { caughtUp, MOST_CAUGHT_UP } from "../../../lib/mesh/damping.ts";
import { flowsAt } from "../../../lib/mesh/flow.ts";
import {
	type GoneElsewhere,
	goneElsewhere,
	goneSince,
} from "../../../lib/mesh/gone-elsewhere.ts";
import {
	groupNamed,
	hears,
	homeOf,
	isJoinable,
} from "../../../lib/mesh/group.ts";
import { awaitedSessions, changesOf } from "../../../lib/mesh/lease.ts";
import { census } from "../../../lib/mesh/liveness.ts";
import {
	asksEach,
	clock,
	isHomeTo,
	isPutTo,
	type Message,
	reaches,
	senderIdentity,
	shortId,
} from "../../../lib/mesh/message.ts";
import { isUnread, type Unread } from "../../../lib/mesh/message-file.ts";
import { answeredByName, namedAmong } from "../../../lib/mesh/named-answer.ts";
import { nodeSocket, servedAt } from "../../../lib/mesh/node.ts";
import { ASK_AGAIN_MS, shortAgain } from "../../../lib/mesh/owed.ts";
import {
	parkedAmong,
	wakeForCarriedIn,
	wakeSteered,
} from "../../../lib/mesh/parked.ts";
import {
	joinRefused,
	MOST_GROUPS,
	type Presence,
	roomToBringBack,
	roomToJoin,
} from "../../../lib/mesh/presence.ts";
import { seenAtStart } from "../../../lib/mesh/reading.ts";
import {
	readsAsReceptor,
	type Unvouched,
	unvouched,
	VOUCH_AGAIN_MS,
	vouchedOnly,
} from "../../../lib/mesh/receptor.ts";
import type { Judge } from "../../../lib/mesh/routing.ts";
import { isStopped } from "../../../lib/mesh/stop.ts";
import {
	answeredBy,
	answers,
	answersQuestion,
	depthOf,
	mayReplace,
	type Self,
	sentBy,
} from "../../../lib/mesh/thread.ts";
import { dayOf, readEachOff } from "../../../lib/mesh/transport.ts";
import {
	CATCH_UP_FAILED,
	HELD_ELSEWHERE,
	NOTED,
	UNVOUCHED,
} from "../delivery.ts";
import { takenAtNextLook } from "../steer.ts";
import type { Handing } from "./handing.ts";
import {
	answeringAt,
	delivered,
	type Heeded,
	LEFT_MS,
	ledBy,
	type MeshState,
	STOPPED,
} from "./mesh.ts";
import { ownWindowNow } from "./own-window.ts";

/** Wakes kept to tell a later ask from a first, before they are let go. */
const MOST_ASKED = 1000;

/** Questions kept as answered, and messages as read for what they name, before they are let go. */
const MOST_NAMED_KEPT = 1000;

/**
 * The parked peers each message carried in was asked to wake, by any
 * hearing in this process: every running peer judges every arrival, and
 * a host runs many, whose holder would otherwise be asked the same wake
 * once a conversation.
 */
const askedWakes = new Set<string>();

/** Ask `session`'s holder to wake it for `messageId`, once a process. */
function askWakeOnce(session: string, messageId: string): void {
	const asked = `${session} ${messageId}`;
	if (askedWakes.has(asked)) return;
	askWakeForMessage(session, messageId);
	if (askedWakes.size >= MOST_ASKED) askedWakes.clear();
	askedWakes.add(asked);
}

/**
 * What a start's catch-up holds the read front with while it lists, an
 * id below every message's, so nothing handed over meanwhile is passed.
 */
const LISTING = "";

/** Whether an id was stamped on a day before another's, both in time. */
function dayBefore(id: string, other: string): boolean {
	const day = dayOf(id);
	const otherDay = dayOf(other);
	return day !== undefined && otherDay !== undefined && day < otherDay;
}

/** A message the catch-up couldn't take, and why. */
interface Untaken {
	readonly id: string;
	readonly why: string;
}

/** What a throw says, whatever was thrown. */
function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** How this peer hears and routes what reaches it. */
export function createHearing(m: MeshState, f: Handing) {
	/**
	 * The run end whose `Blocked:` or `Waiting:` line last woke this peer:
	 * one wake a resting run, so news after it waits for a run to rest again.
	 */
	let wokeFor: string | undefined;

	// A line that names a question answers it (named-answer.ts): the
	// questions answered already, by name or by a reply, and what each
	// message lately heard answers so, by its id.
	const namedOnce = new Set<string>();
	const namedBy = new Map<string, Message[]>();
	const named = namedAmong(() => m.transport.recentIds());
	const answeredOnce = (question: string) => {
		if (namedOnce.size >= MOST_NAMED_KEPT) namedOnce.clear();
		namedOnce.add(question);
	};

	/** Count who is live, of `everyone` when a clock has just listed them. */
	const countLive = async (everyone?: readonly Presence[]) => {
		try {
			const { present } = await census(everyone ?? m.presences.all());
			m.live = new Set(present.map((one) => one.session));
		} catch {
			// Uncounted, the last count stands.
		}
	};

	/**
	 * Who the live peers are parked on, for the machine queue to give
	 * their heavy work its turn first (see lib/internal/priority/awaited.ts).
	 */
	const awaited = () =>
		awaitedSessions(
			m.board.all(),
			// This peer is there whether or not it was counted yet.
			m.presences
				.all()
				.filter(
					(one) =>
						one.session === m.peer?.session ||
						(m.live?.has(one.session) ?? true),
				),
		);

	const askFlows = () => {
		m.flows = flowsAt(nodeSocket(m.env));
	};

	/**
	 * Tell both sides when this peer leaves its quest's address to a
	 * live peer that already signs with it: two sessions on one quest
	 * are how work gets done twice, so each is asked to say what it
	 * takes. A change of signature is said on screen.
	 */
	const identity = () => {
		if (!m.peer) return;
		const holder = m.peer.yieldedTo;
		const quest = holder?.addresses[0];
		if (holder && quest && holder.session !== m.leftTo) {
			const sig = m.peer.signature;
			const message = m.transport.send({
				from: sig,
				to: [homeOf(quest)],
				intent: "fyi",
				text: `${sig} has quest ${quest} loaded too. ${quest} stays this peer's address and ${sig} signs as itself; both hear the quest's group. Say which part of the quest each is taking, so neither repeats the other's work.`,
				...senderIdentity(),
			});
			m.seen.add(message.id);
			m.pi.sendMessage(
				{
					customType: NOTED,
					content: `Another live session, ${quest}, already has this quest loaded and signs with its address, so this peer signs as ${sig} until it ends; both hear the quest's group, and ${quest} has been told. Before starting on the quest, see what ${quest} is on (mesh_groups) and agree with it which part each takes, so neither repeats the other's work.`,
					display: true,
					details: { ...delivered([], []), leftTo: holder.session },
				},
				{ triggerTurn: false },
			);
		}
		m.leftTo = holder?.session;
		if (
			m.signed !== undefined &&
			m.signed !== m.peer.signature &&
			m.ctx?.hasUI
		) {
			m.ctx.ui.notify(
				`Mesh: this peer signs as ${m.peer.signature} now`,
				"info",
			);
		}
		m.signed = m.peer.signature;
	};

	/** The session's classifier, if it is found in time to judge with. */
	const classifierWithin = () =>
		m.classifier ? settledWithin(m.classifier, JUDGE_MS) : undefined;

	/** Whose business a message is, by the classifier, or nothing. */
	const judge = async (
		message: Message,
		receiver: Receiver,
	): Promise<Concern | undefined> => {
		// What is sent to this peer is noted whatever it says, so asking
		// about it would spend a call on an answer nothing reads.
		if (isHomeTo(message, receiver.addresses)) return undefined;
		// What the words already show needs no classifier: naming this peer
		// or what it owns is about its work.
		if (mentions(message, receiver)) return "receiver";
		try {
			const found = await classifierWithin();
			if (!found?.ok) return undefined;
			const result = await settledWithin(
				found.classify(
					{
						state: concernState(message, receiver),
						questions: concernQuestionFor(receiver),
					},
					AbortSignal.timeout(JUDGE_MS),
				),
				JUDGE_MS,
			);
			return result?.stopReason === "stop"
				? concernFrom(result.answers.about)
				: undefined;
		} catch {
			// An unjudged message is noted, which is never wrong for long.
			return undefined;
		}
	};

	/**
	 * The classifier's pick of a group for a message its sender named
	 * none for, or nothing, in which case it is routed by rule.
	 */
	const routing: Judge = async (context) => {
		const found = await classifierWithin();
		if (!found?.ok) return undefined;
		const result = await settledWithin(
			found.classify(context, AbortSignal.timeout(JUDGE_MS)),
			JUDGE_MS,
		);
		return result?.stopReason === "stop" ? result.answers.to : undefined;
	};

	// What the withdrawals taken since a start began withdraw, counted as
	// each is taken rather than once it is judged: the catch-up, reading
	// off the thread, and a message still judged would else hand the
	// message withdrawn over after what withdrew it.
	let withdrawnMeanwhile = new Set<string>();

	// Withdrawals taken while what they name couldn't be read, by the id
	// they name, each kept, since one from a sender who may not withdraw
	// it must not hide one who may: read at last, even by a catch-up that
	// claimed it before, the message is withdrawn as it would have been,
	// never handed over after what withdrew it. Kept across a start in this
	// runtime: one handed over before it is seen at the next start and not
	// read again, so begun afresh, the original would be handed after it.
	const withdrawalsAhead = new Map<string, Message[]>();

	/**
	 * The attention each message gets here, judged together. Starting,
	 * it is a catch-up: nothing takes a turn, and a long one is held to what
	 * a peer starting can take in.
	 */
	const routeNow = async (arrived: readonly Message[], starting = false) => {
		if (arrived.length === 0 || !m.ctx || !m.peer) return;
		// The peer this was routed for: a session that ends while it is
		// judged leaves the rest undone (see session_shutdown).
		const routedFor = m.peer;
		// Only the node speaks as a receptor, but anything the account writes
		// lands in the folder, so one under a receptor's name is shown only
		// when the node serves it as written, and dropped, said in the log,
		// otherwise. A batch holding none never waits on the node; one that
		// does waits as a whole, so its messages keep their order: the node
		// is asked, then again after each of VOUCH_AGAIN_MS, each ask given
		// its patience. A catch-up asks again once only, since what it
		// reads was written before this session started, so the node has
		// long had it, and a planted file holds back its first turn no
		// longer than it must. One dropped is handed
		// over as needing nothing more, or the read marker would stop
		// behind it for the rest of the session. Drops are said once the
		// wait is over, and only to the session they were routed for, since
		// one that ended or switched meanwhile has no log of its own here.
		const drops: [Message, Unvouched][] = [];
		const messages = arrived.some((one) => readsAsReceptor(one.from))
			? await vouchedOnly(
					arrived,
					(ids) => servedAt(nodeSocket(m.env), ids),
					(message, why) => drops.push([message, why]),
					starting ? VOUCH_AGAIN_MS.slice(0, 1) : VOUCH_AGAIN_MS,
				)
			: arrived;
		if (m.peer !== routedFor) return;
		for (const [message, why] of drops) {
			m.pi.appendEntry(UNVOUCHED, {
				id: message.id,
				from: message.from,
				why: unvouched(message.from, message.id, why),
			});
		}
		if (drops.length > 0) f.handedOver(drops.map(([message]) => message));
		if (messages.length === 0 || !m.ctx) return;
		// A node's word that another machine's session holds an address
		// this peer signed with: it signs as itself before it says more, so
		// its words are taken, and goes on answering to the address. The
		// word is one node's, of a session this machine can't see, and a
		// stale one cost eight live seats their names on 5 December; a
		// session this machine does see holding the address takes it by
		// the rules that need no word (address.ts, and a node's refusal of
		// a presence, state.ts). It says so in its log, since nothing else
		// would show why it no longer signs with that address. The word is
		// known by its sender's name alone (NODE_SPEAKS), so the entry
		// names who signed it rather than saying the node spoke.
		const own = sessionAddress(m.peer.session);
		for (const message of messages) {
			const held = heldElsewhereIn(message, own);
			if (held === undefined || !m.peer.signAsItself(held)) continue;
			m.pi.appendEntry(HELD_ELSEWHERE, {
				address: held,
				id: message.id,
				from: message.from,
				why: `a word signed ${message.from} says a session on another machine answers to ${held}, so this session signs as ${m.peer.signature} until it starts or reloads again; it still answers to ${held}, which nothing this machine shows holds but this session`,
			});
		}
		m.peer.refresh();
		identity();
		// What it changes now tells its business from another's best.
		const receiver: Receiver = {
			...m.peer.receiver,
			changing: changesOf(m.board.of(m.peer.session)?.leases ?? []),
		};
		const self: Self = { addresses: m.peer.addresses, ...senderIdentity() };
		const listener = m.peer.listener;
		// Every address the orchestrator signs with, so a pivot under
		// either its quest's or its session's is known as its own.
		const orchestrator = m.peer.orchestratedBy
			? addressesOf(m.peer.orchestratedBy)
			: undefined;
		const read = (id: string) => m.transport.read(id);
		const everyone = m.presences.all();
		const stopped = messages.map((message) =>
			isStopped(message, m.peer?.stops ?? [], everyone),
		);
		const answering = messages.map((message) => answers(message, read, self));
		// What an orchestrator can read from a sender's presence rather than
		// its message: only an orchestrator is spared, since only it is sent
		// status (RSCH-20261031-GUDOJV, piece 1).
		const restating = messages.map(
			(message) =>
				m.peer?.orchestrates !== undefined &&
				message.intent === "fyi" &&
				namesLanding(
					message.text,
					everyone.find((one) => one.addresses.includes(message.from))
						?.landings ?? [],
				),
		);
		const led = messages.map(
			(message) =>
				routedFor.orchestrates !== undefined &&
				ledBy(
					everyone.find((one) => one.addresses.includes(message.from)),
					routedFor.addresses,
				),
		);
		const asked = messages.map(
			(message) =>
				answersQuestion(message, read, self) ||
				namedOwn(message, self).length > 0,
		);
		const concerns = await Promise.all(
			messages.map((message, at) =>
				// A peer hearing only what is put to it glances at the rest
				// whatever the classifier says, so it isn't asked.
				stopped[at] ||
				answeringAt(answering, at) ||
				receiver.hears === "addressed"
					? undefined
					: judge(message, receiver),
			),
		);
		if (m.peer !== routedFor) return;
		// Withdrawn while it was judged, a message is never handed over after
		// what withdrew it, nor owed: let go, as the withdrawal hands it over.
		const routed = messages.flatMap((message, at) =>
			withdrawnMeanwhile.has(message.id) ? [] : [{ message, at }],
		);
		if (routed.length < messages.length) {
			letGo(
				messages
					.filter((message) => withdrawnMeanwhile.has(message.id))
					.map((message) => message.id),
			);
		}
		// Never while starting: the first prompt is about to run, and pi
		// refuses a second turn asked for beside it.
		const idle = !starting && (m.ctx.isIdle?.() ?? false);
		// An idle peer whose run ended blocked on or waiting for a peer
		// waits on that peer's next word, sent to it however it is sent,
		// once a run. Only a peer
		// present here counts, by the addresses its presence gives, so a stray
		// word a line holds, such as "main", names nobody. That guards against
		// a name, not a forger: a `from` is only what the sender wrote, as
		// everywhere on the mesh. One from another realm is another principal
		// (unanswered.ts), never the peer named here.
		const ended = idle ? lastRun(m.ctx.sessionManager) : undefined;
		const blocked =
			ended && ended.id !== wokeFor ? restingLine(ended.text) : undefined;
		const awaiting = messages.map((message) => {
			if (blocked === undefined || message.fromRealm !== undefined) {
				return false;
			}
			const sender = everyone.find((one) =>
				one.addresses.includes(message.from),
			);
			return (
				sender !== undefined &&
				mentions({ text: blocked }, { addresses: sender.addresses, owns: [] })
			);
		});
		const raisedAll: Heed[] = routed.map(({ message, at }) => {
			const replaced = replacedBy(message);
			if (replaced) {
				// A question withdrawn is owed no answer, so it is never asked
				// again, nor taken up once another peer lets it go; and so even
				// when its sender has since been stopped, whose withdrawal is
				// otherwise only a glance.
				m.owing.withdrawn(replaced.id);
				m.left.delete(replaced.id);
				m.glances.drop(replaced.id);
				m.acts?.drop((one) => one.message.id === replaced.id);
				f.handedOver([replaced]);
			}
			// Stopped is absolute: a line, never more, whatever it is.
			if (stopped[at]) return { attention: "glance", why: STOPPED };
			const judged = attend(message, {
				receiver,
				idle,
				answers: answeringAt(answering, at),
				asked: answeringAt(asked, at),
				...(awaiting[at] ? { awaits: true } : {}),
				askedEach: asksEach(message, listener),
				now: Date.now(),
				...(restating[at] ? { restates: true } : {}),
				...(led[at] ? { led: true } : {}),
				...(orchestrator ? { orchestrator } : {}),
				...(concerns[at] ? { concern: concerns[at] } : {}),
			});
			// What a starting peer catches up on rides the first prompt. A
			// peer started with none, as a parked one is woken by a message,
			// has no turn coming but this one: on 6 November a question
			// that woke one was only noted, owed nothing, and the peer
			// parked again with it unanswered.
			const worth: Heed =
				starting && judged.attention === "turn" && firstPromptPending()
					? {
							attention: "note",
							why: judged.why,
							...(judged.put ? { put: true } : {}),
						}
					: judged;
			// A withdrawal reaches in full everyone who heard what it
			// withdraws, and what it withdraws is never handed over after it.
			// A peer hearing only what is put to it glanced at the original,
			// so a glance takes its place.
			const heard =
				replaced !== undefined &&
				receiver.hears !== "addressed" &&
				reaches(replaced, listener, senderIdentity().pid);
			return heard && worth.attention === "glance"
				? { attention: "note", why: "replacing what this peer heard" }
				: worth;
		});
		const homes = m.peer.addresses.map(homeOf);
		const raisedEach =
			starting && routed.length > MOST_CAUGHT_UP
				? caughtUp(
						routed.map(({ message, at }, raised) => ({
							message,
							heed: raisedAll[raised] as Heed,
							own:
								message.intent === "hold" ||
								answeringAt(answering, at) ||
								answeringAt(asked, at) ||
								message.to.some((group) => homes.includes(group)),
						})),
					)
				: raisedAll;
		const damped: string[] = [];
		const inFull: Message[] = [];
		const heeded: Heeded[] = routed.map(({ message }, at) => {
			const raised = raisedEach[at] as Heed;
			const heed = m.damper.damp(
				message,
				raised,
				depthOf(message, read),
				Date.now(),
				inFull,
			);
			if (heed.attention !== raised.attention) damped.push(heed.why);
			if (heed.attention !== "glance") inFull.push(message);
			return { message, heed };
		});
		f.say(damped);
		if (heeded.some(({ heed }) => heed.unblocks && heed.attention === "turn")) {
			wokeFor = ended?.id;
		}
		for (const { message, heed } of heeded) {
			if (heed.attention === "glance") f.glance(message, heed.why);
			if (heed.attention === "act") m.acts?.add({ message, heed });
		}
		const now = heeded.filter(
			({ heed }) => heed.attention === "note" || heed.attention === "turn",
		);
		f.note(
			now,
			now.some(({ heed }) => heed.attention === "turn"),
		);
	};

	/**
	 * {@link routeNow}, counted as heard and not yet handed over while it
	 * runs (handing.ts): it waits on the node and the classifier, and a
	 * park made meanwhile would leave what was heard untaken.
	 */
	const route = (arrived: readonly Message[], starting = false) =>
		f.under(() => routeNow(arrived, starting));

	/**
	 * The earlier message this one validly replaces, if any: only one whose
	 * envelope names the id its file is read under, since what it replaces
	 * is handed over by that id, and an envelope naming another, such as
	 * the catch-up's listing's, would let go a hold it never took.
	 */
	const replacedBy = (message: Message): Message | undefined => {
		if (message.supersedes === undefined) return undefined;
		const original = m.transport.read(message.supersedes);
		return original?.id === message.supersedes && mayReplace(message, original)
			? original
			: undefined;
	};

	/**
	 * Whether this id is for this peer to read now, marked seen first so
	 * that nothing else takes it meanwhile.
	 */
	const claim = (id: string): boolean => {
		if (m.seen.has(id) || !m.peer) return false;
		m.seen.add(id);
		// From a day before the catch-up's, so only an old copy written back
		// at the top: passed by unread, as the catch-up passes its day. A
		// week written back, about 48,000 files on 14 November, would have
		// every session read and parse each in one burst.
		return !(m.caughtUpFrom !== undefined && dayBefore(id, m.caughtUpFrom));
	};

	/**
	 * A message as it lands, read on the thread, as one alone is, or by
	 * `how`, as a look reads it.
	 */
	const take = (id: string, how = m.asWrittenNow): Message | undefined => {
		if (!claim(id)) return undefined;
		// As it lies, since route asks the node to vouch for one under a
		// receptor's name; until then it ends no hold and answers nothing.
		const read = how(id);
		const one = taken(id, isUnread(read) ? undefined : read);
		// Held on the front by the catch-up while its file couldn't be read:
		// read at last, and not this peer's or no message, its file gone
		// since, it is let go as the catch-up lets such a one go, or it
		// would keep the marker behind it, and be asked after at every
		// look, for the rest of the session. Unread still, it stays held.
		if (!isUnread(read) && heldUnread.delete(id) && one === undefined) {
			letGo([id]);
		}
		return one;
	};

	/**
	 * A message taken as {@link take} does, or, when its taking throws,
	 * held on the front, however far its taking got, so the marker stays
	 * behind it and the next start catches up on it, and named in
	 * `untaken` with why.
	 */
	const takeHolding = (
		id: string,
		untaken: Untaken[],
		how = m.asWrittenNow,
	): Message | undefined => {
		try {
			return take(id, how);
		} catch (error) {
			m.front.taken(id);
			untaken.push({ id, why: errorText(error) });
			return undefined;
		}
	};

	// What the catch-up holds on the front as couldn't be read now, until
	// it is read, as a message or as none.
	let heldUnread = new Set<string>();

	// A look asked for while the start caught up, owed once it is done.
	let lookPassedOver = false;

	// What a look read as no message, by id, with how it was filed then.
	// Such an id is unseen again, so that one caught half written is
	// taken once it is whole; but one torn for good or waiting to cross
	// to another realm stays so, and every session read each again at
	// every look: 12,300 files in 20 s on a host on 7 December, against
	// 31 new. Kept across a start in this runtime, since it says what a
	// file holds, whoever reads it.
	const noMessage = new Map<string, string>();

	/** Whether a look read this id as no message, filed then as it is now. */
	const stillNoMessage = (id: string): boolean => {
		const filed = noMessage.get(id);
		return filed !== undefined && filed === m.transport.filedAs(id);
	};

	/**
	 * A message as a look reads it, as it lies. One read as no message is
	 * kept so by how it was filed just before the read, never after:
	 * written on meanwhile, it is then filed otherwise than kept, and the
	 * next look reads it again. One that couldn't be read now, for a
	 * passing reason, says nothing of its file and is never kept so.
	 */
	const readByALook = (id: string): Message | Unread | undefined => {
		const filed = m.transport.filedAs(id);
		const read = m.asWrittenNow(id);
		if (read === undefined && filed !== undefined) noMessage.set(id, filed);
		return read;
	};

	/**
	 * What reaches this peer since `since`, listed and read off the
	 * thread: on 26 November one start's catch-up, read a file at a time
	 * on it, held its host's every conversation for 32 s. Nothing, when
	 * the peer started again meanwhile and reads afresh.
	 *
	 * Each id is taken on the front as it is claimed, before its read, so
	 * a message heard meanwhile is routed at once without carrying the
	 * marker past one still being read; those that turn out not to be
	 * handed over are let go once read. None is let go when listing or
	 * taking them throws: held, they keep the marker where it was for the
	 * rest of the session, so the next start catches up on them, rather
	 * than passing them by unshown for good, already seen here. Nor is one
	 * whose file couldn't be read now for a passing reason, such as a full
	 * table of open files, which the minute's look reads again: one gone,
	 * never to be read, torn or not a message
	 * is no message, and let go.
	 */
	const catchUp = async (since: string): Promise<Message[]> => {
		const front = m.front;
		// Overtaken by a start in this runtime, which makes a front of its
		// own, or by its session's end, a reload's among them, which leaves
		// no peer: either way it is no longer this start's to read.
		const startedFor = m.peer;
		const standing = () => m.front === front && m.peer === startedFor;
		lookPassedOver = false;
		withdrawnMeanwhile = new Set();
		const withdrawn = withdrawnMeanwhile;
		heldUnread = new Set();
		// Held, before anything here waits, until what it lists is taken:
		// a message the watcher handed over while it listed would else carry
		// the marker past the backlog not yet claimed, which a restart then
		// never caught up on.
		front.taken(LISTING);
		// The top listed once for both: twice at once, it was the slowest
		// step of a start.
		const listed = await m.transport.listFromDayOf(since);
		if (!standing()) return [];
		for (const id of seenAtStart(listed.top, since)) m.seen.add(id);
		const claimed = listed.ids.filter((id) => id > since && claim(id));
		for (const id of claimed) front.taken(id);
		letGo([LISTING]);
		// Read no further once overtaken: a restart would else read the
		// same backlog twice at once, the very load it spreads.
		const written = await readEachOff(
			{ readOff: m.asWrittenOffNow },
			claimed,
			standing,
		);
		if (!standing()) return [];
		const caught: Message[] = [];
		const passed: string[] = [];
		const untaken: Untaken[] = [];
		for (const [at, id] of claimed.entries()) {
			const read = written[at];
			// Couldn't be read now: held, so the marker stays behind it and the
			// next start reads it again; unseen, the minute's look may take it
			// meanwhile, if it lies at the top.
			if (isUnread(read)) {
				m.seen.delete(id);
				heldUnread.add(id);
				continue;
			}
			// One whose taking throws is held alone, as one unread is, so the
			// rest of the backlog is handed over as it would have been.
			let one: Message | undefined;
			try {
				one = taken(id, read);
			} catch (error) {
				untaken.push({ id, why: errorText(error) });
				continue;
			}
			if (one && !withdrawn.has(one.id)) caught.push(one);
			else passed.push(id);
		}
		letGo(passed);
		if (untaken.length > 0) sayUntaken(untaken);
		return caught;
	};

	/**
	 * What the catch-up or a look couldn't take, said by id in the
	 * session's log whatever the screen, and on the screen where there is
	 * one: held, each reaches this session only once it starts again.
	 */
	const sayUntaken = (
		untaken: readonly Untaken[],
		doing = "catching up at start",
	) => {
		for (const one of untaken) m.pi.appendEntry(CATCH_UP_FAILED, one);
		if (!m.ctx?.hasUI) return;
		const each = untaken.map(({ id, why }) => `${id} (${why})`).join(", ");
		m.ctx.ui.notify(
			`Mesh: ${doing} couldn't take ${each}, so ${untaken.length === 1 ? "it reaches" : "they reach"} this session only once it starts again.`,
			"warning",
		);
	};

	/**
	 * These were taken but are not to be handed over, so the marker passes
	 * them, and those handed behind them meanwhile.
	 */
	const letGo = (ids: readonly string[]) => {
		const to = m.front.letGo(ids);
		if (to !== undefined && m.peer) m.transport.markRead(m.peer.signature, to);
	};

	/**
	 * A claimed message, as it was read: what it ends and answers counted,
	 * and the message itself when it reaches this peer.
	 */
	const taken = (
		id: string,
		read: Message | undefined,
	): Message | undefined => {
		if (!m.peer) return undefined;
		// A file caught half written reads as nothing: the next look takes
		// it again rather than counting it seen and losing it for good.
		if (!read) m.seen.delete(id);
		// One whose envelope names another id is no message of this file's,
		// and passed by as seen: the front is held by file and handed by
		// envelope, so handing it would let go another's hold, the
		// catch-up's listing among them.
		const written = read?.id === id ? read : undefined;
		const message =
			written && !readsAsReceptor(written.from) ? written : undefined;
		// Woken for before what reaches this peer is sorted out, since a
		// question carried in to a parked peer's own home reaches no peer
		// running here. Not held to this peer's catch-up mark, since mail
		// carried in late keeps its sender's older stamp: the parked peer's
		// own marker passes over what it read, and the clock what lapsed.
		if (message) wakeForElsewhere(message);
		// A hold this peer waits on can end in a message to a group it does
		// not hear, so ends are looked for before what reaches it.
		const end = message ? m.leasing.ended(message) : undefined;
		if (end) m.resumes?.add(end);
		// Answers are counted wherever they went, so a question to a group
		// one peer took up is known as answered by every other. One that
		// only proposes an answer leaves the question open, and a reply to
		// a proposal answers what it was proposed for, when its sender was
		// asked. That reply closes this peer's own ask only once it reaches
		// this peer, so an asker is never left told nothing.
		const reached =
			written !== undefined &&
			reaches(written, m.peer.listener, senderIdentity().pid);
		if (
			message &&
			!sentBy(message, { addresses: m.peer.addresses, ...senderIdentity() })
		) {
			// Looking a sender up reads every presence, so only once it counts.
			let addresses: readonly string[] | undefined;
			const replier = () => {
				addresses ??= addressesOf(message.from);
				return addresses;
			};
			const credited = answeredBy(
				message,
				(one) => m.transport.read(one),
				replier,
			);
			for (const [n, re] of credited.entries()) {
				m.answered.add(re);
				// Answered by a reply, a later line that names it answers nothing.
				answeredOnce(re);
				if (n === 0 || reached) m.awaiting.answered(re, replier);
			}
			// A line put to this peer that names a question it asked answers
			// it too (named-answer.ts); put to it, it reaches it.
			const self = { addresses: m.peer.addresses, ...senderIdentity() };
			for (const question of namedOwn(message, self)) {
				m.awaiting.answered(question.id, replier);
			}
		}
		if (!reached) return undefined;
		// An old copy written back at the top, as a link to another machine
		// does, is counted above but never handed over. On 14 November one
		// wrote a week of expired messages back, and every session took
		// each as new, its questions and pivots with a turn.
		if (m.caughtUpFrom !== undefined && id <= m.caughtUpFrom) return undefined;
		// The marker passes it only once it is handed over (see reading.ts).
		m.front.taken(id);
		// One under a receptor's name brings nobody into a group either.
		if (!message) return written;
		// A bearing laid in a group this peer hears is kept on its machine,
		// for a peer joining that group here later to be handed whole;
		// never one from a peer it stopped. Its keeper stands while its
		// session is counted live, as the tool that lays one counts it: a
		// presence file alone outlasts its session.
		const everyone = m.presences.all();
		if (!isStopped(message, m.peer.stops, everyone)) {
			const groups = m.peer.groups;
			keepHeard(
				bearingsIn(m.paths.mesh),
				message,
				keeperStands(
					everyone.filter((one) => m.live?.has(one.session) ?? true),
				),
				(group) => hears(groups, group),
			);
		}
		const ahead = withdrawalsAhead.get(id);
		if (ahead !== undefined) {
			withdrawalsAhead.delete(id);
			if (ahead.some((one) => mayReplace(one, message)))
				withdrawnMeanwhile.add(id);
		}
		// What it withdraws is withdrawn from now, while it is still to be
		// judged, so the catch-up or a route still judging what it withdraws
		// never hands that over after it.
		const replaced = replacedBy(message);
		if (replaced) withdrawnMeanwhile.add(replaced.id);
		else if (
			message.supersedes !== undefined &&
			!(
				m.caughtUpFrom !== undefined &&
				dayBefore(message.supersedes, m.caughtUpFrom)
			)
		) {
			withdrawalsAhead.set(message.supersedes, [
				...(withdrawalsAhead.get(message.supersedes) ?? []),
				message,
			]);
		}
		// Brought into a group by another peer: it joins without being
		// asked, as Joel wants agents to organise themselves, and the note
		// it gets says how to leave.
		if (
			message.invite !== undefined &&
			!isStopped(message, m.peer.stops, m.presences.all()) &&
			isHomeTo(message, m.peer.addresses) &&
			groupNamed(message.invite) === message.invite &&
			message.invite.startsWith("#") &&
			isJoinable(message.invite)
		) {
			// Too full to join, it is told so beside an invite that says it
			// is in the group now, which it then is not. One that hears the
			// group already through a part of it is told nothing more, and one
			// that joined it and set it aside is told it waits for room.
			if (m.peer.setAside.includes(message.invite)) {
				return {
					...message,
					text: `${message.text} It joined ${message.invite} before, but set it aside: its work's groups leave no room among the ${MOST_GROUPS} a peer may be in, so it hears nothing there yet. To hear it, ${roomToBringBack(m.peer.setAside, message.invite)}.`,
				};
			}
			if (joinRefused(m.peer.groups, message.invite) === "full") {
				return {
					...message,
					text: `${message.text} It couldn't join ${message.invite}, though: it is in ${MOST_GROUPS} groups, the most a peer may be in, so ${roomToJoin(m.peer.setAside)}, then join with mesh_join.`,
				};
			}
			m.peer.join(message.invite);
			// A join its work's groups leave no room for is set aside at
			// once, so the invite's "in the group from now on" isn't so yet.
			if (m.peer.setAside.includes(message.invite)) {
				return {
					...message,
					text: `${message.text} It joined ${message.invite}, but set it aside at once: its work's groups leave no room among the ${MOST_GROUPS} a peer may be in, so it hears nothing there until there is room, when the set-aside group that sorts first comes back by itself. mesh_groups says which it set aside.`,
				};
			}
		}
		return message;
	};

	/**
	 * Questions left to a peer that took them up, waiting to act here
	 * after all once it lets one go unanswered: its run ended, or it did,
	 * with no answer sent. Every other peer had stood aside, so a question
	 * one took up and dropped was otherwise answered by nobody.
	 */
	const reconsider = async () => {
		const now = Date.now();
		for (const [id, one] of [...m.left]) {
			if (m.answered.has(id) || now - Date.parse(one.message.at) > LEFT_MS) {
				m.left.delete(id);
				continue;
			}
			const still = await m.leasing.answeredBy(one.message).catch(() => one.by);
			if (still !== undefined || !m.left.delete(id) || !m.acts) continue;
			m.acts.add({
				message: one.message,
				heed: {
					...one.heed,
					why: `${one.heed.why}, let go unanswered by ${one.by}`,
				},
			});
		}
	};

	/** The addresses of the peer signing as this, as far as presence says. */
	const addressesOf = (from: string): readonly string[] =>
		m.presences.all().find((one) => one.addresses.includes(from))
			?.addresses ?? [from];

	/**
	 * The questions this peer asked that a message answers by naming
	 * them. Only one put to this peer is looked at, and a question is
	 * answered so once: a later line that names it again is news like any
	 * other, with no turn of its own. What a message answers is kept
	 * while it is heard and judged, so both read the same.
	 */
	const namedOwn = (message: Message, self: Self): Message[] => {
		const kept = namedBy.get(message.id);
		if (kept !== undefined) return kept;
		const answers = isPutTo(message, self.addresses)
			? answeredByName(message, {
					find: named,
					read: (id) => m.transport.read(id),
					asker: (question) => (sentBy(question, self) ? self.addresses : []),
					sender: () => addressesOf(message.from),
				}).filter((question) => !namedOnce.has(question.id))
			: [];
		for (const question of answers) answeredOnce(question.id);
		if (namedBy.size >= MOST_NAMED_KEPT) {
			const oldest = namedBy.keys().next().value;
			if (oldest !== undefined) namedBy.delete(oldest);
		}
		namedBy.set(message.id, answers);
		return answers;
	};

	/**
	 * Whether the question's asker lived on a linked machine and has gone
	 * since it asked, no session here going by its address, so an answer
	 * would be read by nobody and send refuses it; it is not asked again
	 * (PUR3W9 [bf0bf18e], 4 December). Only once the node has kept it gone
	 * for two minutes (`GONE_FOR_MS`), since a link that drops a moment, or a
	 * presence read a tick late, says a live asker has gone; and it stays
	 * owed, so an asker seen again is asked again (round 000015 on #2788,
	 * B). Each is said on screen once while it is held back (D), and
	 * again should it be held back after it was handed again.
	 */
	const askerGone = (message: Message, heldLastLook: boolean): boolean => {
		const held = isAskerGone(message);
		if (held && !heldLastLook && m.ctx?.hasUI) {
			m.ctx.ui.notify(
				`Mesh: holding back [${shortId(message)}] while ${message.from} is gone from ${held.machine}`,
				"info",
			);
		}
		return held !== undefined;
	};

	/**
	 * A question owed no more, at the hour or past its last asking: one
	 * ever held back is said let go, its asker back or not, so the screen
	 * doesn't end on it held (round 000002 on #2790, B; round 000011 on
	 * #2797, A).
	 */
	const owedNoMore = (message: Message, onceHeld: boolean): void => {
		if (!onceHeld || !m.ctx?.hasUI) return;
		m.ctx.ui.notify(
			`Mesh: let go [${shortId(message)}], unanswered, once held back while ${message.from} was gone`,
			"info",
		);
	};

	/** Where the question's asker went, when it is taken as gone. */
	const isAskerGone = (message: Message): GoneElsewhere | undefined => {
		const claims = m.paths.claims;
		if (claims === undefined) return undefined;
		if (m.presences.all().some((one) => one.addresses.includes(message.from)))
			return undefined;
		const gone = goneElsewhere(message.from, claims);
		return gone && goneSince(gone, message.at) ? gone : undefined;
	};

	/**
	 * Questions put to this peer that it hasn't answered, handed again
	 * with a turn; and questions it put that are stuck, said on screen
	 * and to its model, once each.
	 */
	const chase = () => {
		// A busy session reads what it was handed when pi gets to it, one
		// at a time; asking again meanwhile only queues reminders that
		// arrive after the answer they ask for. Its run ending unanswered
		// is what the asking again is for.
		// Nor is his own window asked again, to answer now: it starts no
		// turn to answer in, and what it owes is read with his next line.
		const again =
			(m.ctx?.isIdle?.() ?? true) && !ownWindowNow(m)
				? m.owing.due(undefined, askerGone, owedNoMore)
				: [];
		if (again.length > 0) {
			const minutes = Math.round(ASK_AGAIN_MS / 60_000);
			f.note(
				again.map(({ message }) => ({
					message,
					heed: {
						attention: "turn",
						why: "asked again, unanswered",
						addressed: true,
					},
				})),
				true,
				`Asked again: ${again.length === 1 ? "this question was" : "these questions were"} put to you at least ${minutes} minutes ago and you have sent no answer. Answer now with mesh_send, re set to its id, or say when you will.`,
				shortAgain,
			);
		}
		const stuck = m.awaiting.stuck();
		if (stuck.length === 0) return;
		const present = m.presences.all();
		// A person's own window is not asked again: it reads with its
		// person's next line, so the asker is told that and no more.
		const kept = (address: string) =>
			present.some(
				(one) => one.ownWindow === true && one.addresses.includes(address),
			);
		const lines = stuck.map(({ message, waitingOn }) => {
			const windows = waitingOn.filter(kept);
			const others = waitingOn.length > windows.length;
			return [
				`Your question [${shortId(message)}] from ${clock(message)} has had no answer from ${waitingOn.join(", ")}.`,
				...windows.map(
					(address) =>
						`${address} is the person's own window, which reads it with their next line.`,
				),
				...(others
					? [
							`It has been put to ${windows.length > 0 ? "the others" : "them"} again; mesh_groups says what each is doing.`,
						]
					: []),
			].join(" ");
		});
		if (m.ctx?.hasUI) {
			m.ctx.ui.notify(
				`Mesh: no answer yet from ${[...new Set(stuck.flatMap((one) => one.waitingOn))].join(", ")}`,
				"warning",
			);
		}
		m.pi.sendMessage(
			{
				customType: NOTED,
				content: lines.join("\n\n"),
				display: true,
				details: delivered([], []),
			},
			{ triggerTurn: false },
		);
	};

	/**
	 * Who is still there, read again: it changes without a message saying
	 * so, and a quest's address left to a peer that ended is taken back.
	 * Every peer is listed once, off the thread, for each step that asks.
	 */
	const lookAround = async () => {
		const everyone = await m.presences.listed();
		await countLive(everyone);
		// Neither step, nor this session's inboxes, holds back another
		// peer's wake: a full disk fails the one each minute.
		apart(() => m.peer?.refresh(everyone));
		apart(identity);
		await m.steering?.look().catch(takenAtNextLook);
		// A parked peer told to close or carry is started again to do it.
		if (m.paths.steer !== undefined) {
			await wakeSteered(everyone, m.paths.steer, isParked, askWake);
		}
	};

	/**
	 * Wakes the parked peers here that a message carried in gives a turn.
	 * It takes a peer running here to hear it land. On a machine whose
	 * every session is parked nothing here hears it: that waits on the
	 * node writing the wake as it carries the message in (KP0L6A's
	 * mycelium change), and until then on the machine's next start.
	 */
	const wakeForElsewhere = (message: Message) => {
		try {
			wakeForCarriedIn(
				message,
				// A plain pi lists the markers and stats each parked peer's
				// file; a host answers every presence from memory.
				parkedAmong(
					m.presences,
					hosted() === undefined ? () => parkedSessions() : undefined,
				),
				// Kept parses, a stat a file (a host's mirror on a host).
				() => m.presences.all(),
				(id) => m.transport.read(id),
				isParked,
				askWakeOnce,
				(addresses) => m.transport.lastRead(addresses),
			);
		} catch {
			// Every running peer judges this arrival, so another may wake for
			// it; unwoken, it is read at the parked peer's next start.
		}
	};

	/** A step of the minute's look, run whatever the steps before it did. */
	const apart = (step: () => void) => {
		try {
			step();
		} catch {
			// Tried again at the next minute's look.
		}
	};

	/** The look a start's catch-up passed over, if it passed one over. */
	const lookIfPassedOver = () => {
		if (!lookPassedOver) return;
		lookPassedOver = false;
		// After the look that passed it over: joined while that one still
		// runs, it would end with it, owing what it was passed over for
		// until the next minute's look.
		void lastLook.then(lookAgain);
	};

	/** Messages the watcher never reported, taken as it would have. */
	const lookForMissed = async () => {
		// Not while the start catches up: until it has listed, what it marks
		// seen isn't, and a look would read those on the thread and route
		// what is the catch-up's own as new, with a turn. It looks once the
		// catch-up is done instead.
		if (!m.startCaughtUp) {
			lookPassedOver = true;
			return;
		}
		// Listed off the thread: the folder holds a week of messages, and
		// listing it at once held the thread a key waits on.
		// With those the catch-up held as couldn't be read now: one in its
		// day's folder is never listed at the top, and unread again it would
		// keep the marker behind it until the next start.
		const listed = await m.transport.listIds();
		const looked = new Set([...listed, ...heldUnread]);
		const missed: Message[] = [];
		const untaken: Untaken[] = [];
		for (const id of [...looked].sort()) {
			// Read as no message by a look before, and filed as it was then:
			// a stat, where every look read and parsed the file again.
			if (m.seen.has(id) || stillNoMessage(id)) continue;
			const one = takeHolding(id, untaken, readByALook);
			if (one !== undefined) missed.push(one);
		}
		// Forgotten once it reads as a message, or is looked at no longer,
		// moved to its day's folder or let go of.
		for (const id of noMessage.keys()) {
			if (m.seen.has(id) || !looked.has(id)) noMessage.delete(id);
		}
		if (missed.length > 0) void route(missed);
		if (untaken.length > 0) sayUntaken(untaken, "looking for missed messages");
	};

	/**
	 * A message as it lands, taken as {@link take} does, with one whose
	 * taking throws held alone, as a look holds it, rather than thrown into
	 * the watcher, which would strand it seen but never handed over.
	 */
	const hear = (id: string): Message | undefined => {
		const untaken: Untaken[] = [];
		const one = takeHolding(id, untaken);
		if (untaken.length > 0) sayUntaken(untaken, "hearing a message land");
		return one;
	};

	// A tick that comes while the last look still reads is passed over:
	// on a stalled disk, looks stacking up would only queue more reads.
	const looking = singleFlight<string, void>();
	// Settled once the newest look has ended, however it ended.
	let lastLook: Promise<void> = Promise.resolve();
	// When the newest look ended, by the clock that never runs back: long
	// ago, until one has.
	let lookEnded = Number.NEGATIVE_INFINITY;

	/** What a minute changed that nothing said, looked at again. */
	const lookAgain = () => {
		if (!m.peer) return;
		chase();
		if (m.left.size > 0) void reconsider();
		lastLook = looking("again", async () => {
			// Both end before the next tick may look: one failing leaves the
			// other to finish rather than run beside its next.
			await Promise.allSettled([lookAround(), lookForMissed()]);
			lookEnded = performance.now();
		}).catch(() => {
			// Unread now: the next tick looks again.
		});
	};

	/**
	 * The clock's look, passed over when a look ended within half the
	 * clock's interval before it. A tick that comes due while a look
	 * holds the thread, as one taking thousands of messages does, is met
	 * the moment that look ends: looking then, a look longer than its
	 * minute began the next as it ended, and the thread was never let
	 * go. Passed over, the next tick is a whole interval on. A look
	 * asked for as a run ends is made all the same.
	 *
	 * Every tick first asks its host whether a window views it, since
	 * its windows come and go with no word to it. The timer calls this
	 * function itself, by this name: a host's proof of one copy running
	 * counts the timers that do.
	 */
	const lookOnTheClock = () => {
		if (m.peer) m.screen.looked(m.peer, Date.now());
		if (performance.now() - lookEnded < m.lookAgainMs / 2) return;
		lookAgain();
	};

	return {
		countLive,
		awaited,
		askFlows,
		identity,
		judge,
		routing,
		route,
		replacedBy,
		hear,
		catchUp,
		letGo,
		lookIfPassedOver,
		reconsider,
		addressesOf,
		named,
		chase,
		lookAgain,
		lookOnTheClock,
	};
}

/** What createHearing gives the modules after it. */
export type Hearing = ReturnType<typeof createHearing>;
