/**
 * Taking back a held call: a session that no longer wants a call a
 * gate held for the person says so by its number, and it stops waiting
 * on them. A hold otherwise stands until they are back, which on a
 * cloud room nobody is.
 */

import { onRoom } from "../../lib/internal/away/room.ts";
import { heldCalls, takeBackHeld } from "../../lib/internal/away/state.ts";
import { takenBackSaid } from "./messages.ts";

/** Take back the held call numbered `id`, answering what the model is told. */
export function takeBack(id: number): string {
	return takenBackSaid(id, takeBackHeld(id), heldCalls(), onRoom());
}
