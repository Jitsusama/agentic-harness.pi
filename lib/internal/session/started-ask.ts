/**
 * The person's ask a session was started with, kept from its start
 * until its first words arrive.
 *
 * A session started for work the person asked for elsewhere, as one a
 * node sprouts on another machine, hears no line of theirs: its first
 * words are its starter's. Where its node says the person asked the
 * start (lib/mesh/started-own.ts) and the words it was started with
 * are the ones that node hashed, those words are their ask, as a line
 * typed in a window is. The start keeps it here, with the first words
 * it then says to the session, and the hearing of typed words takes it
 * when exactly those words arrive, so the ask is of what the session
 * reads from then, for as long as the hearing lets a pointing ask
 * stand (extensions/review-integration/asked.ts).
 *
 * Once, whichever process asks: taking it leaves a file named by the
 * ask's second and hash, and an ask whose file stands is taken by
 * nobody. A session its own shell starts with the same seed runs in
 * the same hold, so its node answers it the same; the file is what
 * keeps the second from posting on the first's ask. A file is cleared
 * once its ask is past standing, when the next ask is taken.
 *
 * An ask taken is its taker's alone: a fresh pi that starts with the
 * same seed finds the file and takes nothing, and its refusal says
 * the ask was taken before. The session that took it holds it for
 * its life, and a pi that starts on that session again, which its
 * start tells by the quest it restored or by a conversation that has
 * begun, asks the node of its seed ({@link askSeatsNode}): the one it
 * is handed, else the one the session's log kept
 * (../quest/sessions/kept-seed.ts), since a seat that names the
 * command it is started again with is handed none. The file is not
 * read there, since the ask is taken up by the seat that took it. A
 * seed is only what the node is asked of: the node answers with the
 * hash of the seed the hold was first started with, so one written
 * into a log in its place is nobody's ask, and gives no words either.
 * Why a start's words are nobody's is kept for a refusal
 * ({@link Unasked}), so a review left waiting says what holds it, and
 * the words themselves for a line the person then types there to
 * take up ({@link startWords}): those a start was handed that nobody
 * vouched for, and those of an ask of theirs that was taken before.
 *
 * Not held: which session of a hold is the seat. A second pi started
 * in the seat's hold is answered as the seat is and takes the same
 * ask up where it is handed the seed on a session that restores a
 * quest or has begun, or where its session's log keeps the seed under
 * the session's own id, begun or not. It gains the ask that hold was
 * started with and nothing wider. A reload or a resume reads no seed.
 */

import { createHash } from "node:crypto";
import {
	closeSync,
	mkdirSync,
	openSync,
	readdirSync,
	unlinkSync,
} from "node:fs";
import { join } from "node:path";
import { type SessionRef, sessionSlot } from "../../core/session/index.ts";
import {
	type PersonAsked,
	personAskedStart,
	type TypedBy,
} from "../../mesh/started-own.ts";
import { workerSocket } from "../../mesh/worker-socket.ts";
import { stateDir } from "../paths.ts";
import { seedAskHash, seedAskText } from "../quest/sessions/sprout-seed.ts";

/** How long an ask a start carried stands: as long as a typed one. */
export const STARTED_ASK_FOR_MS = 24 * 60 * 60 * 1000;

/** How far ahead of this machine's clock another's may stamp an ask. */
export const CLOCKS_APART_MS = 5 * 60 * 1000;

/** The person's ask a session was started with. */
export interface StartedAsk {
	/** The words and link the start was asked with. */
	readonly text: string;
	/** When the person asked, by the clock of the node that counted it. */
	readonly at: number;
	/** The machine whose node said the person asked. */
	readonly from: string;
	/** The hash the node said, which names the ask. */
	readonly words: string;
	/** The first words the start says to the session. */
	readonly firstWords: string;
	/** Set where a cell asked the start for a line it says they typed. */
	readonly typed?: TypedBy;
}

/**
 * Why a start's words are nobody's ask: its node says no person asked
 * it or can't be asked (`node`), says they asked with other words
 * (`other`), says they asked at a time no ask stands from (`lapsed`),
 * or the ask was taken before (`taken`) or its taking couldn't be
 * written down (`unwritten`).
 */
export type Unasked = "node" | "other" | "lapsed" | "taken" | "unwritten";

/** What a session keeps of its start, for its life in this process. */
interface Started {
	ask?: StartedAsk;
	unasked?: Unasked;
	/** What a start that is nobody's ask was asked with. */
	words?: string;
	/** What a seat pi started again on holds of asking its node. */
	seat?: SeatAgain;
}

