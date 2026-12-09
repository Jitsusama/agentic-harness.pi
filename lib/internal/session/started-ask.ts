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
 * An ask taken is its taker's alone: a pi that starts with the same
 * seed again finds the file and takes nothing, and its refusal says
 * the ask was taken before. The session that took it keeps it in its
 * own log, and a pi that starts on that conversation asks the node
 * whether the very ask it took still stands
 * ({@link seatAskedByPerson}). Why a start's words are nobody's is
 * kept for that refusal
 * ({@link Unasked}), so a review left waiting says what holds it, and
 * the words themselves for a line the person then types there to
 * take up ({@link startWords}): those of a start nobody vouched for,
 * and those of an ask of theirs that was taken before.
 */

import {
	closeSync,
	mkdirSync,
	openSync,
	readdirSync,
	unlinkSync,
} from "node:fs";
import { join } from "node:path";
import { type SessionRef, sessionSlot } from "../../core/session/index.ts";
import { type PersonAsked, personAskedStart } from "../../mesh/started-own.ts";
import { workerSocket } from "../../mesh/worker-socket.ts";
import { stateDir } from "../paths.ts";
import { seedAskHash } from "../quest/sessions/sprout-seed.ts";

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

/** Forget what `session` kept of its start, as it becomes another session. */
export function forgetStartedAsk(session: SessionRef): void {
	const kept = started(session);
	delete kept.ask;
	delete kept.unasked;
	delete kept.words;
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
		// Their words stay, for a line they type here to take up.
		kept.words = ask.text;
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
	return asked;
}

/** What names an ask a seat took: when it was asked, and its hash. */
export interface SeatAskTaken {
	readonly at: number;
	readonly words: string;
}

/**
 * Whether the node of this machine still says the person asked the
 * start of the hold this process runs in with the very ask `taken`
 * names: the same hash, asked at the same time. A seat that starts
 * again on its own conversation asks this, having no seed to hash and
 * no first words to take an ask by, and its ask stands for the seat's
 * life, so no age ends it: only a node that says otherwise, or none.
 * A time further ahead than two clocks drift is no ask, as at a start.
 */
export async function seatAskedByPerson(
	taken: SeatAskTaken,
	env: NodeJS.ProcessEnv,
	now: number = Date.now(),
	ask: (socket: string) => Promise<PersonAsked | undefined> = personAskedStart,
): Promise<PersonAsked | Unasked> {
	const socket = workerSocket(env);
	if (socket === undefined) return "node";
	let asked: PersonAsked | undefined;
	try {
		asked = await ask(socket);
	} catch {
		// A node that can't be asked says nothing: the ask is nobody's.
		return "node";
	}
	if (asked === undefined) return "node";
	if (asked.words !== taken.words || asked.at !== taken.at) return "other";
	if (asked.at > now + CLOCKS_APART_MS) return "lapsed";
	return asked;
}
