/**
 * The person's own ask for a review is the word that posts it.
 *
 * Nothing is posted in the person's name on a change they did not
 * write unless its author is on their list (posting.ts). That rule came
 * of sessions posting unasked. On 6 December Joel asked for "a quality
 * review on each" of two changes by a colleague he would not list; the
 * reviews were ready within the hour and then waited on him twice more,
 * to be shown and for a word to post: "why do we have stuff blocking me
 * from getting shit done?" The guard exists to stop a session posting
 * with no word from him, and his ask is that word. So a line he types
 * in the session's window that names a change and asks for a review of
 * it (lib/core/review/posting/posting.ts) lets that session publish its review
 * of that change when it is ready, with whatever verdict it reached,
 * with no showing and no second word, and tells him what went.
 *
 * On 8 December he typed "take a look at" and a link to a message
 * that asked him to review a colleague's change. The review was
 * written and then waited on a second line from him, since his line
 * said no "review" and named no change. A line of his that points the
 * session at a change is his ask for it, whatever its verb; and where
 * it points at a message, by a link that is no change's, the change
 * is each one whose diff the session reads while that line stands.
 *
 * On 9 December he asked for a holistic review of a message about a
 * colleague's change. The cell wrote it over several runs, with lines
 * of his and a peer's word between them, read the change's stack-mate
 * too, and then held both for "post it", twice: "I should not have to
 * type post it when I explicitly asked it to review for me." A
 * pointing line had ended with its own run and at whatever arrived
 * first. It now stands until a review has gone on a change read in
 * answering it and the run that sent it has ended, for as long as
 * any ask at most. What that still gives him: nothing is posted in
 * his name on a change first read after the run its review went in,
 * nor on one he said not to review, nor by a session he asked
 * nothing of. In this process alone: a pi that starts again keeps
 * his asks of the changes named or read, and no pointing line's
 * reach, so the reach is the shorter of a day and the time to the
 * next start.
 *
 * What the program holds it to, since the session's own word for any
 * of it would be the model's:
 *
 * - The change he named, and no other: by its link, or as its host
 *   labels it. Where his line names none and points at a link, each
 *   change this session read the diff of while that line stood,
 *   the read begun after it was typed: which change a
 *   message means is the session's reading, so the program bounds
 *   when it may be read, and says of no change that he asked for it
 *   until it is. The reach ends with the run a review went on it
 *   in, at a line of his that takes every review back or points at
 *   another link, and a day after it was typed. A change he said
 *   not to review is out of its reach until he names it. Words that
 *   name no change and hold no link grant nothing, but where the
 *   session was started with words that are nobody's ask and his
 *   line asks for a review: that is his ask for what the start named
 *   or pointed at, once, and he is told so as it is taken
 *   ({@link takeUpStart}). From a run another session's
 *   words began until their next line, a change first read is in
 *   its reach only where its host puts it in the stack of a change
 *   the line had read, or what the line points at names it
 *   (begun.ts).
 * - Once: a review published settles every ask of that change made
 *   before it, however many lines asked and however the change is
 *   spelled to the tool. A remark sent outside a draft is no review
 *   and goes on no ask.
 * - Taken back: a later line that says not to review a change settles
 *   every ask of it made before, with nothing posted; one that says so
 *   and names no change settles every ask there is.
 * - The head read is the head posted on: the session read the change's
 *   diff with `review_see`, the diff having come, at the head the
 *   change still has. After a push it reads again, which asks nothing
 *   of him. A change whose host says no head can be held to no read,
 *   so an ask posts nothing on it.
 * - He is told after, in his window: the verdict, how many remarks,
 *   and the link. It is counted under the publishing guard.
 * - The ask is one this process heard itself, as typed.ts hears a line:
 *   pi's own input, in a window a person has, not a steer, a relay or
 *   a subagent's. It is never read from the session's log, which the
 *   session's own shell can write.
 *
 * The words a session was started with are no ask by themselves:
 * whoever started pi wrote them, and any session can start one, from
 * inside a sandbox too. On 8 December he asked three times at his own
 * shell for work to be started on another machine with "heavily
 * review" and a link; each session wrote its review and held it for a
 * word typed in a window he never opens. So where the session's node
 * says the person asked its start, with the hash of the very seed it
 * was started with (lib/internal/session/started-ask.ts), those words
 * are his ask, as a typed line is: of the change they name, or of
 * each change read in the run the start's first words begin, and
 * taken only within a day of when he asked. What it holds that a
 * typed line can't: it is taken by one process, once, so a second pi
 * started with the same seed posts nothing on it. And it is the
 * seat's for its life. On 9 December a seat posted its review and
 * was refused its reply to the author's answer, and one whose
 * machine started pi again was refused everything, each waiting on a
 * line typed in a window he never opens. So a review sent settles
 * nothing of it and no clock ends it once taken: it stands for each
 * remark, reply and follow-up on a change it names or read, by a
 * draft's publish or a remark sent by itself, until that change is
 * merged or closed, he says not to review it, or he says to stop.
 * A pi that starts on the seat again takes it up from the seed that
 * start is handed, or the one its log kept, and its node's word for
 * that seed, and from the seat's own log only what no node knows of
 * it (seat.ts). No window of his shows it, so the session is told to say what went, or that its send failed. That he
 * asked is the word of the machine whose node counted the start, its
 * reading of the process that asked, and never proof: an agent there
 * that drops its marks is read as him. So every post on such an ask
 * says whose reading it went on.
 * Any other start's words stay nobody's, and its review goes by a
 * showing and his word (typed.ts).
 *
 * Once a review of a change has gone on a word of his typed here,
 * his ask or his word to post one shown, that word reaches the
 * session's later reviews of the same change for a day from when he
 * typed it ({@link Went}): on 11 December a session whose reviews had
 * gone on his "post it" held its follow-up approval of one of those
 * changes for a second "post it", the third time that day he was rung
 * for a word he had given. Each such review says which line it went
 * on, he is told what went and what it follows, and the session is
 * told to say why the verdict changed. It is held to the head the
 * session read, as an ask is; it reaches no remark sent outside a
 * review; a send that failed keeps nothing; and his word not to
 * review or not to post ends it. It lives in this process alone:
 * nothing of it is kept while pi starts again.
 *
 * A typed ask lapses after {@link ASKED_FOR_MS}, and any is forgotten
 * when the session becomes another. A typed one outlives pi starting again
 * where the machine's fence holds what is kept of it (asked-kept.ts):
 * the hosts that hold sessions start again several times a day, and
 * each start cost him a second word for a review already under way.
 * What comes back is less than was held: the changes a line named or
 * had read, never a pointing line's reach nor a head, and no words,
 * so it is said back as a line typed at its time. An ask a session
 * was started with is kept in its own log instead (seat.ts), and
 * elsewhere a start forgets all.
 *
 * Long because every function here reads or writes the one record
 * of a session's asks, and what makes a line stand, lapse or settle
 * is held between them: a split would hand that record's inner
 * pieces to another file to keep in step.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { ChangeRef, Verdict } from "../../lib/core/review/index.ts";
import { handedIn } from "../../lib/core/review/posting/handed.ts";
import { holdsAPostBack } from "../../lib/core/review/posting/holds-a-post-back.ts";
import {
	asksAReviewOfNothing,
	asksOfALink,
	changeKey,
	isNamed,
	type NamedChange,
	onOneHost,
	pointsAlone,
	reviewsAskedFor,
	reviewsTakenBack,
	takesEveryReviewBack,
} from "../../lib/core/review/posting/posting.ts";
import { type SessionRef, sessionSlot } from "../../lib/core/session/index.ts";
import { reportGuard } from "../../lib/guardian/report.ts";
import {
	forgetStartedAsk,
	seatsAsk,
	startWords,
	takeStartedAsk,
} from "../../lib/internal/session/started-ask.ts";
import type { TypedBy } from "../../lib/mesh/started-own.ts";
import { count } from "../../lib/ui/count.ts";
import {
	heldElsewhere,
	type Keeping,
	type Kept,
	keepingOf,
	keptFolder,
	removeKept,
	takeKept,
	writeKept,
} from "./asked-kept.ts";
import {
	begunByOthers,
	forgetBegun,
	isBeyond,
	noteBegun,
	takesIn,
	tellBegun,
	wouldTakeIn,
} from "./begun.ts";

/** How long an ask stands: a review asked for today, not last week's. */
const ASKED_FOR_MS = 24 * 60 * 60 * 1000;