/** A seat pi started again on: its seed's words, and its node's word. */
interface SeatAgain {
	/** The words and link its seed holds. */
	readonly text: string;
	/** Where the start read its seed. */
	readonly from: SeedFrom;
	/** Ask its node whether the person asked with that seed. */
	readonly again: () => Promise<PersonAsked | Unasked>;
	/** The asking under way. */
	asking?: Promise<void>;
	/** The ask, where the node said the person asked. */
	ask?: SeatsAsk;
	/** Why it is nobody's, where the node last said so. */
	unasked?: Unasked;
}

function started(session: SessionRef): Started {
	return sessionSlot<Started>("pi:review-started-ask", session, () => ({}));
}

/** Where each ask taken leaves its file. */
function takenDir(): string {
	return join(stateDir("review"), "started-asks");
}

/** Keep `ask` for `session` until its first words arrive. */
export function keepStartedAsk(session: SessionRef, ask: StartedAsk): void {
	started(session).ask = ask;
}

/**
 * Keep `words`, the seed's, beside a cell's ask kept for `session`. A
 * cell's claim names the changes its person typed for there, and the
 * seed's words may ask for more: on 9 December he typed "make sure
 * we do a strong review" in a seat a cell had started, and his line
 * took up what that start was for. A claim that came with the start
 * takes none of that from him: the words name nothing by themselves,
 * and a line he types in the seat's own window still takes them up.
 */
export function keepStartWords(session: SessionRef, words: string): void {
	started(session).words = words;
}

/** Forget what `session` kept of its start, as it becomes another session. */
export function forgetStartedAsk(session: SessionRef): void {
	const kept = started(session);
	delete kept.ask;
	delete kept.unasked;
	delete kept.words;
	delete kept.seat;
}

/**
 * Take the ask `session` was started with, where `text` is the first
 * words its start said and nobody took the ask before: here, or in
 * any process that left its file in `dir`.
 */
export function takeStartedAsk(
	session: SessionRef,
	text: string,
	dir: string = takenDir(),
	now: number = Date.now(),
): StartedAsk | undefined {
	const kept = started(session);
	const ask = kept.ask;
	if (ask === undefined || text !== ask.firstWords) return undefined;
	delete kept.ask;
	try {
		mkdirSync(dir, { recursive: true });
		clearLapsed(dir, now);
		// Made only where none stands: the second to ask finds the first's.
		closeSync(openSync(join(dir, `${ask.at}-${ask.words}`), "wx"));
	} catch (error) {
		// Taken already, or its taking can't be written down: an ask that
		// can't be held to once is no ask.
		kept.unasked =
			(error as NodeJS.ErrnoException).code === "EEXIST"
				? "taken"
				: "unwritten";
		// Their words stay, for a line they type here to take up. A
		// cell's stay only where they were kept beside its ask.
		if (ask.typed === undefined) kept.words = ask.text;
		return undefined;
	}
	return ask;
}

/** A taken ask's file: the millisecond it was asked at, and its hash. */
const TAKEN = /^(\d{1,16})-[0-9a-f]{64}$/u;

/**
 * Remove from `dir` the file of each ask past standing at `now`, which
 * no node's word could bring back: one asked more than
 * {@link STARTED_ASK_FOR_MS} before, by any clock taken here. One that
 * won't go is left for the next taking.
 */
function clearLapsed(dir: string, now: number): void {
	const since = now - STARTED_ASK_FOR_MS - CLOCKS_APART_MS;
	for (const name of readdirSync(dir)) {
		const at = TAKEN.exec(name)?.[1];
		if (at === undefined || Number(at) > since) continue;
		try {
			unlinkSync(join(dir, name));
		} catch {
			// Gone already, or not this process's to remove.
		}
	}
}

/**
 * Note that `session` was started with `words`, which are nobody's
 * ask: kept so a line the person types there can take them up
 * ({@link startWords}).
 */
export function noteStartUnasked(
	session: SessionRef,
	why: Unasked = "node",
	words?: string,
): void {
	const kept = started(session);
	kept.unasked = why;
	if (words === undefined) delete kept.words;
	else kept.words = words;
}

/**
 * What `session` was started with, where that is nobody's ask. Whoever
 * started pi wrote it, so by itself it asks for nothing: it is what a
 * line the person types in the session's window speaks of when that
 * line names nothing.
 */
export function startWords(session: SessionRef): string | undefined {
	return started(session).words;
}

/** Why `session`'s start is nobody's ask, where that was noted. */
export function startUnasked(session: SessionRef): Unasked | undefined {
	return started(session).unasked;
}

/**
 * The person's ask of the start whose seed is `raw`, as the node of
 * this machine says it through the worker socket `env` names: one it
 * says the person asked, with the hash of this very seed, no older
 * than {@link STARTED_ASK_FOR_MS}. Anywhere else, why it is nobody's.
 */
