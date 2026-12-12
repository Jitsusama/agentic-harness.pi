/**
 * A look at a file asks its quest's share.
 *
 * A look that crosses to another machine opens its whole file there
 * only from that machine's copy of the quest whose record keeps the
 * file. On a cloud room a quest reaches the machine that made the
 * room only once the room's node shares it, and a quest made before
 * its room could ask, or made elsewhere, stood unshared: on 12
 * December 2026 Joel pressed two looks whose quests had never been
 * shared, and each opened nothing where he sat.
 *
 * So once a look's file is kept in a quest's record, its session
 * asks this machine's node to share that quest, by the plain command
 * a create asks with, and tells its pointing agent what the node
 * answered: that the machine that made the room takes the quest up,
 * or the node's words where they don't say so, or that the share is
 * not known and what asks again. An ask that failed never reads as a
 * quest unshared, since an earlier ask may have shared it. Off a room
 * nothing is asked and nothing is said.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { Exec } from "../../../lib/core/exec/index.ts";
import { isId, prefixOf } from "../../../lib/internal/quest/creation/id.ts";
import {
	askShare,
	quotedShare,
	SHARE_ASK_MS,
	shareAsker,
	sharesFromHere,
	takenHome,
} from "../../../lib/internal/quest/share-asked.ts";
import type { LookCopy } from "../../../lib/mesh/looks/copy.ts";
import type { Look } from "../../../lib/mesh/looks/looks.ts";
import { raisedBy } from "../look-want.ts";

/** Who to ask where asking again answers the same, after its article. */
const NEED =
	' send to need about the quest share (mesh_send to: need, about: "quest share") finds who holds it.';

/** How a look's share is asked, each left out for the real thing. */
export interface SharingLook {
	/** Runs the command: mycelium, bounded, unless a test stands in. */
	readonly asking?: Exec;
	/** The session's environment, which names a room's worker socket. */
	readonly env?: NodeJS.ProcessEnv;
	/** Raises the look and says where it stands: {@link raisedBy}. */
	readonly raise?: typeof raisedBy;
}

/**
 * Ask this machine's node to share the quest whose record keeps
 * `copy`, and answer what its pointing agent reads of that, opening
 * with a space; nothing where nothing was asked. Never throws.
 */
export async function sharedSaid(
	copy: LookCopy | undefined,
	how: SharingLook = {},
	signal?: AbortSignal,
): Promise<string> {
	if (copy === undefined || !sharesFromHere(how.env ?? process.env)) return "";
	const quest = copy.quest;
	// It goes to the command as an argument.
	if (!isId(quest) || prefixOf(quest) !== "QEST") return "";
	const asked = await askShare(how.asking ?? shareAsker(signal), quest);
	const again = ` \`mycelium share ${quest}\` asks again; where it answers the same, a${NEED}`;
	const unknown =
		" Whether that quest is shared with the person's machine is not known: ";
	switch (asked.kind) {
		case "shared":
			return takenHome(asked.said)
				? ` Asked now, this room's node says that quest is shared with the machine that made the room: ${quotedShare(asked.said)}.`
				: ` Asked now, this room's node answered ${quotedShare(asked.said)}, which does not say the machine that made the room holds that quest.${again}`;
		case "not-yet":
			return `${unknown}this room's mycelium is from before a session could ask its node. A${NEED}`;
		case "silent":
			return `${unknown}this room's node gave no answer in ${SHARE_ASK_MS / 1000} s.${again}`;
		case "stopped":
			return `${unknown}the ask was stopped.${again}`;
		case "unread":
			return `${unknown}the node's answer could not be read.${again}`;
		case "refused":
			return `${unknown}the ask came back refused: ${quotedShare(asked.why)}.${again}`;
	}
}

/**
 * Raise `look` as {@link raisedBy} does, then ask the share of the
 * quest that keeps its file, and answer both for its pointing agent.
 */
export async function raisedShared(
	look: Look,
	tell: (text: string) => void,
	ctx: ExtensionContext | undefined,
	quest: string | undefined,
	signal: AbortSignal | undefined,
	kept: (copy: LookCopy) => void,
	how: SharingLook = {},
): Promise<string> {
	let lies: LookCopy | undefined;
	const where = (how.raise ?? raisedBy)(look, tell, ctx, quest, (copy) => {
		lies = copy;
		kept(copy);
	});
	return `${where}${await sharedSaid(lies, how, signal)}`;
}
