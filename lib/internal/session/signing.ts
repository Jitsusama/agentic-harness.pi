/**
 * The address a session signs with on the mesh, asked over pi's bus so
 * the asker imports none of the extension that knows.
 *
 * A session with a quest loaded signs with its quest's address unless
 * another live session holds it, and then with its own
 * (lib/mesh/address.ts). Only the mesh knows which. A spawn asks
 * before it tells its machine's node which cell asked for a start
 * (mycelium #1157): the map draws one cell for each session under the
 * address it signs with, and a made line runs from the cell named, so
 * a second lane said as its quest would hang its makings from the lane
 * that holds the quest's address and made none of them (EBA482F1,
 * 5109f216). The mesh says the address before `emit` returns.
 */

/** Asked on the bus; the payload is a {@link SigningAsk}. */
export const SIGNING_ASK = "session:signing-ask:v1";

/** What {@link SIGNING_ASK} carries. */
export interface SigningAsk {
	/** The session asking about itself. */
	readonly session: string;
	/** The address it signs with, said by whoever keeps its peer. */
	signs?: string;
}

/** Whether a payload is a {@link SigningAsk}. */
export function isSigningAsk(data: unknown): data is SigningAsk {
	return (
		typeof data === "object" &&
		data !== null &&
		"session" in data &&
		typeof data.session === "string"
	);
}

/** The part of pi's bus asking needs. */
interface Bus {
	emit(channel: string, data: unknown): void;
}

/**
 * Ask the bus what `session` signs with; nothing where no mesh keeps a
 * peer for it, or the bus can't be said on.
 */
export function askSigning(
	bus: Bus | undefined,
	session: string,
): string | undefined {
	const ask: SigningAsk = { session };
	try {
		bus?.emit(SIGNING_ASK, ask);
	} catch {
		// A bus nobody can say on, after a reload: nothing can answer.
	}
	return typeof ask.signs === "string" && ask.signs !== ""
		? ask.signs
		: undefined;
}
