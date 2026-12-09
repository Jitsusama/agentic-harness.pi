/**
 * Whether this session is its person's own window right now, judged
 * from its window, its machine, its log and its roles each time it is
 * asked, and said in its presence for a sender to read
 * (lib/mesh/own-window.ts holds the rule and why).
 */

import { hosted } from "../../../lib/core/session/host.ts";
import { onRoom } from "../../../lib/internal/away/room.ts";
import {
	isOwnWindow,
	opensWithStartWords,
} from "../../../lib/mesh/own-window.ts";
import type { MeshState } from "./mesh.ts";

/**
 * Whether this session is its person's own window, its presence told
 * where that changed. The log is read only where everything else says
 * so, and only as far as the first words a start or a person said. A
 * context gone stale leaves what was last said standing.
 */
export function ownWindowNow(m: MeshState): boolean {
	const peer = m.peer;
	const ctx = m.ctx;
	if (!peer || !ctx) return false;
	const seat = {
		window: ctx.hasUI === true && hosted() === undefined,
		room: onRoom(m.env),
		driven: peer.driven,
		asked: peer.orchestrates !== undefined || peer.stewards !== undefined,
	};
	let own = isOwnWindow({ ...seat, started: false });
	if (own) {
		try {
			own = !opensWithStartWords(ctx.sessionManager.getBranch?.() ?? []);
		} catch {
			return peer.ownWindow;
		}
	}
	peer.setOwnWindow(own);
	return own;
}
