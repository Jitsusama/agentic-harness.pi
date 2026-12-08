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
 * when exactly those words arrive, so the ask reaches the run they
 * start and no other.
 *
 * Once, whichever process asks: taking it leaves a file named by the
 * ask's second and hash, and an ask whose file stands is taken by
 * nobody. A session its own shell starts with the same seed runs in
 * the same hold, so its node answers it the same; the file is what
 * keeps the second from posting on the first's ask.
 */

import { closeSync, mkdirSync, openSync } from "node:fs";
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

/** What a session keeps of its start, for its life in this process. */
interface Started {
	ask?: StartedAsk;
	unasked?: true;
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
): StartedAsk | undefined {
	const kept = started(session);
	const ask = kept.ask;
	if (ask === undefined || text !== ask.firstWords) return undefined;
	delete kept.ask;
	try {
		mkdirSync(dir, { recursive: true });
		// Made only where none stands: the second to ask finds the first's.
		closeSync(openSync(join(dir, `${ask.at}-${ask.words}`), "wx"));
	} catch {
		// Taken already, or its taking can't be written down: an ask that
		// can't be held to once is no ask.
		return undefined;
	}
	return ask;
}

/** Note that `session` was started with words its node calls nobody's. */
export function noteStartUnasked(session: SessionRef): void {
	started(session).unasked = true;
}

/** Whether `session` was started with words its node calls nobody's. */
export function startWasUnasked(session: SessionRef): boolean {
	return started(session).unasked === true;
}

/**
 * The person's ask of the start whose seed is `raw`, as the node of
 * this machine says it through the worker socket `env` names: one it
 * says the person asked, with the hash of this very seed, no older
 * than {@link STARTED_ASK_FOR_MS}. Nothing anywhere else.
 */
export async function startAskedByPerson(
	raw: string | undefined,
	env: NodeJS.ProcessEnv,
	now: number = Date.now(),
	ask: (socket: string) => Promise<PersonAsked | undefined> = personAskedStart,
): Promise<PersonAsked | undefined> {
	const socket = workerSocket(env);
	const hash = seedAskHash(raw);
	if (socket === undefined || hash === undefined) return undefined;
	let asked: PersonAsked | undefined;
	try {
		asked = await ask(socket);
	} catch {
		// A node that can't be asked says nothing: the words are nobody's.
		return undefined;
	}
	if (asked === undefined || asked.words !== hash) return undefined;
	const since = now - STARTED_ASK_FOR_MS;
	if (asked.at <= since || asked.at > now + CLOCKS_APART_MS) return undefined;
	return asked;
}
