/**
 * Steering: the inboxes of this peer's addresses watched, and what
 * the person writes to one handed to the session as their own message
 * (lib/mesh/steer.ts says why it is not a mesh message).
 *
 * A peer's addresses change as it works: a quest's address comes and
 * goes with the quest. So the inboxes watched are settled again each
 * time the peer looks, and every look takes what is waiting in all of
 * them, which also catches what a watcher never reported.
 *
 * An answer the person gives an open ask from the launcher goes to the
 * ask itself, not the conversation, so it is taken as if picked there.
 */

import { type FSWatcher, watch } from "node:fs";
import { withSession } from "../../lib/core/session/index.ts";
import { automatedHeader } from "../../lib/internal/automated.ts";
import { coalescing } from "../../lib/internal/process/single-flight.ts";
import { answerWant, SEEN } from "../../lib/internal/session/wants.ts";
import {
	answerLateLook,
	answerLook,
	type Look,
	type LookResolution,
	looksIn,
	seeLook,
} from "../../lib/mesh/looks/looks.ts";
import {
	ANSWERED_A_LOOK,
	ASKING_FROM_OUTSIDE,
	inboxOf,
	isPersonsTalk,
	NOT_THE_PERSONS_STEER,
	type Steer,
	type Taken,
	takenSteers,
} from "../../lib/mesh/steer.ts";
import {
	FROM_MACHINE,
	FROM_PERSON,
	isFromPerson,
} from "../../lib/mesh/steer-who.ts";
import { isTalkId, sayTalk } from "../../lib/mesh/talk.ts";

/** What steering needs from the session it delivers to. */
export interface SteeringHost {
	/** The steer folders' root, one folder per address below it. */
	readonly root: string;
	/** The addresses this peer goes by now. */
	readonly addresses: () => readonly string[];
	/** Says to the session what the person wrote, and in which inbox. */
	readonly deliver: (steer: Steer, inbox: string) => void;
	/** Says on screen that a file was set aside, and which. */
	readonly setAside: (inbox: string, names: readonly string[]) => void;
	/**
	 * Says, where it can, that a steer taken off its inbox could not be
	 * delivered: it is claimed already, so this is the trace it leaves.
	 */
	readonly undelivered?: (steer: Steer, inbox: string) => void;
	/**
	 * Whether what lies in its inboxes is left there for now, as while
	 * its seat quits to start again: its inboxes are watched until it has
	 * quit, and what it took meanwhile would end with it rather than
	 * reach the start that follows. Left, a steer is taken at the first
	 * look after this says otherwise. With none, nothing is ever left.
	 */
	readonly leaves?: () => boolean;
}

/** Steering for one session, until it is stopped. */
export interface Steering {
	/**
	 * Settles the inboxes watched, and takes what waits in each. Answers
	 * whether every one of them could be read: one that couldn't still
	 * holds whatever waits in it.
	 */
	look(): Promise<boolean>;
	stop(): void;
}

/**
 * Starts steering: nothing is watched or taken until the first look.
 *
 * Each inbox is read off the thread, since a host runs every
 * conversation's look on one thread and a stalled disk would hold them
 * all. An inbox's takes never run beside each other, so steers arrive
 * in the order they were written: an ask while one reads runs once more
 * after it, rather than being passed over, so what arrived meanwhile
 * is read at once rather than at the next look.
 */
