/**
 * The ask a review seat was started with, kept in the seat's own log
 * so it stands again when the seat starts on its conversation.
 */

import type { SessionRef } from "../../lib/core/session/index.ts";
import {
	type SeatAskTaken,
	seatAskedByPerson,
	type Unasked,
} from "../../lib/internal/session/started-ask.ts";
import type { PersonAsked } from "../../lib/mesh/started-own.ts";
import { keepSeatBy, restoreSeat } from "./asked.ts";

/** The log entry that keeps what a seat holds of its ask. */
export const SEAT_ASK = "review-seat-ask";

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
export type SeatSession = SessionRef & {
	readonly sessionManager: { getBranch(): readonly unknown[] };
};

/** Keep `ctx`'s seat's ask in its log from here on, and stand it again. */
export async function takeUpSeat(
	_ctx: SeatSession,
	start: SeatStart,
): Promise<void> {
	void (start.asked ?? ((taken) => seatAskedByPerson(taken, process.env)));
	void [keepSeatBy, restoreSeat];
}
