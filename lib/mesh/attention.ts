/**
 * Attention: how much of a peer a message gets, decided by the peer it
 * reaches and never none.
 *
 * The sender knows what a message is about, so it chooses who hears;
 * the receiver knows what it is doing, so it chooses how much attention
 * to pay. Most of what goes to `#all` is one peer's progress on its own
 * work ("merging core.nix#330"), and handed in full to every other peer
 * it spends their context on what they will never act on. The opposite
 * failure is a question sent to a peer that is idle: it sits unread
 * until the person next speaks ("sorry, I only just saw your mail",
 * twenty-two minutes later). And a message kept out of a peer entirely
 * is one it cannot know it missed.
 *
 * So a message gets one of four levels:
 *
 * - glance: another peer's own business. One line of it reaches the
 *   model with its next turn, beside any others, and mesh_read has the
 *   rest.
 * - note: in full, kept in mind, for what is sent to this peer, what
 *   concerns its work and what touches the whole machine. A peer mid-run
 *   reads it before its next step; an idle one with its next turn.
 * - act: in full, and a turn of its own once the mesh has settled, for
 *   what an idle peer should act on but need not drop everything for: a
 *   question to a group about its work, which whichever peer answers
 *   first settles for the rest.
 * - turn: in full and a turn at once, for a question or hold put to
 *   this peer, idle or busy, or an answer to one it asked, since
 *   someone is waiting on it. (Called wake until 2026-10-25, renamed
 *   because on Joel's screen wake means resuming from sleep.)
 *
 * A message answering one this peer sent is taken as sent to it, since
 * it is, wherever it went. An fyi or a finding never takes a turn, nor
 * does a hold not put to this peer: none asks for anything an idle peer
 * has to do now, so each waits in the session for the turn something
 * else starts. A finding was an act until 2026-11-03, when 764 of 1,518
 * messages reaching a peer started a turn and 287 of those turns did
 * nothing but acknowledge. The exception is an answer to a question this
 * peer asked, which gets a turn however it was sent, since the peer is
 * waiting on it: an answer sent as an fyi would otherwise sit until
 * something else started a turn. An fyi more than {@link FYI_MS} old
 * when it reaches the peer is a glance, and so is a hold older than the
 * longest a hold stands ({@link MOST_HOLD_MS}), which no longer holds
 * anything. News put to this peer by its address is the exception
 * ({@link Heed.put}): on 5 December lists two hubs sent to seats by address
 * reached them as one line each under "other peers' own work", and sat
 * unread until they were sent again as questions. Fresh news a peer sends to an idle peer whose
 * last run ended blocked on it, by its address or in answer to it, takes
 * a turn too: on 23 Nov J6OCG0 ended "Blocked: ... waits on 2AF2DH",
 * 2AF2DH's promised sha came as an fyi with no thread, and J6OCG0 sat
 * idle on it from 06:17 until that night. A message to a group it is in
 * still waits, as do a finding, which no hour or cap holds, and one from
 * any other peer.
 *
 * What a message is worth is held to what the peer can afford by
 * damping (see damping.ts), which this module knows nothing of.
 *
 * Whether a message concerns a peer is a judgement, which a classifier
 * makes well when there is one (see {@link concernQuestion}). Without
 * one the answer falls back to what the words show: a message naming
 * this peer, something it owns or a file it is changing concerns it, and
 * anything else is noted, because noting what did not matter costs a
 * little context and glancing past what did costs the work it was about.
 *
 * What a peer is changing now is what most tells its business from
 * another's. Asked without it, Jev put four of four "merging core #366"
 * fyis at 0.50 to 0.56 "not yours", too unsure to glance on, so every
 * peer in one group took each in full; shown it, the same four came back
 * at 0.73 to 0.81, and two messages about files the peer was changing
 * at 0.93 and 0.94 its own (see {@link concernQuestionFor}).
 */

import type { ClassifierContext } from "@earendil-works/pi-ai";
import { MOST_HOLD_MS } from "./lease.ts";
import { isHomeTo, isPutTo, type Message } from "./message.ts";
import type { Presence } from "./presence.ts";
import { readsAsReceptor } from "./receptor.ts";

/** How much of a peer a message gets. */
export type Attention = "glance" | "note" | "act" | "turn";

/** Whose business a message is, from where its receiver stands. */
export type Concern = "receiver" | "machine" | "other";

/** What the receiver is, for judging what concerns it. */
export type Receiver = Pick<Presence, "addresses" | "worksOn" | "owns"> & {
	/** What it is changing now, as its change leases name it (`repo:path`). */
	readonly changing?: readonly string[];
	/**
	 * Its quest hears only what is put to it: what is sent to its address,
	 * answers it, names it, holds or is its orchestrator's pivot. The rest
	 * is a glance, however it is judged.
	 */
	readonly hears?: "addressed";
};

