/**
 * Questions still waiting on an answer, seen from both ends.
 *
 * A question put to a peer used to be handed over once. If that turn
 * went on something else, or the model read it and carried on, nothing
 * asked again, and its asker waited without knowing why. On 2026-10-25
 * the orchestrator found sessions sitting on questions put to them for
 * many minutes. So each end keeps its own account:
 *
 * - The peer asked owes an answer until it sends one (`re` set to the
 *   question). Unpaid {@link ASK_AGAIN_MS} after it was last handed
 *   over, it is handed again, at most {@link MOST_ASKED_AGAIN} times
 *   and only within {@link OWED_FOR_MS} of being asked, by its opening
 *   and its end where it is long ({@link shortAgain}). Its session is
 *   asked only once its run has ended: pi gives a busy session what it
 *   was handed one at a time, so a reminder queued meanwhile arrived
 *   after the answer it asked for.
 * - The asker awaits an answer from each address it put the question
 *   to by name. Unanswered by one of them {@link ASK_AGAIN_MS} after
 *   it was sent, it is told once that the question is stuck, and with
 *   whom.
 *
 * A question its asker withdraws (a message with `supersedes` set to
 * it) leaves both accounts: on 24 November two withdrawn questions were
 * still said to be stuck and put to their peers again.
 *
 * Both are kept in memory: a reload starts the account again, which
 * at worst asks once more or says once more.
 */

import { saidByNode } from "./address.ts";
import { homeOf } from "./group.ts";
import type { Message } from "./message.ts";

/** How long a question may go unanswered before it is asked again. */
export const ASK_AGAIN_MS = 5 * 60 * 1000;

/** The most times a question is handed again after the first. */
export const MOST_ASKED_AGAIN = 2;

/**
 * The most askings taken back for answers refused, so an asker that
 * comes and goes is asked at most this many times more (round 000013
 * on #2798, B).
 */
export const MOST_TAKEN_BACK = 2;

/** How long after it was asked a question is still owed. */
export const OWED_FOR_MS = 60 * 60 * 1000;

/**
 * The most of a question's words handed again. It was handed whole
 * when it was first put, so handing the rest again only spends its
 * reader's turn: on 7 December a cell was handed about forty-five long
 * questions again in one message, sixty thousand characters it had
 * been handed already.
 */
export const AGAIN_TEXT_CHARS = 400;

/** How much of that is a question's opening; the rest is its end. */
const AGAIN_HEAD_CHARS = 240;

/**
 * The longest question handed again whole. A cut must leave out more
 * than its own line says, or the question comes back longer than it
 * was sent: the line is some hundred and fifty characters.
 */
export const AGAIN_WHOLE_CHARS = AGAIN_TEXT_CHARS + 200;

/** How far from a limit a word's end, or its start, is looked for. */
const WORD_END_WITHIN = 40;

/**
 * The opening of `text` kept when it is handed again: stopped at a
 * word's end where one is near the limit, and never on the first half
 * of a character, which a strict reader of the session refuses.
 */
function openingOf(text: string): string {
	const upTo = text.slice(0, AGAIN_HEAD_CHARS);
	const wordEnd = upTo.search(/\s+\S*$/);
	return wordEnd >= AGAIN_HEAD_CHARS - WORD_END_WITHIN
		? upTo.slice(0, wordEnd)
		: upTo.replace(/[\uD800-\uDBFF]$/, "");
}

/**
 * The end of `text` kept beside its opening, begun at a word's start
 * where one is near the limit, and never on the second half of a
 * character.
 */
function endOf(text: string): string {
	const from = text.slice(AGAIN_HEAD_CHARS - AGAIN_TEXT_CHARS);
	const wordStart = from.search(/\s/);
	return wordStart >= 0 && wordStart < WORD_END_WITHIN
		? from.slice(wordStart).trimStart()
		: from.replace(/^[\uDC00-\uDFFF]/, "");
}

/**
 * A question as it is handed again: itself where its words are within
 * {@link AGAIN_WHOLE_CHARS}, and otherwise its opening and its end,
 * where the ask most often is, {@link AGAIN_TEXT_CHARS} of it between
 * them, around a line saying how much was cut and how the whole is
 * read. The line stands in the sender's words, so a cut inside a code
 * fence reads as part of the fence.
 */
export function shortAgain(message: Message): Message {
	const { text } = message;
	if (text.length <= AGAIN_WHOLE_CHARS) return message;
	const opening = openingOf(text);
	const end = endOf(text);
	const cut = text.length - opening.length - end.length;
	return {
		...message,
		text: `${opening}\n[${cut} characters cut here. You were handed the whole of this when it was first put: session_recall with this message's id as its query finds it.]\n${end}`,
	};
}

/**
 * Whether a message owes its sender an answer: a question, from
 * somebody an answer can reach. None reaches back to another realm,
 * and none is read by a machine's node, which signs a question only to
 * start a cell's turn (J181AW, 6 December: a desk cell's, in words that
 * say no answer is owed). So neither is owed, asked again, or listed as
 * waiting on the cell it was put to.
 */
export function owesAnswer(
	message: Pick<Message, "intent" | "from" | "fromRealm">,
): boolean {
	return (
		message.intent === "question" &&
		message.fromRealm === undefined &&
		!saidByNode(message.from)
	);
}

