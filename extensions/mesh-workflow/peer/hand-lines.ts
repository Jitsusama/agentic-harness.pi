/**
 * A room's session saying what its hands laid for it to say
 * (lib/mesh/hand-lines.ts): as the folder changes, and once as the
 * session starts, for a line laid before anything watched.
 */

import {
	HAND_LINE_SAID,
	type HandLine,
	takeLines,
} from "../../../lib/mesh/hand-lines.ts";
import {
	type Draft,
	type Message,
	senderIdentity,
} from "../../../lib/mesh/message.ts";
import type { Peer } from "../../../lib/mesh/peer.ts";
import { watchHands } from "../../../lib/mesh/worker-held-leases.ts";

/** What saying a hand's lines needs of the session. */
export interface HandLinesSurroundings {
	/** The folder its hands lay their lines in. */
	readonly dir: string;
	readonly peer: () => Pick<Peer, "session" | "signature"> | undefined;
	/** Send on the session's own connection. */
	readonly send: (draft: Draft) => Message;
	/** Note a message as this session's own, so it is never delivered to it. */
	readonly sent: (message: Message) => void;
	/** Leave an entry in the session's log. */
	readonly log: (type: string, data: unknown) => void;
}

/**
 * How a session says its hands' lines: `say` takes what is laid and
 * sends each as news in the session's own name, leaving in its log
 * which hand it spoke for; `watch` says as the folder changes and
 * answers how to stop. Neither throws: a line that can't be taken or
 * sent is news lost, never a turn's failure or the process's end.
 */
export function handLinesSaid(at: HandLinesSurroundings) {
	const say = (): void => {
		const peer = at.peer();
		if (!peer) return;
		let lines: readonly HandLine[];
		try {
			lines = takeLines(at.dir, peer.session);
		} catch {
			// The folder is every lane's: whatever lies there ends nothing.
			return;
		}
		for (const line of lines) {
			try {
				const said = at.send({
					from: peer.signature,
					to: [line.to],
					intent: "fyi",
					text: line.text,
					...senderIdentity(),
				});
				at.sent(said);
				at.log(HAND_LINE_SAID, {
					hand: line.hand,
					to: line.to,
					message: said.id,
				});
			} catch {
				// A line the node won't take is lost; the next is still said.
			}
		}
	};
	return {
		say,
		watch: () => watchHands(at.dir, say, () => at.peer()?.session),
	};
}