export async function startAskedByPerson(
	raw: string | undefined,
	env: NodeJS.ProcessEnv,
	now: number = Date.now(),
	ask: (socket: string) => Promise<PersonAsked | undefined> = personAskedStart,
): Promise<PersonAsked | Unasked> {
	const socket = workerSocket(env);
	const hash = seedAskHash(raw);
	if (socket === undefined || hash === undefined) return "node";
	let asked: PersonAsked | undefined;
	try {
		asked = await ask(socket);
	} catch {
		// A node that can't be asked says nothing: the words are nobody's.
		return "node";
	}
	if (asked === undefined) return "node";
	if (asked.words !== hash) return "other";
	const since = now - STARTED_ASK_FOR_MS;
	if (asked.at <= since || asked.at > now + CLOCKS_APART_MS) return "lapsed";
	if (typedApart(asked)) return "lapsed";
	return asked;
}

/**
 * Whether the line a cell says the person typed stands too far from
 * the start the cell then asked to be what began it: typed a day or
 * more before the node counted the start, or after it by more than
 * two clocks may differ. The cell's clock said the one and a node's
 * the other. Never so of a start no cell's word came with.
 */
function typedApart(asked: PersonAsked): boolean {
	const typed = asked.typed;
	return (
		typed !== undefined &&
		(typed.at <= asked.at - STARTED_ASK_FOR_MS ||
			typed.at > asked.at + CLOCKS_APART_MS)
	);
}

/**
 * The person's ask of the start whose seed is `raw`, for a seat pi
 * has started again on: as {@link startAskedByPerson} says it, with
 * no age that ends it. A seat's ask stands for the seat's life, so
 * only a node that says otherwise ends it, or none. A time further
 * ahead than two clocks drift is no ask, as at a first start.
 */
export async function seatAskedByPerson(
	raw: string | undefined,
	env: NodeJS.ProcessEnv,
	now: number = Date.now(),
	ask: (socket: string) => Promise<PersonAsked | undefined> = personAskedStart,
): Promise<PersonAsked | Unasked> {
	const socket = workerSocket(env);
	const hash = seedAskHash(raw);
	if (socket === undefined || hash === undefined) return "node";
	let asked: PersonAsked | undefined;
	try {
		asked = await ask(socket);
	} catch {
		// A node that can't be asked says nothing: the ask is nobody's.
		return "node";
	}
	if (asked === undefined) return "node";
	if (asked.words !== hash) return "other";
	if (asked.at > now + CLOCKS_APART_MS) return "lapsed";
	if (typedApart(asked)) return "lapsed";
	return asked;
}

/**
 * How long a pi its command line started with words waits on its node
 * to say whose they are. Short beside what a seeded start waits: every
 * pi a worker's lane starts with words asks, and most are no person's.
 */
export const TYPED_START_WITHIN_MS = 3_000;

/** Why a cell's ask a node spoke of was not kept, as the log says it. */
const TYPED_NOT_KEPT = {
	other: "of other words than this pi was handed",
	lapsed: "a day or more ago, or at times that can't both be so",
} as const;

/**
 * Keep, for a pi its command line started with the words `first` and
 * no seed, the ask a cell handed on with its start: a lane a session's
 * own sprout began is handed no seed, only words, so its node says
 * whose ask it was of those words as pi was handed them, one line feed
 * after. Kept only where the node says a cell asked it for a line the
 * person typed there ({@link TypedBy}), within the same day and clocks
 * as a seeded start's. A start with no such word keeps nothing, and
 * its words stay whoever started pi's. Where the node did speak of a
 * cell's ask and it is not kept, or the node couldn't be asked, why
 * is noted for the refusal that follows and said once in the log, or
 * a seat that waits could not be told from one nobody asked.
 */
export async function keepTypedStart(
	session: SessionRef,
	first: string | undefined,
	env: NodeJS.ProcessEnv,
	now: number = Date.now(),
	ask: (socket: string) => Promise<PersonAsked | undefined> = (socket) =>
		personAskedStart(socket, TYPED_START_WITHIN_MS),
): Promise<void> {
	const socket = workerSocket(env);
	if (socket === undefined || first === undefined || first === "") return;
	let asked: PersonAsked | undefined;
	try {
		asked = await ask(socket);
	} catch {
		// A node that can't be asked says nothing: the words are nobody's.
		noteStartUnasked(session, "node");
		return;
	}
	// A start with no seed is no road a person's own ask comes by: a
	// node that relays one hands the session its seed.
	if (asked?.typed === undefined) return;
	const missed = (why: "other" | "lapsed"): void => {
		noteStartUnasked(session, why);
		process.stderr.write(
			`[review] a start's node says a cell asked it for a line its person typed, but ${TYPED_NOT_KEPT[why]}, so its words are taken as nobody's ask\n`,
		);
	};
	const handed = createHash("sha256")
		.update(`${first}\n`, "utf8")
		.digest("hex");
	if (asked.words !== handed) return missed("other");
	const since = now - STARTED_ASK_FOR_MS;
	if (asked.at <= since || asked.at > now + CLOCKS_APART_MS) {
		return missed("lapsed");
	}
	if (typedApart(asked)) return missed("lapsed");
	keepStartedAsk(session, {
		text: first,
		at: asked.at,
		from: asked.from,
		words: asked.words,
		firstWords: first,
		typed: asked.typed,
	});
}