/** The most of his line said back, so a long one doesn't fill a notice. */
const LINE_MOST = 200;

/** The most asks kept, the oldest let go first. */
const ASKS_MOST = 50;

/** The most of a commit's id said in a refusal. */
const HEAD_MOST = 12;

/** One ask for a review, of each change it named. */
interface Ask {
	readonly text: string;
	/** Its place among what the session heard and did, later being more. */
	readonly order: number;
	readonly at: number;
	readonly names: readonly NamedChange[];
	/**
	 * Whether the line did nothing but point at what it names. Whether
	 * a review is what such a line wants is the session's reading, so
	 * nothing says of it that the person asked for one.
	 */
	readonly pointer?: true;
	/**
	 * For an ask that points at a link and names no change: each change,
	 * by its key, whose diff the session read while this line stood.
	 */
	readonly read?: Set<string>;
	/**
	 * For an ask the session was started with: the machine whose node
	 * said the person asked.
	 */
	readonly started?: string;
	/**
	 * For an ask the session was started with by a cell that says the
	 * person typed for it there: that cell, whose word the ask is.
	 */
	readonly by?: string;
	/**
	 * For an ask taken back as pi started again, or one a cell handed
	 * on with a start: only when it was typed is known here, and `text`
	 * says that in place of its words.
	 */
	readonly kept?: true;
	/**
	 * For a line that took up what the session was started with: the
	 * start's words, which say what the line asks a review of.
	 */
	readonly startedWith?: string;
}

/**
 * The word of the person's that a review of a change went on here,
 * which reaches the session's later reviews of that change.
 */
interface Went {
	/** The line as it is said back: his words, quoted, or when he typed. */
	readonly line: string;
	/** When he typed it: it reaches a day from then. */
	readonly at: number;
	/** The page of the change it went on, which says its host. */
	readonly url?: string;
	/** The verdict of the last review sent on it from here. */
	verdict?: Verdict;
}

/** What a session was asked to review, and what it has read. */
interface Asked {
	asks: Ask[];
	/**
	 * Each change, by its key, with the place at which every ask of it
	 * made before was settled: by a review sent, or by his word not to.
	 */
	settled: Map<string, number>;
	/** Each change's head, by its key, as of this session's last read of its diff. */
	read: Map<string, string>;
	/** How many asks, posts and takings back there have been. */
	order: number;
	/**
	 * The ask that points at a link, while it stands: a change read now
	 * is one read in answering it. It is `posted` once a review has gone
	 * on it, and the end of that run ends it.
	 */
	pointing?: { readonly ask: Ask; posted?: true };
	/**
	 * Set once a line of theirs took up what the session was started
	 * with, or took every review back: the start's words are taken up
	 * once, and never after they said to stop.
	 */
	startSpent?: true;
	/**
	 * Each change, by its key, the person said not to review and has
	 * not named in an ask since: no pointing line reaches it.
	 */
	declined?: Set<string>;
	/**
	 * Each change, by its key, a review of which went from here on a
	 * word he typed, until he says not to or that word is a day old.
	 */
	went?: Map<string, Went>;
	/**
	 * How many lines of his have ended such words: a send under way
	 * when one was typed keeps no word once it lands.
	 */
	wentEnded?: number;
	/** Where its typed asks are kept while pi starts again, if anywhere. */
	keeping?: Keeping;
	/** The ask its seat was started with, and how its log is told of it. */
	seat?: Seat;
}

/** The ask a session's seat was started with, and its log. */
interface Seat {
	ask?: Ask;
	/** The hash its node said, which names the ask. */
	words?: string;
	write?: (held: SeatKept) => void;
	/** Whether the run the seat is in follows another's words. */
	others?: () => boolean;
	/** What the log last kept, so the same is written once. */
	last?: string;
	/**
	 * Set where pi started on the seat again, until its node has said
	 * the person asked and the ask is taken up, or they say to stop:
	 * what the log kept of it before, where it kept any.
	 */
	again?: { readonly kept?: SeatKept };
}

/** `state`'s typed asks as a record holds them: no words, no heads, nothing of a start's. */
function keptOf(state: Asked): Kept {
	return {
		order: state.order,
		asks: state.asks
			.filter((ask) => ask.started === undefined)
			.map((ask) => ({
				at: ask.at,
				order: ask.order,
				names: ask.names,
				...(ask.pointer === true ? { pointer: true as const } : {}),
				...(ask.read === undefined ? {} : { read: [...ask.read] }),
			})),
		settled: [...state.settled],
		declined: [...(state.declined ?? [])],
	};
}

/**
 * Write down what `state` holds now, where it is kept. A record that
 * can't be written is removed, so what lies on disk says no more
 * than `state` does; where it can be neither, it lies there stale,
 * which the README says and nothing here mends. Nothing is held back
 * for it: a review the person asked for still posts.
 */
function keepNow(state: Asked): void {
	if (state.keeping !== undefined) writeKept(state.keeping, keptOf(state));
	keepSeat(state);
}

