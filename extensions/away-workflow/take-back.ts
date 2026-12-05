/**
 * Taking back a held call: a session that no longer wants a call a
 * gate held for the person says so by its number, and it stops waiting
 * on them. A hold otherwise stands until they are back, which on a
 * cloud room nobody is.
 */

import { onRoom } from "../../lib/internal/away/room.ts";
import { heldCalls, takeBackHeld } from "../../lib/internal/away/state.ts";
import { TAKE_BACK_ALONE, takenBackSaid } from "./messages.ts";

/**
 * The held call a `withdraw` names, or nothing: only a whole number
 * from 1 names one. A model that fills every field sends 0 or null
 * beside a goal, and means the goal.
 */
function numbered(withdraw: unknown): number | undefined {
	return typeof withdraw === "number" &&
		Number.isInteger(withdraw) &&
		withdraw >= 1
		? withdraw
		: undefined;
}

/**
 * What the model is told when its call takes a held call back, or
 * nothing when it asks no take-back. One asked beside a goal or a
 * return does neither and says so, since which was meant can't be told.
 */
export function takeBackAsked(params: {
	readonly withdraw?: unknown;
	readonly goal?: unknown;
	readonly back?: unknown;
}): string | undefined {
	const id = numbered(params.withdraw);
	if (id === undefined) return undefined;
	if (params.goal !== undefined || params.back === true) return TAKE_BACK_ALONE;
	return takenBackSaid(id, takeBackHeld(id), heldCalls(), onRoom());
}

/** What a take-back's call row says, or nothing for any other call. */
export function takeBackSubject(withdraw: unknown): string | undefined {
	const id = numbered(withdraw);
	return id === undefined ? undefined : `take back #${id}`;
}