/** Where the receiving peer stands when a message arrives. */
export interface Standing {
	readonly receiver: Receiver;
	/** Nothing is running, so the message would wait for the person. */
	readonly idle: boolean;
	/** The classifier's judgement, when one could be had. */
	readonly concern?: Concern;
	/** The message answers one this peer sent (see thread.ts). */
	readonly answers?: boolean;
	/** The message answers a question this peer asked (see thread.ts). */
	readonly asked?: boolean;
	/**
	 * This peer is idle, its last run ended with a `Blocked:` or
	 * `Waiting:` line naming the sender (see internal/session/ending.ts), and so it rests waiting
	 * on that peer's next word, however that is sent.
	 */
	readonly awaits?: boolean;
	/** A question asking this peer as one of each it went to (message.ts). */
	readonly askedEach?: boolean;
	/** The time it is handed over, for judging an fyi or a hold past its time. */
	readonly now?: number;
	/**
	 * Every address the orchestrator above this peer's quest goes by, when
	 * one is: a session signs as its quest or as itself, so a pivot may
	 * come under either.
	 */
	readonly orchestrator?: readonly string[];
	/**
	 * This peer orchestrates, and the message is an fyi naming something
	 * its sender's presence already says it landed: status this peer can
	 * read there (see internal/session/landings.ts).
	 */
	readonly restates?: boolean;
	/**
	 * This peer orchestrates, and the message comes from a session it
	 * leads: what those sessions find is the orchestrator's work, so it is
	 * not left for a turn something else starts.
	 */
	readonly led?: boolean;
}

/** The attention a message gets, and why, for the screen and the tests. */
export interface Heed {
	readonly attention: Attention;
	readonly why: string;
	/**
	 * The peer is waiting on it, as on an answer to its own question, so
	 * it starts a turn however it was sent.
	 */
	readonly awaited?: boolean;
	/**
	 * A question or hold put to this peer, by its own address or as one
	 * of each a question went to. It gets its turn however deep its thread,
	 * and a busy peer has it steered into the run under way, since one held
	 * to the end of a run waits for the person to speak.
	 */
	readonly addressed?: boolean;
	/**
	 * It wakes a peer resting blocked on its sender. Each run that ends
	 * blocked is woken once so, and news after that waits for a run to
	 * end blocked again. Unlike an awaited answer it stays under the
	 * damper's hourly cap on one sender's news. That slows two cells
	 * blocked on each other to the cap's count of wakes an hour each way;
	 * it doesn't end their exchange.
	 */
	readonly unblocks?: boolean;
	/**
	 * News a peer put to this one by its address, alone or among a few
	 * (see `isPutTo` in message.ts): its sender meant it for this peer,
	 * so it is never cut to a glance for being news, whether old, already
	 * in its sender's presence or past its sender's hour (damping.ts).
	 * Words said already, a stopped sender and a receptor's signal are
	 * still a glance.
	 */
	readonly put?: boolean;
}

/**
 * Below this, a classifier's "not yours" is not trusted enough to give
 * a message only a glance. Noting one that turns out not to matter
 * costs a few lines; glancing past one that did costs the work.
 */
export const OTHER_AT_LEAST = 0.6;

/**
 * How long an fyi is news. Past it, one reaching a peer (after a
 * reload, mostly, or a long run) is a glance wherever it went, since
 * what it told has moved on; Skynet's register gives fyis an hour.
 */
export const FYI_MS = 60 * 60 * 1000;

/** The attention one message gets from a peer standing like this. */
export function attend(message: Message, at: Standing): Heed {
	const put =
		message.intent === "fyi" &&
		isPutTo(message, at.receiver.addresses) &&
		!readsAsReceptor(message.from);
	const heed = judged(message, at, put);
	return put && heed.attention !== "glance" ? { ...heed, put } : heed;
}