/** The most changes a seat's log keeps in either list: the newest. */
const SEAT_KEYS_MOST = 200;

/**
 * Tell the seat's log what `state` holds of the ask it was started
 * with, where that changed since the log last kept it. One taken back
 * whole is told as stopped, so no start after takes it up. A log that
 * can't be written leaves the ask to this process, as it was, and is
 * told again at the next change.
 */
function keepSeat(state: Asked): void {
	const seat = state.seat;
	if (seat?.ask === undefined || seat.words === undefined) return;
	const { ask } = seat;
	writeSeat(seat, {
		at: ask.at,
		words: seat.words,
		read: [...(ask.read ?? [])].slice(-SEAT_KEYS_MOST),
		declined: [...(state.declined ?? [])].slice(-SEAT_KEYS_MOST),
		reaches: state.pointing?.ask === ask && state.pointing.posted !== true,
		byOthers: seat.others?.() === true,
		stopped: !state.asks.includes(ask),
	});
}

/** Write `held` to `seat`'s log, where it differs from what that last kept. */
function writeSeat(seat: Seat, held: SeatKept): void {
	if (seat.write === undefined) return;
	const told = JSON.stringify(held);
	if (told === seat.last) return;
	try {
		seat.write(held);
		// Only what the log took is kept as told.
		seat.last = told;
	} catch {
		// With no log to write to, a start after reads what it last kept.
	}
}

/**
 * The person said to stop: a seat pi started again on, whose ask its
 * node has yet to say, takes none up from here, and its log is told
 * so, since no later start may take it up either. It names the ask
 * the log kept before, where it kept one, and none otherwise: a stop
 * stands whichever ask it is read beside.
 */
function stopSeatAgain(state: Asked): void {
	const seat = state.seat;
	if (seat?.again === undefined) return;
	const kept = seat.again.kept;
	delete seat.again;
	writeSeat(seat, {
		at: kept?.at ?? 0,
		words: kept?.words ?? "",
		read: [],
		declined: [],
		reaches: false,
		byOthers: false,
		stopped: true,
	});
}

/** When a line was typed, said of one whose words aren't known here. */
function lineTypedAt(at: number): string {
	const stamp = new Date(at).toISOString();
	return `a line typed at ${stamp.slice(0, 10)} ${stamp.slice(11, 16)}Z`;
}

/** When a line was typed, said of one whose words weren't kept. */
function typedAt(at: number): string {
	return `${lineTypedAt(at)}, kept while pi started again`;
}

/**
 * Whose word an ask a session was started with is, said after what
 * is done on it: the reading of `from`'s node of who asked the start,
 * or, where the cell `by` asked it for a line it says the person
 * typed there, that cell's reading of its own window and the node's
 * of who was joined to it.
 */
export function whoseStart(from: string, by?: string): string {
	return by === undefined
		? `by ${from}'s node's reading of who asked this session's start`
		: `by ${by}'s reading of a line typed in its window, a cell ${from}'s node says they were joined to`;
}

/**
 * What an ask a session was started with is heard as: the words the
 * start was asked with and the changes they name, or, where a cell
 * asked it for a line it says the person typed there, when that line
 * was typed and the changes the cell's harness handed on. The start's
 * own words are the cell's then: none of them names a change, points
 * at a link or is said back.
 */
function startHeard(said: {
	readonly text: string;
	readonly at: number;
	readonly from: string;
	readonly typed?: TypedBy;
}): Parameters<typeof keep>[1] {
	const { typed } = said;
	if (typed === undefined) {
		return {
			text: said.text,
			at: said.at,
			names: reviewsAskedFor(said.text),
			started: said.from,
		};
	}
	return {
		text: lineTypedAt(typed.at),
		at: said.at,
		names: handedIn(typed.changes),
		started: said.from,
		by: typed.cell,
	};
}

/**
 * Keep `session`'s typed asks from here on, where this machine keeps
 * them (asked-kept.ts), a person types here and no other pi that
 * still runs holds the session's record; and where pi has just
 * started and `restore` says so, first take back what the same
 * session was asked before: each ask not lapsed, of the changes it
 * named or had read, with what was settled and declined since.
 * Otherwise what this process holds is written down at once, so a
 * record a run before left is never read by a start after.
 */
export function keepAsks(session: ExtensionContext, restore: boolean): void {
	const state = asked(session);
	delete state.keeping;
	if (!hasPersonsWindow(session)) return;
	const keeping = keepingOf(
		keptFolder(),
		session.sessionManager.getSessionId(),
	);
	if (keeping === undefined) return;
	if (!restore) {
		// Another pi holds it: one alone keeps a session's asks.
		if (heldElsewhere(keeping)) return;
		state.keeping = keeping;
		keepNow(state);
		return;
	}
	const kept = takeKept(keeping);
	// Another pi holds it, or this one can't write here.
	if (kept === "lost") return;
	state.keeping = keeping;
	if (kept === "none") return;
	const since = Date.now() - ASKED_FOR_MS;
	state.order = Math.max(state.order, kept.order);
	for (const [key, at] of kept.settled) state.settled.set(key, at);
	if (kept.declined.length > 0) state.declined = new Set(kept.declined);
	for (const ask of kept.asks) {
		if (ask.at <= since) continue;
		state.asks.push({
			text: typedAt(ask.at),
			order: ask.order,
			at: ask.at,
			names: ask.names,
			kept: true,
			...(ask.pointer === true ? { pointer: true as const } : {}),
			...(ask.read === undefined ? {} : { read: new Set(ask.read) }),
		});
	}
	keepNow(state);
}

/**
 * What a seat's log keeps of the ask it was started with: only what
 * no node knows. Its words are in no entry: they are the seed's, read
 * again at each start, so nothing written to the log chooses which
 * change the ask names.
 */
export interface SeatKept {
	/** When the person asked, as the seat's node said it. */
	readonly at: number;
	/** The hash its node said, which names the ask. */
	readonly words: string;
	/** Each change, by its key, read in answering a pointing ask. */
	readonly read: readonly string[];
	/** Each change, by its key, the person said not to review. */
	readonly declined: readonly string[];
	/** Whether a pointing ask still reaches a change read from here on. */
	readonly reaches: boolean;
	/** Whether the run the seat was in followed another's words. */
	readonly byOthers: boolean;
	/** Whether the person took every review back. */
	readonly stopped: boolean;
}

/** Have `write` told what `session`'s seat holds of its ask as that changes. */
export function keepSeatBy(
	session: SessionRef,
	write: (held: SeatKept) => void,
): void {
	const state = slot(session);
	state.seat = {
		...state.seat,
		write,
		others: () => begunByOthers(session),
	};
	// Whose words the seat follows is kept as it changes, not at the
	// next read: a pi that stops mid-run still follows them after.
	tellBegun(session, () => keepSeat(slot(session)));
}