export function createSteering(host: SteeringHost): Steering {
	const watching = new Map<string, FSWatcher>();
	const starting = new Set<string>();
	const takers = new Map<string, () => Promise<void>>();
	const taker = `${process.pid}`;
	let stopped = false;
	// The inboxes the last settle named, so a watch still starting for one
	// let go meanwhile isn't left watching it.
	let wanted = new Set<string>();
	// The inboxes the newest take of each could not read.
	const unread = new Set<string>();

	const take = (inbox: string): Promise<void> => {
		let takes = takers.get(inbox);
		if (takes === undefined) {
			takes = coalescing(async () => {
				// Stopped, or the inbox let go, none starts; one already reading
				// claims nothing, since another session may hold the address now.
				// Nor does any while its session leaves what lies there.
				const still = () =>
					!stopped && wanted.has(inbox) && host.leaves?.() !== true;
				if (!still()) return;
				let taken: Taken;
				try {
					taken = await takenSteers(inbox, taker, undefined, still);
					unread.delete(inbox);
				} catch {
					// An inbox that cannot be read now is read at the next look.
					unread.add(inbox);
					return;
				}
				// Each is claimed already, so one that fails costs none after it,
				// and the look or watch that took it carries on.
				for (const steer of taken.steers) {
					try {
						host.deliver(steer, inbox);
					} catch {
						undelivered(steer, inbox);
					}
				}
				if (taken.bad.length > 0) host.setAside(inbox, taken.bad);
			});
			takers.set(inbox, takes);
		}
		return takes();
	};

	const undelivered = (steer: Steer, inbox: string) => {
		try {
			host.undelivered?.(steer, inbox);
		} catch {
			// A session gone as its steer arrived has no screen left to say it on.
		}
	};

	const watchFrom = async (inbox: string): Promise<void> => {
		starting.add(inbox);
		try {
			// Taking first makes the folder a watcher needs.
			await take(inbox);
			if (stopped || !wanted.has(inbox)) return;
			const watcher = watch(inbox, (_kind, name) => {
				if (name?.endsWith(".json")) void take(inbox).catch(takenAtNextLook);
			});
			watcher.unref?.();
			watching.set(inbox, watcher);
		} catch {
			// Left unwatched, it is still taken at every look.
		} finally {
			starting.delete(inbox);
		}
	};

	const settle = async (): Promise<Set<string>> => {
		const now = new Set(
			host.addresses().map((address) => inboxOf(host.root, address)),
		);
		wanted = now;
		for (const [inbox, watcher] of watching) {
			if (now.has(inbox)) continue;
			watcher.close();
			watching.delete(inbox);
		}
		await Promise.all(
			[...now]
				.filter((inbox) => !watching.has(inbox) && !starting.has(inbox))
				.map(watchFrom),
		);
		return now;
	};

	return {
		async look() {
			const inboxes = [...(await settle())];
			await Promise.all(inboxes.map(take));
			return inboxes.every((inbox) => !unread.has(inbox));
		},
		stop() {
			stopped = true;
			for (const watcher of watching.values()) watcher.close();
			watching.clear();
		},
	};
}

/**
 * How a steer's words reach the session: a turn of their own when it is
 * idle (nothing), and into the run under way once its current round of
 * tools ends when Joel wrote it from the launcher, as pi's editor steers
 * what he types on Enter, or when it says `now` and is the person's or
 * names nobody. The node's words on his word (`person`, mycelium's swarm
 * `say`) wait unless they say now, since there he chooses between `say`
 * and `say now`. A peer's or the machine's words wait for that run to
 * end whatever they say, so an agent's task isn't broken into by them
 * (Joel, 26 November). A round running a long tool holds the talk as
 * long, bar a call that can move to the background (the steerer says
 * the talk is waiting, as job-workflow does for a typed line).
 */
export function steerDelivery(
	steer: Pick<Steer, "now" | "text" | "act" | "from">,
	idle: boolean,
): "steer" | "followUp" | undefined {
	if (idle) return undefined;
	const saysNow = steer.now === true && isFromPerson(steer.from);
	return saysNow || isLauncherTalk(steer) ? "steer" : "followUp";
}

/** Whether a steer is words Joel wrote himself, from the launcher. */
function isLauncherTalk(steer: Pick<Steer, "text" | "act" | "from">): boolean {
	return isPersonsTalk(steer) && steer.from?.toLowerCase() === "joel";
}

/** What the session is doing as a steer reaches it. */
export interface SteeredInto {
	/** Whether a run is under way, which the steer is read into. */
	readonly busy: boolean;
}

/**
 * What the session reads: the person asking, to be answered first and
 * briefly, or anyone else's words (the machine's, or a peer that names
 * itself), under the harness's own header so that whatever reads who
 * drives a session (a safe word's parking, the mesh's driven mark) knows
 * them for not the person's. A steer naming nobody is the person's, as
 * the node and the traffic shaper read it too (`isFromPerson`).
 *
 * The person's words are a question put from the launcher or another
 * window, where the talk shows the first answer; framed as mere
 * context, a busy session read them as a note and never answered.
 */
