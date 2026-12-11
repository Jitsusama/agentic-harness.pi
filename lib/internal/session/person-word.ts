/**
 * The person's word, said on the bus by the session they said it in.
 *
 * Whether the person is away or here is a machine's word at their own
 * machine, kept in a file every session there follows. A seat on
 * another machine keeps no such file, so what they say in one held
 * that seat alone, and their own machine never heard it. Said here as
 * a dated state, the mesh keeps the word in the seat's presence, which
 * crosses machines, and the machine they sit at takes it from there.
 *
 * Only what the person said outright is said: that they leave, or
 * that they are back, with a line of theirs or their command behind
 * it. A line typed in a seat is its own return alone and says
 * nothing here, and so does a call the model made by itself.
 */

import type { EventBus } from "@earendil-works/pi-coding-agent";
import { isRecord } from "../record.ts";

/** Said on the bus with the person's word as a seat heard it. */
export const SESSION_PERSON_WORD = "session:person-word:v1";

/**
 * The person's word: which side, and since when. Never what for: a
 * goal is the seat's own, and a word is read on every machine.
 */
export interface PersonWord {
	readonly mark: "away" | "here";
	/** When they said it, as an ISO time. */
	readonly since: string;
}

/** One saying of the word: the session it was said in, and the word. */
export interface PersonWordSaid {
	readonly session: string;
	readonly word: PersonWord;
}

/** Say that the person said `word` in `session`. */
export function sayPersonWord(
	bus: Pick<EventBus, "emit"> | undefined,
	session: string,
	word: PersonWord,
): void {
	const said: PersonWordSaid = { session, word };
	bus?.emit(SESSION_PERSON_WORD, said);
}

/** `data` as a word, or nothing where it names no side or no time. */
function wordFrom(data: unknown): PersonWord | undefined {
	if (!isRecord(data)) return undefined;
	const { mark, since } = data;
	if (mark !== "away" && mark !== "here") return undefined;
	if (typeof since !== "string") return undefined;
	return { mark, since };
}

/** Hear the person's word each time a session says it. Returns a disposer. */
export function onPersonWord(
	bus: Pick<EventBus, "on">,
	listener: (said: PersonWordSaid) => void,
): () => void {
	return bus.on(SESSION_PERSON_WORD, (data) => {
		if (!isRecord(data) || typeof data.session !== "string") return;
		const word = wordFrom(data.word);
		if (word !== undefined) listener({ session: data.session, word });
	});
}