/** What {@link attend} makes of a message, put to this peer or not. */
function judged(message: Message, at: Standing, put: boolean): Heed {
	if (at.asked) {
		return {
			attention: "turn",
			why: "answering this peer's question",
			awaited: true,
		};
	}
	if (
		message.intent === "fyi" &&
		at.now !== undefined &&
		at.now - Date.parse(message.at) > FYI_MS
	) {
		// Put to this peer, it is read whole all the same, and starts
		// nothing: what it told may have moved on.
		return put
			? { attention: "note", why: "sent to this peer, past its hour" }
			: { attention: "glance", why: "an fyi past its hour" };
	}
	if (
		message.intent === "hold" &&
		at.now !== undefined &&
		at.now - Date.parse(message.at) > MOST_HOLD_MS
	) {
		return { attention: "glance", why: "a hold past the longest one stands" };
	}
	// On 7 November three orchestrators sat on their sessions' findings and
	// landings, noted with no turn, until they parked, and Joel woke each
	// and typed "." to have them read. Passing what its sessions land and
	// find on to the person is an orchestrator's work, so an idle one acts
	// on it: held until the mesh settles, so a burst costs one turn.
	// An fyi that only answers what the orchestrator sent, a pivot taken
	// or a checkpoint on it, is noted for its next turn instead: from 10:00
	// to 22:00 on 17 November 532 of 1,097 led fyis to four orchestrators
	// answered them, 322 of those a pivot, and one pivot woke WM4KSZ for 29
	// at 14:41. Sessions now take a pivot up unanswered, since who has it
	// shows beside the pivot by read marker, and one that can't take it up
	// asks its orchestrator a question re the pivot. That is heard below as
	// any question answering it is: a turn, steered into a run under way
	// when sent to its address, and never damped. An fyi answering a pivot
	// stays a note, so sessions still on the old ask, which ack every pivot
	// until they reload, wake no idle orchestrator; a parked one still wakes
	// on any news from a session it leads (parked.ts), since it can't tell a
	// landing from an ack. A landing that answers one still acts, and an
	// answer to its question still takes a turn above.
	const answerOnly =
		message.intent === "fyi" && at.answers === true && !at.restates;
	if (
		at.led &&
		at.idle &&
		(message.intent === "finding" || message.intent === "fyi") &&
		!answerOnly &&
		isHomeTo(message, at.receiver.addresses)
	) {
		return {
			attention: "act",
			why: `${message.intent === "fyi" ? "news" : "a finding"} from a session it leads`,
		};
	}
	// A peer resting blocked on the sender waits on its next word, which on
	// 23 November came as an fyi to it with no thread, and J6OCG0 sat idle
	// on it from 06:17 until that night. Only news counts, which is held
	// to its hour above and to the damper's cap on one sender's news: a
	// finding is held to neither, so two cells blocked on each other could
	// wake each other by findings turn for turn, and it waits for the next
	// turn as any finding does. An orchestrator's pivot acks stay notes:
	// they answer what it sent, and say nothing of what it waits on. A
	// landing its sender's presence shows is still woken for, since that
	// may be what it waits on. A question or hold is heard below as one put
	// to the peer, owed an answer however it ends. Each run that ends
	// blocked is woken once.
	if (
		at.awaits &&
		at.idle &&
		message.intent === "fyi" &&
		!(at.led && answerOnly) &&
		(at.answers || isHomeTo(message, at.receiver.addresses))
	) {
		return {
			attention: "turn",
			why: "from the peer this peer rests blocked on",
			unblocks: true,
		};
	}
	// Status an orchestrator reads from its sender's presence costs it
	// nothing more as one line, while it is busy, by address or not: a
	// led session's status is sent by address. An fyi that answers it is
	// still heard.
	if (message.intent === "fyi" && at.restates && !at.answers) {
		return {
			attention: "glance",
			why: "status its sender's presence already carries",
		};
	}
	// A pivot carries its orchestrator's authority, so it is steered into
	// a run under way like a hold. From anyone else it is only news.
	if (message.intent === "pivot") {
		return at.orchestrator?.includes(message.from)
			? {
					attention: "turn",
					why: "a pivot from this peer's orchestrator",
					addressed: true,
				}
			: (overheard(at.receiver) ?? {
					attention: "note",
					why: "a pivot from another orchestrator",
				});
	}
	const home = isHomeTo(message, at.receiver.addresses);
	if (at.answers || home || at.askedEach) {
		const why = at.answers
			? "answering this peer"
			: home
				? "sent to this peer"
				: "asked of each peer it went to";
		if (
			(home || at.askedEach) &&
			(message.intent === "question" || message.intent === "hold")
		) {
			return { attention: "turn", why, addressed: true };
		}

		return at.idle && message.intent === "question"
			? { attention: "turn", why }
			: { attention: "note", why };
	}
	// Joel's router, in an orchestration by lineage, would otherwise
	// carry every other session's landings into each line he says. A hold
	// still counts, as for every peer, and so does a message naming it.
	const aside = message.intent !== "hold" && !names(message, at.receiver);
	const passed = aside ? overheard(at.receiver) : undefined;
	if (passed) return passed;
	const concern =
		at.concern ?? (mentions(message, at.receiver) ? "receiver" : undefined);
	// A hold is noted whatever it is judged, since what it holds is
	// usually heavy work any peer may be about to start, and a hold
	// missed is the one mistake here that costs someone else.
	if (concern === "other" && message.intent !== "hold") {
		return { attention: "glance", why: "about another peer's own work" };
	}
	const acts =
		at.idle && concern === "receiver" && message.intent === "question";
	return {
		attention: acts ? "act" : "note",
		why:
			concern === "receiver"
				? "about this peer's work"
				: concern === "machine"
					? "about the whole machine"
					: "not judged, so noted",
	};
}

