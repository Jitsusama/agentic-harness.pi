/**
 * The ask a review seat was started with, kept in the seat's own log
 * so it stands again when the seat starts on its conversation.
 *
 * A seat started on the person's ask for a review holds that ask for
 * its life (asked.ts): for its review, and for each reply and
 * follow-up on the change the ask is of. What it held lived in one
 * process, so a seat whose machine started pi again had lost it, and
 * wrote its words for a line typed in a window the person, who asked
 * on another machine, never opens (Joel, 9 December).
 *
 * So each time what the seat holds of its ask changes, its log keeps
 * it under {@link SEAT_ASK} with the session that took it, and a pi
 * that starts on that session's own conversation takes the newest up
 * again. The log alone gives nothing: it says which ask this
 * conversation took, and the ask stands only where the node of the
 * hold this process runs in still says the person asked that very
 * one, the same hash at the same time (`seatAskedByPerson`). A fork
 * is another session, so takes up nothing; a session with no worker
 * socket has no node to say so; and what the person said to stop, or
 * said not to review, is kept with it, so a start after undoes neither.
 *
 * A machine that keeps a session's files where another account can
 * write them keeps this log there too. One that writes such an entry
 * into a session of the same hold gives it the ask that hold was
 * started with, of the change it names, and nothing wider.
 */

import { reportGuard } from "../../lib/guardian/report.ts";
import { isRecord } from "../../lib/internal/record.ts";
import {
	type SeatAskTaken,
	seatAskedByPerson,
	type Unasked,
} from "../../lib/internal/session/started-ask.ts";
import type { PersonAsked } from "../../lib/mesh/started-own.ts";
import {
	hasPersonsWindow,
	keepSeatBy,
	restoreSeat,
	type SeatHeld,
} from "./asked.ts";

/** The log entry that keeps what a seat holds of its ask. */
export const SEAT_ASK = "review-seat-ask";

/** The most of an ask's words said back in one line. */
const LINE_MOST = 200;

/** The most changes one entry is read to name, in either list. */
const KEYS_MOST = 200;

/** A hash as a node says one. */
const HASH = /^[0-9a-f]{64}$/u;

/** How a seat's start is told its log and its node. */
export interface SeatStart {
	/** Write an entry to the session's log. */
	readonly write: (customType: string, data: unknown) => void;
	/** Whether pi has just started on the session's own conversation. */
	readonly restore: boolean;
	/** Whether its node still says the person asked with the ask taken. */
	readonly asked?: (taken: SeatAskTaken) => Promise<PersonAsked | Unasked>;
}

/** A session as a seat's start reads it: which it is, and its log. */
export interface SeatSession {
	readonly sessionManager: {
		getSessionId(): string;
		getBranch(): readonly unknown[];
	};
}

/**
 * Keep in `ctx`'s log, from here on, what its seat holds of the ask
 * it was started with; and where pi has just started on the session's
 * own conversation, take up again the ask its log last kept, where
 * its node still says the person asked it.
 */
export async function takeUpSeat(
	ctx: SeatSession,
	start: SeatStart,
): Promise<void> {
	const session = ctx.sessionManager.getSessionId();
	keepSeatBy(ctx, (held) => start.write(SEAT_ASK, { session, ...held }));
	if (!start.restore) return;
	const kept = seatKeptIn(ctx.sessionManager.getBranch(), session);
	if (kept === undefined || kept.stopped) return;
	const asked =
		start.asked ??
		((taken: SeatAskTaken) => seatAskedByPerson(taken, process.env));
	const said = await asked({ at: kept.at, words: kept.words });
	if (typeof said === "string") return;
	restoreSeat(ctx, { ...kept, from: said.from });
}

/** The strings of `value`, or nothing where it is no short list of them. */
function keysIn(value: unknown): string[] | undefined {
	if (!Array.isArray(value) || value.length > KEYS_MOST) return undefined;
	return value.every((one) => typeof one === "string") ? value : undefined;
}

/**
 * What the newest {@link SEAT_ASK} entry among `entries` keeps, where
 * `session` is the one that took it and it reads whole. An entry of
 * another session's, as a fork carries, or one out of shape is none:
 * no older entry is read in its place, since the newest is what stands.
 */
function seatKeptIn(
	entries: readonly unknown[],
	session: string,
): SeatHeld | undefined {
	const newest = entries
		.filter(
			(entry) =>
				isRecord(entry) &&
				entry.type === "custom" &&
				entry.customType === SEAT_ASK,
		)
		.at(-1);
	const data = isRecord(newest) ? newest.data : undefined;
	if (!isRecord(data) || data.session !== session) return undefined;
	const { text, at, from, words, reaches, stopped } = data;
	const read = keysIn(data.read);
	const declined = keysIn(data.declined);
	if (
		typeof text !== "string" ||
		typeof at !== "number" ||
		!Number.isSafeInteger(at) ||
		typeof from !== "string" ||
		typeof words !== "string" ||
		!HASH.test(words) ||
		typeof reaches !== "boolean" ||
		typeof stopped !== "boolean" ||
		read === undefined ||
		declined === undefined
	) {
		return undefined;
	}
	return { text, at, from, words, read, declined, reaches, stopped };
}

/**
 * Tell the person, where a window here is theirs, that `what` goes
 * ahead on the ask `seat` was started with, and count it under
 * `guard` as let through, with whose word that ask is.
 */
export function toldOfSeat(
	ctx: Parameters<typeof hasPersonsWindow>[0],
	guard: string,
	what: string,
	seat: { readonly text: string; readonly from: string },
): void {
	if (hasPersonsWindow(ctx)) {
		ctx.ui.notify(
			`Going ahead with ${what} on the ask this session was started with: "${seat.text.slice(0, LINE_MOST)}"`,
			"info",
		);
	}
	reportGuard({
		guard,
		kind: "waved",
		title: `${what} on the ask the person started this session with, by ${seat.from}'s node's reading of who asked its start`,
		body: seat.text,
	});
}