export function steerText(steer: Steer, into: SteeredInto): string {
	if (steer.from === FROM_MACHINE) {
		const who = steer.by ?? "mycelium node";
		return `${automatedHeader(`said by this machine's ${who}, ${NOT_THE_PERSONS_STEER}`)}\n\n${steer.text}`;
	}
	const answer = "answer first, in a line or two, then do what is asked";
	if (!isFromPerson(steer.from)) {
		// Asked, but not by the person, so a stop's parking and the mesh's
		// driven mark must not take it for Joel's words. Never busy: a
		// peer's words wait for the run's end (`steerDelivery`).
		return `${automatedHeader(`asked by ${steer.from}, ${NOT_THE_PERSONS_STEER}`)} Please ${answer}.\n\n${steer.text}`;
	}
	// Busy, the person's words may turn the work as well as ask about it,
	// so the session is told to carry on only where they ask nothing else.
	const asked = into.busy
		? `${answer}, or carry on if nothing is.`
		: `${answer}.`;
	const then = into.busy ? " while this session works: " : ": ";
	return `[${asker(steer.from)}${ASKING_FROM_OUTSIDE}${then}${asked}]\n\n${steer.text}`;
}

/** What the window says of an answer that came for an ask now gone. */
export const ANSWER_GONE =
	"An answer from outside this window came for a question it no longer asks, so nothing was answered.";

/**
 * Give an `answer` steer to the open ask its want names, in `session`,
 * since a watcher's callback may run outside the session it serves.
 * When the ask has moved on, `tell` says so on screen. Answers whether
 * the ask took it.
 */
export function answerSteered(
	steer: Steer,
	session: string | undefined,
	tell: (text: string) => void,
): boolean {
	const { want, given, raised } = steer;
	const taken =
		want !== undefined &&
		given !== undefined &&
		withSession(session, () => answerWant(want, given, undefined, raised));
	if (!taken) tell(ANSWER_GONE);
	return taken;
}

/** What the window says of an answer that came for a look now gone. */
export const LOOK_GONE =
	"An answer from outside this window came for something on the person's look list that no longer waits, so nothing was answered.";

/**
 * What the window says of words that came for a look still waiting that
 * takes only its choices: it still waits, so he can pick one.
 */
export const LOOK_TAKES_CHOICES =
	"An answer from outside this window came in words for something on the person's look list that takes only its choices, so nothing was answered and it still waits for a pick.";

/**
 * What the window says of an answer that named another showing of its
 * look than the one its record says: the look was pointed at again
 * after the person read it, or the answer names none a look says.
 */
export const LOOK_SHOWN_AGAIN =
	"An answer from outside this window named another showing of something on the person's look list than the one it now says, so nothing was answered, and the look is as it was.";

/**
 * Why an answer's talk says it failed where its look was shown again
 * after the person read it.
 */
export const ANSWER_SHOWN_AGAIN =
	"it was shown again after this answer was given, so nothing took the answer: it still waits, as it now reads";

/**
 * What the window says of word that he saw a look that still waits
 * for a pick or his words, which seeing it does not give.
 */
export const LOOK_SEEN_WANTS_MORE =
	"Word came from outside this window that the person saw something on their look list that asks for a pick or their words, so nothing was answered and it still waits.";

/** Why such a word's talk says it failed. */
export const ANSWER_SEEN_WANTS_MORE =
	"it asks for a pick or the person's words, which seeing it does not give, so nothing took the answer: it still waits";

/**
 * What the window says of word that he saw a look which names no
 * showing of it, where the look counts them: it may have been pointed
 * at again since, and the word says nothing of which he saw.
 */
export const LOOK_SEEN_UNNAMED =
	"Word came from outside this window that the person saw something on their look list, naming no showing of it, so the look is as it was and still waits.";

/** Why such a word's talk says it failed. */
export const ANSWER_SEEN_UNNAMED =
	"it named no showing of the look, so nothing took the answer: it still waits";

/** The session a look's answer reaches, and its quest. */
export interface Answering {
	readonly session: string;
	readonly quest?: string;
}

/**
 * Give an `answer` steer to the look it names, kept in `looks`: the look
 * resolves with what the person picked, and `say` hands it to the agent.
 * A look of this session's, or of its quest's, since a session gone is
 * answered by the one on its quest now. When the look no longer waits
 * or isn't this session's to answer, `tell` says so on screen; when it
 * was this session's and left his list unanswered, the agent hears the
 * pick too, since nothing else will act on it. An answer naming a
 * showing (`raised`) is held to the one the look's record says, and
 * answers nothing, late or not, where they differ. Word that he saw a
 * look is {@link seenSteered}'s. Answers whether the answer was taken:
 * the agent heard it, or the word that he saw the look did its work.
 */