/**
 * pi started on `session`'s own conversation: its seat's ask is taken
 * up again once its node says the person asked with the seed this
 * start was handed or read from its log, with what its log `kept` of
 * the ask before, where it kept any. Nothing where the log says they said to stop.
 */
export function seatStartsAgain(
	session: SessionRef,
	kept: SeatKept | undefined,
): void {
	if (kept?.stopped === true) return;
	const state = slot(session);
	if (state.seat?.ask !== undefined) return;
	state.seat = {
		...state.seat,
		again: kept === undefined ? {} : { kept },
	};
}

/**
 * Take up again the ask `session`'s seat was started with, where pi
 * started on it again and its node has now said the person asked
 * with its seed: the seed's words, of the changes they name or, for
 * words that point at a link, of each change read from here. What
 * the log kept is honoured only where it names this very ask, the
 * same hash asked at the same time: the changes a pointing ask had
 * read, less those they said not to review, its reach standing only
 * where it stood, and whose words the run followed. A log that kept
 * nothing of this ask, as one a pi before this mend wrote, gives the
 * ask with nothing read. What is not held: a log another account can
 * write can name, for a pointing ask, changes as read that never
 * were, and can leave out a stop; no node knows either, so neither
 * can be checked against one.
 */
function takeSeatAgain(session: SessionRef, state: Asked): void {
	const seat = state.seat;
	const again = seat?.again;
	if (seat === undefined || again === undefined) return;
	const said = seatsAsk(session);
	if (said === undefined) return;
	delete seat.again;
	if (seat.ask !== undefined) return;
	const kept =
		again.kept?.at === said.at && again.kept.words === said.words
			? again.kept
			: undefined;
	const taken = keep(state, startHeard(said));
	const ask = state.asks.at(-1);
	if (!taken || ask === undefined) return;
	for (const key of kept?.read ?? []) ask.read?.add(key);
	if (kept?.reaches === false && state.pointing?.ask === ask) {
		delete state.pointing;
	}
	if (kept !== undefined && kept.declined.length > 0) {
		state.declined ??= new Set();
		for (const key of kept.declined) state.declined.add(key);
	}
	seat.ask = ask;
	seat.words = said.words;
	if (kept?.byOthers === true) noteBegun(session, "others");
	keepSeat(state);
}

/** What `session` holds of this, with nothing taken up. */
function slot(session: SessionRef): Asked {
	// Named anew with its shape, as typed.ts names its own: a session
	// reloaded from a build that kept another record starts this empty.
	return sessionSlot<Asked>("pi:review-asked:2", session, () => ({
		asks: [],
		settled: new Map(),
		read: new Map(),
		order: 0,
	}));
}

/**
 * What `session` was asked and has read, kept for its life in this
 * process; a seat's ask its node has said since is taken up first, so
 * every reading of what stands sees it.
 */
function asked(session: SessionRef): Asked {
	const state = slot(session);
	takeSeatAgain(session, state);
	return state;
}

/** The key a named change is kept by: as {@link changeKey} says a label's. */
const keyOfNamed = (named: NamedChange) => `${named.repo}#${named.number}`;

/** Whether a window here is a person's: one to show in and type in. */
export function hasPersonsWindow(ctx: ExtensionContext): boolean {
	return ctx.hasUI && !process.env.SUBAGENT_RUN_ID;
}

/**
 * Hear `text`, a line the person typed: first settling every earlier
 * ask of each change it says not to review, or every ask there is
 * where it says so and names none; then kept as an ask where it names
 * a change and asks for a review of it, or asks for one of what a link
 * leads to. A line that points at a link takes the place of a
 * pointing line before it, and one that takes every review back ends
 * its reach; any other leaves it standing. A line that asks for a
 * review and says of nothing which is an ask for what the session
 * was started with, where a start's words are nobody's
 * ({@link takeUpStart}). The caller has told whose words these are.
 */
export function noteAsk(session: ExtensionContext, text: string): void {
	const state = asked(session);
	if (takesEveryReviewBack(text)) {
		state.asks.length = 0;
		delete state.pointing;
		state.startSpent = true;
		stopSeatAgain(state);
	}
	const back = reviewsTakenBack(text);
	// A word that reaches later reviews ends on any line that holds a
	// post back, read broadly: there a miss would post.
	if (holdsAPostBack(text) || takesEveryReviewBack(text) || back.length > 0) {
		state.went?.clear();
		state.wentEnded = (state.wentEnded ?? 0) + 1;
	}
	if (back.length > 0) {
		state.order += 1;
		state.declined ??= new Set();
		for (const named of back) {
			state.settled.set(keyOfNamed(named), state.order);
			state.declined.add(keyOfNamed(named));
		}
	}
	const names = reviewsAskedFor(text);
	for (const named of names) state.declined?.delete(keyOfNamed(named));
	keep(state, { text, at: Date.now(), names });
	takeUpStart(session, state, text);
	keepNow(state);
}

/**
 * Keep `text`, a line the person typed, as their ask for what the
 * session was started with, where the start's words are nobody's ask
 * and the line asks for a review and says of nothing which. On 9
 * December a cell was started for him by another, his words quoted,
 * and he typed in its window "make sure we do a strong review": he
 * had read what the cell was for and asked for the review, yet no ask
 * of his stood there. The start's words say which change or which
 * link; that a review is asked is his line's alone, so a start that
 * asked for none gives nothing, nor a change he said not to review.
 * The start is taken up once, and he is told then what his line is
 * taken to ask for: a later line that holds the word is a word about
 * the review that went, and after "stop the review" nothing of the
 * start is his.
 */
function takeUpStart(
	session: ExtensionContext,
	state: Asked,
	text: string,
): void {
	if (state.startSpent === true || !asksAReviewOfNothing(text)) return;
	const start = startWords(session)?.trim();
	if (start === undefined) return;
	const names = reviewsAskedFor(start).filter(
		(named) => state.declined?.has(keyOfNamed(named)) !== true,
	);
	const taken = keep(state, {
		text,
		at: Date.now(),
		names,
		of: start,
	});
	if (!taken) return;
	state.startSpent = true;
	if (hasPersonsWindow(session)) {
		session.ui.notify(
			`Taking "${text.trim().slice(0, LINE_MOST)}" as your ask for the review this session was started for: "${start.slice(0, LINE_MOST)}"`,
			"info",
		);
	}
}

/**
 * Keep `heard` in `state` as an ask where it names a change or asks
 * for a review of what a link leads to, and nothing of it otherwise;
 * says whether it was kept.
 */