/**
 * Where a start made again read its seed: `handed` it as it started,
 * or from its own `log`, which whoever writes that log chose.
 */
export type SeedFrom = "handed" | "log";

/** The ask a seat that started again was started with. */
export interface SeatsAsk {
	/** The words and link its seed holds. */
	readonly text: string;
	/** When the person asked, by the clock of the node that counted it. */
	readonly at: number;
	/** The machine whose node said the person asked. */
	readonly from: string;
	/** The hash the node said, which names the ask. */
	readonly words: string;
	/** Set where a cell asked the start for a line it says they typed. */
	readonly typed?: TypedBy;
}

/**
 * Ask whether the person asked the start of `session`, a seat pi has
 * started again on with the seed `raw`, and keep what `asked` says:
 * the seed's words as their ask where its node says they asked with
 * this very seed ({@link seatsAsk}), and otherwise why they are
 * nobody's. A seed the start was `handed` then leaves its words for a
 * line typed there to take up, as a first start keeps them; one read
 * from the session's `log` leaves none, since whoever writes that log
 * would choose them. The ask a seat took is in no process once pi
 * stops, and its own log can't say it for the same reason. A start
 * of the hold is handed the seed again or reads the one its log
 * kept, and the node's hash binds its words, so a seat takes its ask
 * up from those two, one that took it before this was kept anywhere
 * included. A seed that asks for nothing asks no node. Resolves once
 * the node has said, and never rejects.
 */
export function askSeatsNode(
	session: SessionRef,
	raw: string | undefined,
	asked: (raw: string) => Promise<PersonAsked | Unasked> = (seed) =>
		seatAskedByPerson(seed, process.env),
	from: SeedFrom = "handed",
): Promise<void> {
	const text = seedAskText(raw);
	if (raw === undefined || text === undefined) return Promise.resolve();
	const kept = started(session);
	const seat: SeatAgain = { text, from, again: () => asked(raw) };
	kept.seat = seat;
	return askAgain(kept, seat);
}

/** Ask `seat`'s node, and keep in `kept` what it says. */
function askAgain(kept: Started, seat: SeatAgain): Promise<void> {
	const asking = (async () => {
		let said: PersonAsked | Unasked;
		try {
			said = await seat.again();
		} catch {
			// A node that can't be asked says nothing of who asked.
			said = "node";
		}
		// The session became another while its node was asked.
		if (kept.seat !== seat) return;
		delete seat.asking;
		if (typeof said === "string") {
			delete seat.ask;
			seat.unasked = said;
			kept.unasked = said;
			// Words its own log gave are whoever wrote that log's to
			// choose, so a line typed there takes up none of them.
			if (seat.from === "handed") kept.words = seat.text;
			else delete kept.words;
			return;
		}
		delete seat.unasked;
		seat.ask = { text: seat.text, ...said };
		delete kept.unasked;
		delete kept.words;
	})();
	seat.asking = asking;
	return asking;
}

/**
 * The ask `session`'s seat was started with, where pi started again
 * on it and its node has said the person asked with its seed. Nothing
 * while the node is asked, where it said otherwise, or where no start
 * asked its node of a seed for this session again.
 */
export function seatsAsk(session: SessionRef): SeatsAsk | undefined {
	return started(session).seat?.ask;
}

/**
 * Wait, `most` milliseconds at most, for `session`'s node to say
 * whether the person asked its seat's start. A node that couldn't be
 * asked, or said none, is asked again first: a seat starts when its
 * machine is busiest, and one answer missed then would hold every
 * remark of the seat's for good. One that said the person asked with
 * other words, or at no time an ask stands from, has said.
 */
export async function seatsAskSettled(
	session: SessionRef,
	most = 10_000,
): Promise<void> {
	const kept = started(session);
	const seat = kept.seat;
	if (seat === undefined) return;
	if (seat.asking === undefined && seat.unasked === "node") {
		void askAgain(kept, seat);
	}
	if (seat.asking === undefined) return;
	let over: ReturnType<typeof setTimeout> | undefined;
	const waited = new Promise<void>((resolve) => {
		over = setTimeout(resolve, most);
	});
	await Promise.race([seat.asking, waited]);
	clearTimeout(over);
}