export function answerLookSteered(
	steer: Steer,
	looks: string,
	answering: Answering,
	say: (text: string) => void,
	tell: (text: string, onHisList?: string) => void,
): boolean {
	const { look: id, given, raised } = steer;
	const look = looksIn(looks).find((one) => one.id === id);
	const ours =
		look !== undefined &&
		(look.session === answering.session ||
			(look.quest !== undefined && look.quest === answering.quest));
	// Held to the showing it read, where it names one: a look pointed
	// at again keeps its id, and may ask something else of the same
	// choices. Neither taken nor kept as a late pick.
	const shownAgain = (): false => {
		tell(LOOK_SHOWN_AGAIN, ANSWER_SHOWN_AGAIN);
		return false;
	};
	if (ours && raised !== undefined && look.raised !== raised) {
		return shownAgain();
	}
	if (ours && given !== undefined && "value" in given) {
		const seen =
			given.value === SEEN
				? seenSteered(looks, look, raised, tell, shownAgain)
				: undefined;
		if (seen !== undefined) return seen;
	}
	// The take reads the look again and holds the answer to its showing
	// there too: a pointing from another session can land after the
	// listing above, and its look is not this pick's to answer.
	const answered =
		ours && given !== undefined
			? answerLook(looks, look.id, given, undefined, raised)
			: undefined;
	if (!answered) {
		if (ours && raised !== undefined && showingNow(looks, look.id) !== raised) {
			return shownAgain();
		}
		const waits = look?.state === "waiting" || look?.state === "opened";
		// He picked on a look this session took off his list before the
		// pick came: the agent hears it, since only it can still act on it
		// (WCJQSG's b49dc87a, 8PAZIP's pick of 1 Dec lost to a screen notice).
		// Kept on the look, held to what it takes, and only once.
		const late =
			ours && !waits && given !== undefined
				? answerLateLook(looks, look.id, given, undefined, raised)
				: undefined;
		if (late) say(lateAnswerText(late, steer.from));
		tell(
			ours && waits && given !== undefined && "other" in given
				? LOOK_TAKES_CHOICES
				: LOOK_GONE,
		);
		return late !== undefined;
	}
	say(lookAnswerText(answered, steer.from));
	return true;
}

/**
 * Take word that he saw `look`, from a reader of his list with no hand
 * on the look's file: one that asks nothing back is opened as the
 * launcher opens one, so the looks clock takes it off his list, and
 * the agent hears nothing, as it hears nothing of one opened there.
 * A word for such a look already off his list is taken and said to
 * nobody: he saw it, and a reader may send the word twice. One that
 * still waits for a pick or his words is told as waiting. Answers
 * whether the word was taken, or nothing where it is a pick's to
 * take: a choice is so named, or the look left with choices unpicked.
 */
function seenSteered(
	looks: string,
	look: Look,
	raised: number | undefined,
	tell: (text: string, onHisList?: string) => void,
	shownAgain: () => false,
): boolean | undefined {
	const waits = look.state === "waiting" || look.state === "opened";
	if ((look.choices?.length ?? 0) > 0 || look.wants?.words === true) {
		const picks = look.choices?.some((one) => one.value === SEEN) ?? false;
		if (!waits || picks) return undefined;
		tell(LOOK_SEEN_WANTS_MORE, ANSWER_SEEN_WANTS_MORE);
		return false;
	}
	if (!waits || seeLook(looks, look.id, undefined, raised)) return true;
	if (raised === undefined && look.raised !== undefined) {
		tell(LOOK_SEEN_UNNAMED, ANSWER_SEEN_UNNAMED);
		return false;
	}
	// Pointed at again, or taken off his list, since it was listed.
	const now = looksIn(looks).find((one) => one.id === look.id);
	if (now?.state === "waiting" || now?.state === "opened") {
		return shownAgain();
	}
	return true;
}

/** The showing look `id` says now, read again; none where it is gone. */
function showingNow(looks: string, id: string): number | undefined {
	return looksIn(looks).find((one) => one.id === id)?.raised;
}