function keep(
	state: Asked,
	heard: {
		readonly text: string;
		readonly at: number;
		readonly names: readonly NamedChange[];
		readonly started?: string;
		/** The cell whose word a started ask is, where it is one's. */
		readonly by?: string;
		/** The words that say what is asked for, where `text` holds more. */
		readonly of?: string;
	},
): boolean {
	// Never so of a line that names a change, nor of a cell's ask,
	// whose words are not the person's to point with.
	const points = heard.by === undefined && asksOfALink(heard.of ?? heard.text);
	if (heard.names.length === 0 && !points) return false;
	state.order += 1;
	const ask: Ask = {
		text: heard.text.trim(),
		order: state.order,
		at: heard.at,
		names: heard.names,
		// A line that took up a start's words asked for a review itself.
		...(heard.of === undefined &&
		heard.by === undefined &&
		pointsAlone(heard.text)
			? { pointer: true as const }
			: {}),
		...(points ? { read: new Set<string>() } : {}),
		...(heard.started === undefined ? {} : { started: heard.started }),
		...(heard.by === undefined ? {} : { by: heard.by, kept: true as const }),
		...(heard.of === undefined ? {} : { startedWith: heard.of }),
	};
	state.asks.push(ask);
	if (points) state.pointing = { ask };
	if (state.asks.length > ASKS_MOST) {
		// The oldest goes, never the ask the seat was started with.
		const oldest = state.asks.findIndex((one) => one !== state.seat?.ask);
		if (oldest >= 0) state.asks.splice(oldest, 1);
	}
	return true;
}

/**
 * Hear `text`, which reached `session` as no typed line: where it is
 * the first words of a start the person asked, as the session's node
 * says (lib/internal/session/started-ask.ts), the words that start
 * was asked with are kept as their ask, as {@link noteAsk} keeps a
 * typed line. Answers nothing where it was not those first words,
 * and else with the words they asked the start with, as a line of
 * theirs typed when they asked: none where the ask has lapsed.
 */
export function noteStartedAsk(
	session: ExtensionContext,
	text: string,
): { line?: { text: string; at: number; start: true } } | undefined {
	const started = takeStartedAsk(session, text);
	if (started === undefined) return undefined;
	const state = asked(session);
	delete state.pointing;
	// One that has lapsed reaches nothing, so no read is said to be on it.
	if (started.at <= Date.now() - ASKED_FOR_MS) return {};
	const taken = keep(state, startHeard(started));
	const ask = state.asks.at(-1);
	if (taken && ask !== undefined) {
		state.seat = { ...state.seat, ask, words: started.words };
		keepSeat(state);
	}
	// Where a cell asked the start for a line it says they typed, the
	// start's words are the cell's, and no line of the person's.
	return started.typed === undefined
		? { line: { text: started.text.trim(), at: started.at, start: true } }
		: {};
}

/**
 * A run of `session` ended: a pointing line a review has gone on
 * reaches no change read from here on. One no review has gone on yet
 * stands, since a review may take several runs to write.
 */
export function noteRunEnd(session: ExtensionContext): void {
	const state = asked(session);
	if (state.pointing?.posted === true) delete state.pointing;
	keepSeat(state);
}

/**
 * `session`'s seat sent a remark by itself on the ask it was started
 * with. Where that ask points at a link, its reach ends with this
 * run, as it does once a review has gone: a seat that only ever sent
 * remarks would otherwise take in every change it read for its life.
 */
export function noteSeatSaid(session: ExtensionContext): void {
	const state = asked(session);
	const pointing = state.pointing;
	if (pointing === undefined || pointing.ask !== state.seat?.ask) return;
	pointing.posted = true;
	keepNow(state);
}

/**
 * The pointing line of `state` that still stands: none once it is as
 * old as any ask may be.
 */
function reaching(state: Asked): Ask | undefined {
	const ask = state.pointing?.ask;
	if (ask === undefined) return undefined;
	// A seat's ask, once taken, is ended by no clock.
	if (ask.started !== undefined || ask.at > Date.now() - ASKED_FOR_MS) {
		return ask;
	}
	delete state.pointing;
	return undefined;
}

/** The pointing line whose reach a read begun now is in, as {@link noteRead} is told it. */
export type Reach = object | undefined;

/** The reach a read of a diff begun now in `session` is in. */
export function reachNow(session: ExtensionContext): Reach {
	return reaching(asked(session));
}

/** Forget what `session` was asked and read, as it becomes another session. */
export function forgetAsks(session: ExtensionContext): void {
	const state = asked(session);
	state.asks.length = 0;
	state.settled.clear();
	state.read.clear();
	state.declined?.clear();
	state.went?.clear();
	delete state.pointing;
	if (state.keeping !== undefined) removeKept(state.keeping);
	// The session it becomes is no seat of that ask, whose log it leaves.
	if (state.seat !== undefined) state.seat = {};
	forgetStartedAsk(session);
	forgetBegun(session);
}

/**
 * The pointing line that stands in `session`, and the words that say
 * what it points at: its own, or the start's it took up.
 */
export function pointedAt(
	session: ExtensionContext,
): { readonly line: object; readonly words: string } | undefined {
	const ask = reaching(asked(session));
	if (ask === undefined) return undefined;
	return { line: ask, words: ask.startedWith ?? ask.text };
}

/**
 * The session read `change`'s diff with the tool, the diff having
 * come, when the change stood at `head`; the read began in `reach`,
 * and is one made in answering a pointing line only where that line's
 * reach still stands: a line typed while a diff was on its way did
 * not ask for it. `mates` are the changes its host puts in its stack,
 * told where the run follows another's words, which the line then
 * takes it in by (begun.ts).
 */
export function noteRead(
	session: ExtensionContext,
	change: ChangeRef,
	url: string | undefined,
	head: string | undefined,
	reach: Reach,
	mates?: readonly string[],
): void {
	const key = keyOf(change, url);
	if (key === undefined || head === undefined) return;
	const state = asked(session);
	state.read.set(key, head);
	const pointing = reaching(state);
	if (pointing === undefined || pointing !== reach) return;
	const read = pointing.read;
	if (read === undefined || read.has(key)) return;
	if (state.declined?.has(key) === true) return;
	if (!takesIn(session, pointing, key, read, mates)) return;
	read.add(key);
	keepNow(state);
}

/**
 * The pointing line that may yet reach the change of this key: it
 * still stands, no review sent on the change since, and the change
 * neither one the person said not to review nor one read beyond it.
 */
function pointingAt(
	session: ExtensionContext,
	key: string | undefined,
	over = false,
): Ask | undefined {
	const state = asked(session);
	const pointing = reaching(state);
	if (pointing === undefined || key === undefined) return undefined;
	// A seat's ask is of no change that is merged or closed.
	if (over && pointing.started !== undefined) return undefined;
	if (state.declined?.has(key) === true) return undefined;
	if (isBeyond(session, pointing, key)) return undefined;
	return (state.settled.get(key) ?? 0) > pointing.order ? undefined : pointing;
}

