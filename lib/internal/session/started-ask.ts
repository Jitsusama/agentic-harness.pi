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

import type { SessionRef } from "../../core/session/index.ts";
import type { PersonAsked } from "../../mesh/started-own.ts";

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

/** Keep `ask` for `session` until its first words arrive. */
export function keepStartedAsk(_session: SessionRef, _ask: StartedAsk): void {}

/**
 * Take the ask `session` was started with, where `text` is the first
 * words its start said and nobody took the ask before: here, or in
 * any process that left its file in `dir`.
 */
export function takeStartedAsk(
	_session: SessionRef,
	_text: string,
	_dir?: string,
): StartedAsk | undefined {
	return undefined;
}

/** Note that `session` was started with words its node calls nobody's. */
export function noteStartUnasked(_session: SessionRef): void {}

/** Whether `session` was started with words its node calls nobody's. */
export function startWasUnasked(_session: SessionRef): boolean {
	return false;
}

/**
 * The person's ask of the start whose seed is `raw`, as the node of
 * this machine says it through the worker socket `env` names: one it
 * says the person asked, with the hash of this very seed, no older
 * than {@link STARTED_ASK_FOR_MS}. Nothing anywhere else.
 */
export async function startAskedByPerson(
	_raw: string | undefined,
	_env: NodeJS.ProcessEnv,
	_now: number = Date.now(),
	_ask?: (socket: string) => Promise<PersonAsked | undefined>,
): Promise<PersonAsked | undefined> {
	return undefined;
}