/** What the agent reads of the person's answer to a look. */
export function lookAnswerText(look: Look, from?: string): string {
	const picked =
		look.answeredInWords === true
			? undefined
			: look.choices?.find((one) => one.value === look.answer);
	const asked = look.ask ? ` It asked: ${look.ask}` : "";
	// Quoted, so his words end where the note's own go on.
	const said = picked
		? `They picked: ${picked.label}.`
		: `They answered in their own words: ${JSON.stringify(look.answer ?? "")}.`;
	// His list doesn't show follows until its readers read the second
	// form, so what this session wrote would follow is no yes to it.
	const promised = picked?.follows
		? ` The look said this would follow, though his list may not have shown it, so it is no yes to it: ${picked.follows}`
		: "";
	return `[${asker(from)}${ANSWERED_A_LOOK}, "${look.title}".${asked} ${said}${promised} Act on it, and take nothing back: the look is already off their list.]`;
}

/** What an answer's talk says the session made of it, when it took it. */
export const ANSWER_TAKEN = "Taken: this session has the answer.";

/** Why an answer's talk says it failed, when nothing took it. */
export const ANSWER_NOT_TAKEN =
	"nothing here waits for it any more, so nothing took it";

/**
 * Mark an answer under the talk the node gave it, as a talk is marked,
 * so the person's list says it was taken, or that nothing took it,
 * rather than leaving every answer "not taken up" (KP0L6A, 2 Dec).
 * Nothing took it for `why`, where what it answers gave a reason of
 * its own: a look shown again still waits, and his list must not say
 * nothing does.
 */
export function markAnswer(
	inbox: string,
	talk: string,
	session: string,
	taken: boolean,
	at: Date = new Date(),
	why: string = ANSWER_NOT_TAKEN,
): void {
	if (!isTalkId(talk)) return;
	try {
		if (!taken) {
			sayTalk(inbox, talk, { stage: "failed", why }, at);
			return;
		}
		sayTalk(inbox, talk, { stage: "delivered", session, text: "" }, at);
		sayTalk(inbox, talk, { stage: "replied", text: ANSWER_TAKEN }, at);
	} catch {
		// The answer stands either way; its mark only tells his list of it,
		// and an inbox that can't be written says nothing either way.
	}
}

/**
 * How a look left the list, as the note to the agent says it after
 * "after" (council 000004, C): each way it leaves but by an answer, which
 * takes no late one.
 */
export function leftHow(how: LookResolution | undefined): string {
	if (how === undefined) return "it left their list";
	if (how.startsWith("reviewed by ")) {
		return `${how.slice("reviewed by ".length)} reviewed its change`;
	}
	switch (how) {
		case "merged":
			return "its change was merged";
		case "closed":
			return "its change was closed";
		case "taken back":
			return "this session took it back";
		case "replaced":
			return "a newer look replaced it";
		case "seen":
			return "they had opened it";
		case "its quest ended":
			return "its quest ended";
		case "its session ended":
			return "the session that put it up ended";
		case "cleared by you":
			return "they cleared it";
		default:
			return "it left their list";
	}
}

/**
 * What the agent reads of a pick kept on a look that had left the
 * person's list some other way before it came: what he gave, said as
 * {@link lookAnswerText} says it, and that nothing there took it.
 */
export function lateAnswerText(look: Look, from?: string): string {
	const picked =
		look.answeredInWords === true
			? undefined
			: look.choices?.find((one) => one.value === look.answer);
	// Quoted, so his words end where the note's own go on.
	const said = picked
		? `They picked: ${picked.label}.`
		: `They answered in their own words: ${JSON.stringify(look.answer ?? "")}.`;
	const asked = look.ask ? ` It asked: ${look.ask}` : "";
	return `[${asker(from)}${ANSWERED_A_LOOK}, "${look.title}", after ${leftHow(look.how)}, so nothing on their list took it.${asked} ${said} Act on it if it still holds, and ask again in a new look if it needs their word now.]`;
}

/** Nothing, for a look that failed: what still waits, the next one takes. */
export function takenAtNextLook(): void {
	// No retry here: the minute's look reads every inbox again.
}

/** Who a steer's writer reads as: Joel by name, else the person. */
function asker(from: string | undefined): string {
	if (!from || from === FROM_PERSON) return "The person";
	return `${from.charAt(0).toUpperCase()}${from.slice(1)}`;
}