/**
 * Whether `change` was read beyond the pointing line that stands in
 * `session`: in a run another's words began, with nothing a program
 * can say puts it in that line's reach.
 */
export function readBeyond(
	session: ExtensionContext,
	change: ChangeRef,
	url?: string,
): boolean {
	const pointing = reaching(asked(session));
	const key = keyOf(change, url);
	if (pointing === undefined || key === undefined) return false;
	return isBeyond(session, pointing, key);
}

/** The key `change` is kept by, from its label or else its page. */
function keyOf(change: ChangeRef, url: string | undefined): string | undefined {
	return changeKey({
		label: change.label,
		...(url === undefined ? {} : { url }),
	});
}

/** A review about to be published, as far as an ask is held to it. */
export interface Reviewed {
	readonly change: ChangeRef;
	/** The change's page, where its host gives one. */
	readonly url?: string;
	/** Its head commit now, where its host says one. */
	readonly head?: string;
	readonly verdict?: Verdict;
	/** How many remarks on the change's lines the review holds. */
	readonly remarks: number;
	/** Whether the change is merged or closed. */
	readonly over?: boolean;
}

/**
 * Each ask that still stands for `change`, the newest last. A typed
 * one stands where it was made since the last review sent on the
 * change and since any word not to, and has not lapsed. The ask a
 * seat was started with stands for the seat's life, for each remark,
 * reply and follow-up on a change it names or read in answering it:
 * a review sent settles nothing of it and no clock ends it, since the
 * person who asked reads no window here to ask again in. It ends for
 * a change they said not to review, and for one that is `over`,
 * merged or closed; their word to stop took it from `asks` whole.
 */
function standingAll(
	session: ExtensionContext,
	change: ChangeRef,
	url: string | undefined,
	over: boolean,
): Ask[] {
	const state = asked(session);
	const key = keyOf(change, url);
	if (key === undefined) return [];
	const since = Date.now() - ASKED_FOR_MS;
	const settled = state.settled.get(key) ?? 0;
	const here = { label: change.label, ...(url === undefined ? {} : { url }) };
	const stands = (ask: Ask) =>
		ask.started === undefined
			? ask.at > since && ask.order > settled
			: !over && state.declined?.has(key) !== true;
	return state.asks.filter(
		(ask) =>
			stands(ask) &&
			(ask.names.some((named) => isNamed(named, here)) ||
				ask.read?.has(key) === true),
	);
}

/** The newest ask that still stands for `change`, as {@link standingAll} says. */
function standing(
	session: ExtensionContext,
	change: ChangeRef,
	url: string | undefined,
	over = false,
): Ask | undefined {
	return standingAll(session, change, url, over).at(-1);
}

/**
 * The ask `session`'s seat was started with, where it stands for
 * `change`: its words, and the machine whose node said the person
 * asked. A remark sent outside a draft goes on it, as a review does.
 */
export function seatAsk(
	session: ExtensionContext,
	change: ChangeRef,
	url: string | undefined,
	over: boolean,
):
	| { readonly text: string; readonly from: string; readonly by?: string }
	| undefined {
	const ask = standingAll(session, change, url, over)
		.filter((one) => one.started !== undefined)
		.at(-1);
	return ask?.started === undefined
		? undefined
		: {
				text: ask.text,
				from: ask.started,
				...(ask.by === undefined ? {} : { by: ask.by }),
			};
}

/**
 * Whether the person's ask for a review of `change` stands in
 * `session`: they named it, or the session read its diff in answering
 * a line of theirs that points at a link.
 */
export function isAsked(
	session: ExtensionContext,
	change: ChangeRef,
	url?: string,
	over = false,
): boolean {
	return standing(session, change, url, over) !== undefined;
}

/**
 * Where no ask of `change` stands in `session` and a pointing ask may
 * yet reach it, once its diff is read: what that ask was, their last
 * line or what they started the session with. Nothing says the person
 * asked for a review of such a change: the session picked it.
 */
export function pointedAtBy(
	session: ExtensionContext,
	change: ChangeRef,
	url?: string,
	over = false,
): string | undefined {
	if (standing(session, change, url, over) !== undefined) return undefined;
	const pointing = pointingAt(session, keyOf(change, url), over);
	return pointing === undefined ? undefined : whosePointing(pointing);
}

/**
 * Whose pointing ask a review of `change` would post on were its diff
 * read now, with the ask's own words, so which link is theirs is read
 * from their line and not from the change's body: nothing where no
 * such ask may reach it, where the change is at no `head` a read can
 * be held to, or where the run follows another's words and nothing
 * a program can say puts the change in the ask's reach.
 */
export function reachedOnRead(
	session: ExtensionContext,
	change: ChangeRef,
	read: { url?: string; head?: string; over?: boolean },
): string | undefined {
	const over = read.over === true;
	if (read.head === undefined) return undefined;
	if (standing(session, change, read.url, over) !== undefined) return undefined;
	const key = keyOf(change, read.url);
	const pointing = pointingAt(session, key, over);
	if (pointing === undefined || key === undefined) return undefined;
	if (!wouldTakeIn(session, pointing, key)) return undefined;
	return `${whosePointing(pointing)} ("${pointing.text.slice(0, LINE_MOST)}")`;
}

/** What a pointing ask was, as a refusal opens with it. */
function whosePointing(pointing: Ask): string {
	return pointing.started === undefined
		? "A line the person typed"
		: "What the person started this session with";
}

/**
 * Whether what lets a review of `change` post in `session`, or would
 * once its diff is read, is a line that did nothing but point.
 */
export function onlyPointedAt(
	session: ExtensionContext,
	change: ChangeRef,
	url?: string,
	over = false,
): boolean {
	const ask =
		standing(session, change, url, over) ??
		pointingAt(session, keyOf(change, url), over);
	return ask?.pointer === true;
}

/** What an ask held to a head says of a change whose host says none. */
const NO_HEAD =
	"is held to the head this session read: its host says no head for it, so the ask posts nothing here. Show the draft with review_draft render, and it goes once they say to post it.";

/** What a review of this verdict is, said to a person. */
function called(verdict: Verdict | undefined): string {
	if (verdict === "approve") return "an approval";
	if (verdict === "request-changes") return "a request for changes";
	return "a review";
}

/** A person's ask that lets one review be published, for one call. */
export interface AskedGrant {
	/** The call is about to try a send: the ask is used from here. */
	sending(): void;
	/**
	 * The call is over, `landed` of its sends known to have landed. Of
	 * an ask no send was tried on nothing is said. One that was is
	 * counted under `guard`, and this is the line said back.
	 */
	done(guard: string, landed: number): string | undefined;
}

