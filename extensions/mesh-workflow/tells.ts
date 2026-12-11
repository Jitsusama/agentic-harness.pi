/**
 * What the mesh tells a session's orchestrator by itself, with no model
 * involved: that a quest or document it runs was concluded or retired,
 * or that the session is on no model and so can't answer.
 *
 * An orchestrator learned a plan was done only when the session that
 * did it remembered to say so, and the summaries it kept for Joel fell
 * behind. The quest workflow says each ending on pi's bus
 * (lib/internal/quest/fields/concluded.ts); this sends it on, one line, to the
 * orchestrator's home group, as an fyi.
 *
 * Where the quest carries no mark, the one told is its hub from use
 * (tools/above.ts), the cell above it its own talk has chosen, so a
 * quest needs no orchestration for its endings to be heard.
 */

import type { ConcludedEvent } from "../../lib/internal/quest/fields/concluded.ts";
import type { LineNotice } from "../../lib/internal/session/line-notice.ts";
import type { NoModelEvent } from "../../lib/internal/session/no-model.ts";
import { isAddress, sessionAddress } from "../../lib/mesh/address.ts";
import { homeOf } from "../../lib/mesh/group.ts";
import type { Message } from "../../lib/mesh/message.ts";
import { senderIdentity } from "../../lib/mesh/message.ts";
import { oneLine } from "../../lib/mesh/one-line.ts";
import type { Peer } from "../../lib/mesh/peer.ts";
import type { Presence } from "../../lib/mesh/presence.ts";
import type { OrderedCarry } from "../../lib/mesh/steer-who.ts";
import { stoppedBy } from "../../lib/mesh/stop.ts";
import { idNamed } from "../../lib/mesh/thread.ts";
import type { Transport } from "../../lib/mesh/transport.ts";
import { SAID_BY_THE_MESH } from "../../lib/mesh/unanswered.ts";

/** The longest the quest tool's answer is quoted at. */
const SAID_CHARS = 240;

/**
 * Tell `above`, this peer's orchestrator or its hub from use, that
 * something ended, and answer the message sent; nothing, when nobody is
 * above its quest or the one above has stopped this peer, since a stop
 * is absolute.
 */
export function tellOrchestrator(
	peer: Peer | undefined,
	above: string | undefined,
	transport: Transport,
	event: ConcludedEvent,
	everyone: readonly Presence[],
): Message | undefined {
	return told(
		peer,
		above,
		transport,
		everyone,
		"fyi",
		`${event.ids.join(", ") || "its quest"} ${event.how}. ${quoted(event.said)}`,
	);
}

/**
 * Tell `above`, as a finding, that this peer's session is on no model
 * and so answers nothing it is sent, until someone chooses one in its
 * window or starts it again; nothing, as `tellOrchestrator`.
 */
export function tellOnNoModel(
	peer: Peer | undefined,
	above: string | undefined,
	transport: Transport,
	event: NoModelEvent,
	everyone: readonly Presence[],
): Message | undefined {
	const had = event.model
		? ` It ran on ${event.model}, which can't be set back: ${quoted(event.why ?? "unknown")}.`
		: "";
	return told(
		peer,
		above,
		transport,
		everyone,
		"finding",
		`this session is on no model, so it answers nothing.${had} It needs a model chosen with /model in its window, or a restart.`,
	);
}

/**
 * Tell the session a review round was owed to that its start failed or
 * went past its promised time, as an fyi answering the question that
 * asked for it; nothing, as `tellOrchestrator`, when this peer isn't
 * made yet or the asker has stopped it.
 *
 * The question is named as its asker wrote it, most often by the eight
 * characters a message shows, so it is looked up as `mesh_send` looks
 * up a `re`. One that names no message, or more than one, is left off
 * rather than sent as an answer to nothing: the fyi still reaches the
 * asker, its text naming the change.
 */
export function tellAsker(
	peer: Peer | undefined,
	transport: Transport,
	notice: LineNotice,
	everyone: readonly Presence[],
): Message | undefined {
	return told(
		peer,
		notice.asker,
		transport,
		everyone,
		"fyi",
		quoted(notice.text),
		notice.question === undefined
			? undefined
			: questionNamed(transport, notice.question),
	);
}

/** An ordered carry, as far as telling whoever ordered it needs. */
export type OrderedBy = Pick<OrderedCarry, "by" | "to" | "itself">;

/**
 * Tell the peer that ordered this session's carry what the carry says
 * as it begins, whole, in the lines the session itself is told, so
 * the words claim nothing of a carry that is refused after;
 * nothing, as `tellOrchestrator`. Nothing too for a carry no peer
 * ordered: one the session asked of itself, one a machine's node
 * chose, or one whose `by` is no peer's address.
 */
export function tellOrderer(
	peer: Peer | undefined,
	transport: Transport,
	ordered: OrderedBy,
	said: string,
	everyone: readonly Presence[],
): Message | undefined {
	if (!peer || ordered.itself) return undefined;
	const own = sessionAddress(peer.session);
	const by = ordered.by.toUpperCase();
	// A node's own name has no address's shape, so it is told nothing.
	if (by === own || !isAddress(by)) return undefined;
	return told(
		peer,
		by,
		transport,
		everyone,
		"fyi",
		`${own}, whose carry to ${oneLine(ordered.to)} you ordered, is told this as its carry begins:\n${said}`,
	);
}

/**
 * The message a question was named by: looked for among the last
 * hours' first, and in the whole week only when not found there.
 */
function questionNamed(
	transport: Transport,
	written: string,
): string | undefined {
	return (
		idNamed(written, transport.recentIds()) ?? idNamed(written, transport.ids())
	);
}

function told(
	peer: Peer | undefined,
	orchestrator: string | undefined,
	transport: Transport,
	everyone: readonly Presence[],
	intent: "fyi" | "finding",
	said: string,
	re?: string,
): Message | undefined {
	if (!peer || !orchestrator) return undefined;
	const stopped = stoppedBy(peer, everyone).some(({ stopper }) =>
		stopper.addresses.includes(orchestrator),
	);
	if (stopped) return undefined;
	return transport.send({
		from: peer.signature,
		to: [homeOf(orchestrator)],
		intent,
		text: `${peer.signature}${SAID_BY_THE_MESH}${said}`,
		...(re === undefined ? {} : { re }),
		...senderIdentity(),
	});
}

function quoted(said: string): string {
	const line = said.replace(/\s+/g, " ").trim();
	return line.length <= SAID_CHARS
		? line
		: `${line.slice(0, SAID_CHARS - 1).trimEnd()}\u2026`;
}
