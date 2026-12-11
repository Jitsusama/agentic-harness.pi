/**
 * How what a carry says reaches who it is said to: the session, in
 * its own conversation before that is carried, and the peer that
 * ordered the carry, in one message sent in the session's name.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { type OrderedBy, tellOrderer } from "../tells.ts";
import type { MeshState } from "./mesh.ts";

/** What a note a carry writes into its conversation is typed as. */
const CARRY_NOTE = "mesh-carry-note";

/** Writes a carry's note where `pi` talks: idle, pi logs it at once. */
export const carryNoteBy =
	(pi: Pick<ExtensionAPI, "sendMessage">) =>
	(text: string): void =>
		pi.sendMessage(
			{ customType: CARRY_NOTE, content: text, display: true },
			{ triggerTurn: false },
		);

/** What telling of an ordered carry needs of the session's place on the mesh. */
type Telling = Pick<MeshState, "peer" | "transport" | "presences" | "seen">;

/**
 * Who an ordered carry tells what it says: the session, by `note`,
 * and whoever ordered it, by `orderer`, whose message the session
 * notes as its own so it is never delivered back to it.
 */
export function carryTells(
	pi: Pick<ExtensionAPI, "sendMessage">,
	m: Telling,
	ordered: OrderedBy,
): {
	readonly note: (text: string) => void;
	readonly orderer: (text: string) => void;
} {
	return {
		note: carryNoteBy(pi),
		orderer: (text) => {
			const message = tellOrderer(
				m.peer,
				m.transport,
				ordered,
				text,
				m.presences.all(),
			);
			if (message) m.seen.add(message.id);
		},
	};
}
