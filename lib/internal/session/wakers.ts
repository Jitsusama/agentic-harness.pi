/**
 * What will wake a session when what it waits on happens, asked over
 * pi's bus so the asker imports none of the extensions that know.
 *
 * A session that ends a run blocked rests until something gives it a
 * turn: a background job's report, the answer to a question it asked, a
 * hold it waits on ending, the person settling a Needs You item it
 * filed. Away mode asks before letting such a run rest, since a run
 * with none of these out sits until somebody happens by: from 8 to 10
 * November 20 did so for half an hour or more, 124 hours in all. Each
 * extension that keeps one of these adds a phrase for each it holds,
 * before `emit` returns.
 */

/**
 * The log entry away mode leaves when a resting run has nothing to wake
 * it, sent back or resting, for the learning sensor to count: its data
 * is an {@link Unwoken}.
 */
export const UNWOKEN_ENTRY = "away-blocked-unwoken";

/** What {@link UNWOKEN_ENTRY} records. */
export interface Unwoken {
	/** The run's `Blocked:` or `Waiting:` line. */
	readonly line: string;
	/** Whether it was sent back, rather than left to rest. */
	readonly sentBack: boolean;
}

/** Asked on the bus; the payload is a {@link WakersAsk}. */
export const WAKERS_ASK = "session:wakers-ask:v1";

/** What {@link WAKERS_ASK} carries. */
export interface WakersAsk {
	/** The session asking about itself. */
	readonly session: string;
	/** What will wake it, each in a phrase, added to by whoever holds one. */
	readonly wakers: string[];
	/**
	 * What its run's Blocked: or Waiting: line says, after the label, so a
	 * peer it names, whose word wakes it, counts as a waker.
	 */
	readonly line?: string;
}

/** Whether a payload is a {@link WakersAsk}. */
export function isWakersAsk(data: unknown): data is WakersAsk {
	return (
		typeof data === "object" &&
		data !== null &&
		"session" in data &&
		typeof data.session === "string" &&
		"wakers" in data &&
		Array.isArray(data.wakers) &&
		(!("line" in data) ||
			data.line === undefined ||
			typeof data.line === "string")
	);
}

/** The part of pi's bus asking needs. */
interface Bus {
	emit(channel: string, data: unknown): void;
}

/**
 * Ask the bus what will wake `session`, with what the asker knows first
 * and the line its run rests on, if any.
 */
export function askWakers(
	bus: Bus,
	session: string,
	known: readonly string[] = [],
	line?: string,
): string[] {
	const ask: WakersAsk = {
		session,
		wakers: [...known],
		...(line === undefined ? {} : { line }),
	};
	bus.emit(WAKERS_ASK, ask);
	return ask.wakers;
}