/** An ask that stands, held until the session reads the change as it is. */
export interface Unread {
	/** What the session reads first, said to it. */
	readonly unread: string;
}

/**
 * The word a review of the change of this `key`, whose page is
 * `url`, went on, while it reaches: a day from when he typed it, and
 * no change of the same name on another host.
 */
function wentOn(
	state: Asked,
	key: string,
	url: string | undefined,
): Went | undefined {
	const went = state.went?.get(key);
	if (went === undefined) return undefined;
	if (went.at <= Date.now() - ASKED_FOR_MS) {
		state.went?.delete(key);
		return undefined;
	}
	return onOneHost(went.url, url) ? went : undefined;
}

/** How many lines of his have ended a word that reaches, in `state`. */
function endedOf(state: Asked): number {
	return state.wentEnded ?? 0;
}

/**
 * Keep `word`, which he typed, as what a review of the change of this
 * `key` went on: the newest word of his is the one that reaches, a
 * day from it. Nothing is kept where a line of his has ended such
 * words since `ended` was counted, as the review was let through:
 * he typed it while the send was under way. Answers whether it is kept.
 */
function keepWent(
	state: Asked,
	key: string,
	word: Omit<Went, "verdict">,
	verdict: Verdict | undefined,
	ended: number,
): boolean {
	if (endedOf(state) !== ended) return false;
	state.went ??= new Map();
	state.went.set(key, {
		...word,
		...(verdict === undefined ? {} : { verdict }),
	});
	return true;
}

/** Until when a word typed at `at` reaches the reviews of `change`, said to the session. */
function reaches(change: ChangeRef, at: number): string {
	const until = new Date(at + ASKED_FOR_MS).toISOString();
	return `it reaches this session's later reviews of ${change.label}, with no second word. That word stands for this session's reviews of ${change.label} until ${until.slice(0, 10)} ${until.slice(11, 16)}Z, or until the person says not to or this pi starts again.`;
}

/** What is said where a line of his ended the word as a review went on it. */
const HELD_SINCE =
	"The person has since typed a line that holds posts back: nothing more posts here on that word, and another post takes a new ask of theirs, or a showing and their word to post.";

/** How many lines of the person's have ended a word that reaches, in `ctx`'s session. */
export function wordsEnded(ctx: ExtensionContext): number {
	return endedOf(asked(ctx));
}

/**
 * A send on `review`'s change failed in `ctx`'s session: it may have
 * landed, so no word reaches a later review of that change, and no
 * second send doubles one.
 */
export function noteSendFailed(
	ctx: ExtensionContext,
	review: Pick<Reviewed, "change" | "url">,
): void {
	const key = keyOf(review.change, review.url);
	if (key !== undefined) asked(ctx).went?.delete(key);
}

/**
 * What a remark refused on `change` is told where a word of the
 * person's reaches a review of it in `session`: that a review posts,
 * so nothing is shown to them for one.
 */
export function reachedByWord(
	session: ExtensionContext,
	change: ChangeRef,
	url: string | undefined,
	over: boolean,
): string | undefined {
	const key = keyOf(change, url);
	if (over || key === undefined) return undefined;
	const went = wentOn(asked(session), key, url);
	if (went === undefined) return undefined;
	return `A review of this change went from here on the person's word (${went.line}), which reaches this session's later reviews of it: put what there is to say in a draft with review_draft and publish that, and it posts with no second word.`;
}

/**
 * A review of `review`'s change went from `ctx`'s session on `word`,
 * a line the person typed here: it reaches the session's later
 * reviews of that change. `ended` is {@link wordsEnded} as the review
 * was let through. Answers what that is said as to the session, or
 * nothing where the change has no key to keep it by or a line of
 * theirs has held posts back since.
 */
export function noteWentOnWord(
	ctx: ExtensionContext,
	review: Pick<Reviewed, "change" | "url" | "verdict">,
	word: { readonly text: string; readonly at: number },
	ended: number,
): string | undefined {
	const key = keyOf(review.change, review.url);
	if (key === undefined) return undefined;
	const kept = keepWent(
		asked(ctx),
		key,
		{
			line: `"${word.text.slice(0, LINE_MOST)}"`,
			at: word.at,
			...(review.url === undefined ? {} : { url: review.url }),
		},
		review.verdict,
		ended,
	);
	return kept ? reaches(review.change, word.at) : undefined;
}

/**
 * The grant a later review of a change goes on, where an earlier one
 * went on `went`: held to the head the session read, as an ask is.
 */
function earlierGrant(
	ctx: ExtensionContext,
	state: Asked,
	key: string,
	review: Reviewed,
	went: Went,
): AskedGrant | Unread {
	const { change } = review;
	const stands =
		"A review of this change went from here on the person's word, which reaches this session's later reviews of it for a day, and";
	if (review.head === undefined) {
		return { unread: `${stands} that word ${NO_HEAD}` };
	}
	const read = state.read.get(key);
	if (read !== review.head) {
		const last =
			read === undefined
				? "this session has not read its diff with review_see"
				: `this session last read its diff at ${read.slice(0, HEAD_MOST)}`;
		return {
			unread: `${stands} this one posts once this session has read the change as it stands: it is at ${review.head.slice(0, HEAD_MOST)} now, and ${last}. Read it with review_see diff, bring the draft up to it, and publish again: nothing more is asked of the person.`,
		};
	}
	const what = `${called(review.verdict)} on ${change.label}`;
	const where = review.url === undefined ? "" : `: ${review.url}`;
	const remarks =
		review.remarks === 0 ? "no remarks" : count(review.remarks, "remark");
	const before = called(went.verdict);
	const tells = (words: string) => {
		if (hasPersonsWindow(ctx)) ctx.ui.notify(words, "info");
	};
	let tried = false;
	return {
		sending() {
			tried = true;
			state.order += 1;
			state.settled.set(key, state.order);
			keepNow(state);
			tells(
				`Posting ${what} on your earlier word for a review of it: ${went.line}. The last review posted on it from here was ${before}.`,
			);
		},
		done(guard, landed) {
			if (!tried) return undefined;
			if (landed === 0) {
				// A send that failed may have landed: the word reaches nothing
				// more, so no second send doubles a review.
				state.went?.delete(key);
				tells(
					`Nothing of the review on ${change.label} is known to have posted: its send failed.`,
				);
				return `Of the review of ${change.label} nothing is known to have landed, though a send that failed may have: read its page before another. The person's earlier word reaches nothing more here: another post takes a new ask of theirs, or a showing and their word to post.`;
			}
			reportGuard({
				guard,
				kind: "waved",
				title: `Posted ${what} on the person's earlier word for a review of it`,
				body: went.line,
			});
			tells(`Posted ${what}, with ${remarks} on its lines${where}`);
			const why =
				review.verdict === went.verdict
					? "what went"
					: `what went and why it is ${called(review.verdict)} where the last was ${before}`;
			// The word is the same one and renews nothing: only what the
			// last review was is kept, and nothing where a line of his
			// ended the word while this was sent.
			const stands = state.went?.get(key) === went;
			if (stands) {
				if (review.verdict === undefined) delete went.verdict;
				else went.verdict = review.verdict;
			}
			const next = stands ? capital(reaches(change, went.at)) : HELD_SINCE;
			return `Posted ${what} on the person's earlier word for a review of it: ${went.line}. They were told in their window what went. Say to the person now, in this session's own words, ${why}. ${next}`;
		},
	};
}