/**
 * Whether the message names this peer, something it owns or a file it is
 * changing, which is what can be told without a classifier. Addresses are
 * matched as words, owned things as written and files by their path,
 * ignoring case. Anything shorter than four letters is too common a word
 * to count, and so is a file at a checkout's top (`flake.nix`,
 * `README.md`), which every repository has.
 */
export function mentions(
	message: Pick<Message, "text">,
	receiver: Pick<Receiver, "addresses" | "owns" | "changing">,
): boolean {
	const text = message.text.toLowerCase();
	const named = receiver.addresses.some((address) =>
		new RegExp(`\\b${escapeRegExp(address.toLowerCase())}\\b`).test(text),
	);
	const paths = (receiver.changing ?? []).map((subject) =>
		subject.slice(subject.indexOf(":") + 1).toLowerCase(),
	);
	return (
		named ||
		receiver.owns.some(
			(owned) => owned.length >= 4 && text.includes(owned.toLowerCase()),
		) ||
		paths.some((path) => path.includes("/") && text.includes(path))
	);
}

/** Whether the message names the peer by one of its addresses, as a word. */
function names(
	message: Pick<Message, "text">,
	receiver: Pick<Receiver, "addresses">,
): boolean {
	return mentions(message, { addresses: receiver.addresses, owns: [] });
}

/** The glance a peer hearing only what is put to it gives the rest. */
function overheard(receiver: Receiver): Heed | undefined {
	return receiver.hears === "addressed"
		? { attention: "glance", why: "its quest hears only what is put to it" }
		: undefined;
}

function escapeRegExp(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * The question a classifier is asked, one call per message and peer.
 *
 * Asked as whose business the message is, with the three answers
 * concrete, because "does this concern the receiver" put to Jev came
 * back near even for all four messages it was tried on, and this
 * framing sorted six of six the way a person would.
 */
export const concernQuestion = {
	about: {
		type: "choice" as const,
		instructions:
			"Whose work is this message about, compared with what the receiving session works on and owns?",
		criteria: {
			receiver:
				"It is about what the receiving session works on or owns, or it names the receiving session",
			machine:
				"It affects every session on the machine: a reboot, a switch, network drops, or a hold on heavy work",
			other:
				"It is about another session's own work and asks nothing of the receiver",
		},
	},
};

/**
 * The question asked of a peer that is changing something: the same
 * three answers, with what it changes now beside what it works on.
 */
export const concernQuestionNow = {
	about: {
		type: "choice" as const,
		instructions:
			"Whose work is this message about, compared with what the receiving session works on, owns and is changing now?",
		criteria: {
			...concernQuestion.about.criteria,
			receiver:
				"It is about what the receiving session works on, owns or is changing now, or it names the receiving session",
		},
	},
};

/**
 * The question for this receiver. Only one changing something is asked
 * about what it changes: asked of a peer changing nothing, that question
 * put a message about the peer's own code at 0.69 "not yours", which the
 * plain question kept at 0.58 and so noted.
 */
export function concernQuestionFor(
	receiver: Pick<Receiver, "changing">,
): typeof concernQuestion {
	return (receiver.changing ?? []).length > 0
		? concernQuestionNow
		: concernQuestion;
}

/** What the classifier is shown: the receiver, and the message. */
export function concernState(
	message: Message,
	receiver: Receiver,
): ClassifierContext["state"] {
	return {
		receiver: {
			name: receiver.addresses[0] ?? "",
			works_on: receiver.worksOn,
			owns: [...receiver.owns],
			...((receiver.changing ?? []).length > 0
				? { changing_now: [...(receiver.changing ?? [])] }
				: {}),
		},
		message: {
			from: message.from,
			to: message.to.join(", "),
			intent: message.intent,
			text: message.text,
		},
	};
}

/**
 * The classifier's answer as a concern, or nothing when it gave none
 * worth acting on: a failed call, an unknown label, or a "not yours"
 * too unsure to glance on.
 */
export function concernFrom(answer: unknown): Concern | undefined {
	const about = answer as {
		type?: unknown;
		choice?: unknown;
		probabilities?: Record<string, number>;
	} | null;
	if (about?.type !== "choice") return undefined;
	const choice = about.choice;
	if (choice === "receiver" || choice === "machine") return choice;
	if (choice !== "other") return undefined;
	return (about.probabilities?.other ?? 0) >= OTHER_AT_LEAST
		? "other"
		: undefined;
}