/** The answers this peer owes. */
export interface Owing {
	/** A question put to this peer was handed over now. */
	owe(message: Message, now?: number): void;
	/**
	 * This peer answered the question with this id. A question
	 * answered stays answered: handing it over again, as a turn that
	 * carries what waited does, owes nothing.
	 */
	paid(id: string, now?: number): void;
	/**
	 * The question with this id was withdrawn by its asker, so nothing is
	 * owed for it, now or when it is handed over again.
	 */
	withdrawn(id: string, now?: number): void;
	/**
	 * An answer to the question with this id was refused, read by nobody,
	 * so its last hand-over is not counted against the times it may be
	 * asked again (round 000002 on #2790, A). Each hand-over is taken
	 * back once, however many answers to it are refused (round 000011 on
	 * #2797, B), and at most {@link MOST_TAKEN_BACK} are taken back.
	 */
	refused(id: string): void;
	/**
	 * The questions to hand again now, with how many times each has
	 * been handed before; each is counted as handed again. One `held`
	 * says is not to be handed now is left as it was, still owed, and not
	 * counted; `held` is told whether it held the question at its last
	 * look. Each owed no more, at the hour or past its last asking, is
	 * told to `letGo`, with whether it was ever held back.
	 *
	 * Each question's holds are kept with it, so they go when it is
	 * answered or withdrawn, and no caller keeps a list of its own to
	 * prune (round 000001 on #2800, A).
	 */
	due(
		now?: number,
		held?: (message: Message, heldLastLook: boolean) => boolean,
		letGo?: (message: Message, onceHeld: boolean) => void,
	): readonly Again[];
}

/** A question handed again, and the times it was handed before. */
export interface Again {
	readonly message: Message;
	readonly handed: number;
}

/** The answers owed to this peer. */
export interface Awaiting {
	/**
	 * This peer sent a message; `self` are its own addresses. A question
	 * is awaited, and one that withdraws an earlier question awaits it no
	 * more.
	 */
	asked(message: Message, self: readonly string[], now?: number): void;
	/**
	 * An answer came, from a peer going by the addresses `from` looks up.
	 * Every peer sees every answer on the mesh, and looking a sender up
	 * reads every presence, so it is looked up only for a question this
	 * peer awaits.
	 */
	answered(re: string, from: () => readonly string[]): void;
	/** Questions stuck now, each said once, with who has not answered. */
	stuck(now?: number): readonly Stuck[];
}

/** A question this peer asked, and the addresses that have not answered. */
export interface Stuck {
	readonly message: Message;
	readonly waitingOn: readonly string[];
}

/** An empty account of the answers this peer owes. */
export function createOwing(): Owing {
	const owed = new Map<
		string,
		{
			message: Message;
			handed: number;
			last: number;
			takenBack?: number;
			timesTakenBack?: number;
			heldLastLook?: boolean;
			onceHeld?: boolean;
		}
	>();
	// When each answered question was answered, kept as long as a
	// question can be owed, so a late hand-over of one is not owed again.
	const answered = new Map<string, number>();
	return {
		owe(message, now = Date.now()) {
			if (answered.has(message.id)) return;
			const one = owed.get(message.id);
			if (one) one.last = now;
			else owed.set(message.id, { message, handed: 1, last: now });
		},
		paid(id, now = Date.now()) {
			owed.delete(id);
			answered.set(id, now);
		},
		withdrawn(id, now = Date.now()) {
			owed.delete(id);
			answered.set(id, now);
		},
		refused(id) {
			const one = owed.get(id);
			if (!one || one.handed <= 1 || one.takenBack === one.handed) return;
			const times = one.timesTakenBack ?? 0;
			if (times >= MOST_TAKEN_BACK) return;
			one.handed -= 1;
			one.takenBack = one.handed;
			one.timesTakenBack = times + 1;
		},
		due(
			now = Date.now(),
			held = (_message: Message, _heldLastLook: boolean) => false,
			letGo = (_message: Message, _onceHeld: boolean) => undefined,
		) {
			for (const [id, at] of answered) {
				if (now - at > OWED_FOR_MS) answered.delete(id);
			}
			const again: Again[] = [];
			for (const [id, one] of owed) {
				if (now - Date.parse(one.message.at) > OWED_FOR_MS) {
					owed.delete(id);
					letGo(one.message, one.onceHeld === true);
					continue;
				}
				if (now - one.last < ASK_AGAIN_MS) continue;
				one.heldLastLook = held(one.message, one.heldLastLook === true);
				if (one.heldLastLook) {
					one.onceHeld = true;
					continue;
				}
				if (one.handed > MOST_ASKED_AGAIN) {
					owed.delete(id);
					letGo(one.message, one.onceHeld === true);
					continue;
				}
				again.push({ message: one.message, handed: one.handed });
				one.handed += 1;
				one.last = now;
			}
			return again;
		},
	};
}

/** An empty account of the answers owed to this peer. */
export function createAwaiting(): Awaiting {
	const awaited = new Map<
		string,
		{ message: Message; waitingOn: Set<string>; sent: number }
	>();
	return {
		asked(message, self, now = Date.now()) {
			if (message.supersedes !== undefined) awaited.delete(message.supersedes);
			if (message.intent !== "question") return;
			const mine = new Set(self.map(homeOf));
			const named = message.to
				.filter((group) => group.startsWith("@") && !mine.has(group))
				.map((group) => group.slice(1));
			if (named.length === 0) return;
			awaited.set(message.id, {
				message,
				waitingOn: new Set(named),
				sent: now,
			});
		},
		answered(re, from) {
			const one = awaited.get(re);
			if (!one) return;
			for (const address of from()) one.waitingOn.delete(address);
			if (one.waitingOn.size === 0) awaited.delete(re);
		},
		stuck(now = Date.now()) {
			const stuck: Stuck[] = [];
			for (const [id, one] of awaited) {
				if (now - one.sent < ASK_AGAIN_MS) continue;
				stuck.push({ message: one.message, waitingOn: [...one.waitingOn] });
				awaited.delete(id);
			}
			return stuck;
		},
	};
}