/** `words`, its first letter a capital. */
function capital(words: string): string {
	return words.slice(0, 1).toUpperCase() + words.slice(1);
}

/**
 * The person's ask that lets `ctx`'s session publish this review now;
 * what it must read first where the change moved since it read; or
 * nothing where they asked for no review of this change here. Nothing
 * of an ask is spent until the call says it is
 * {@link AskedGrant.sending}, so a plan leaves it whole.
 */
export function askedGrant(
	ctx: ExtensionContext,
	review: Reviewed,
): AskedGrant | Unread | undefined {
	const { change } = review;
	const over = review.over === true;
	const ask = standing(ctx, change, review.url, over);
	const key = keyOf(change, review.url);
	const state = asked(ctx);
	if (ask === undefined && key !== undefined && !over) {
		const went = wentOn(state, key, review.url);
		if (went !== undefined) return earlierGrant(ctx, state, key, review, went);
	}
	if (ask === undefined || key === undefined) {
		const pointing = pointingAt(ctx, key, over);
		if (pointing === undefined) return undefined;
		const line = `${whosePointing(pointing)} ("${pointing.text.slice(0, LINE_MOST)}") asks for a review of what a link leads to, and that`;
		return {
			unread:
				review.head === undefined
					? `${line} ask ${NO_HEAD}`
					: `${line} posts a review of a change this session read in answering it. Where this change is that one, read its diff with review_see diff and publish again: nothing more is asked of the person.`,
		};
	}
	if (review.head === undefined) {
		return {
			unread: `The person asked for a review of this change, and that ask ${NO_HEAD}`,
		};
	}
	const read = state.read.get(key);
	if (read !== review.head) {
		const last =
			read === undefined
				? "this session has not read its diff with review_see"
				: `this session last read its diff at ${read.slice(0, HEAD_MOST)}`;
		return {
			unread: `The person asked for a review of this change, and it posts on that ask once this session has read the change as it stands: it is at ${review.head.slice(0, HEAD_MOST)} now, and ${last}. Read it with review_see diff, bring the draft up to it, and publish again: nothing more is asked of the person.`,
		};
	}
	const what = `${called(review.verdict)} on ${change.label}`;
	const startedWith =
		ask.startedWith === undefined
			? ""
			: `, typed where this session was started with "${ask.startedWith.slice(0, LINE_MOST)}"`;
	const line =
		ask.kept === true
			? ask.text
			: `"${ask.text.slice(0, LINE_MOST)}"${startedWith}`;
	const where = review.url === undefined ? "" : `: ${review.url}`;
	const remarks =
		review.remarks === 0 ? "no remarks" : count(review.remarks, "remark");
	const went = `Posted ${what}, with ${remarks} on its lines${where}`;
	// Where they asked, for an ask the session was started with.
	const there =
		ask.started === undefined ? "" : `, ${whoseStart(ask.started, ask.by)}`;
	const tells = (words: string) => {
		if (hasPersonsWindow(ctx)) ctx.ui.notify(words, "info");
	};
	const ended = endedOf(state);
	let tried = false;
	return {
		sending() {
			tried = true;
			// Every ask of this change made before now has had its review,
			// whichever line is said back.
			state.order += 1;
			state.settled.set(key, state.order);
			// A pointing line ends with the run a review went in on a
			// change read in answering one, whichever ask is said back:
			// a later line that names the change, or one that took the
			// pointing line's place, leaves the review the same.
			if (
				state.pointing !== undefined &&
				(state.pointing.ask === ask ||
					state.asks.some((one) => one.read?.has(key) === true))
			) {
				state.pointing.posted = true;
			}
			// Written down before anything is sent: a pi that starts again
			// between the two loses this post and never makes it twice.
			keepNow(state);
			tells(`Posting ${what}, because you asked for a review of it: ${line}`);
		},
		done(guard, landed) {
			if (!tried) return undefined;
			const again =
				"another post here takes a new ask of theirs, or a showing and their word to post";
			// A seat's ask is used by no review: it stands for the seat's life.
			const stands = `That ask stands for what this session says on ${change.label} from here, until the change is merged or closed or the person says to stop.`;
			if (landed === 0) {
				// A word that reached this change reaches nothing more: the
				// send may have landed, and another would double it.
				state.went?.delete(key);
				tells(
					`Nothing of the review on ${change.label} is known to have posted: its send failed.`,
				);
				// No window here is one they read, where they asked elsewhere.
				const say =
					ask.started === undefined
						? ""
						: ` Say so to the person now, with ${review.url ?? change.label}: they asked on another machine, and no window here is one they read.`;
				return ask.started === undefined
					? `The person's ask for a review of ${change.label} is used, though nothing is known to have landed: a send that failed may have. So ${again}.${say}`
					: `Of the review of ${change.label} the person asked for nothing is known to have landed, though a send that failed may have: read its conversation before sending it again. ${stands}${say}`;
			}
			reportGuard({
				guard,
				kind: "waved",
				title: `Posted ${what} on the person's own ask for a review${there}`,
				body: ask.text,
			});
			tells(went);
			// A typed ask reaches the session's later reviews of the change.
			const kept =
				ask.started === undefined &&
				keepWent(
					state,
					key,
					{
						line,
						at: ask.at,
						...(review.url === undefined ? {} : { url: review.url }),
					},
					review.verdict,
					ended,
				);
			// No window here is one they read, where they asked elsewhere.
			const told =
				ask.started === undefined
					? "They were told in their window what went."
					: `Say to the person now what went, with ${review.url ?? change.label}: they asked on another machine, and no window here is one they read.`;
			const typed = kept
				? `That ask has had its review, and ${reaches(change, ask.at)}`
				: `That ask has had its review. ${HELD_SINCE}`;
			const next = ask.started === undefined ? typed : stands;
			return `Posted ${what} because the person asked for a review of it${there}: ${line}. ${told} ${next}`;
		},
	};
}
