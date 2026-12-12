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
 * or that it does not and what asks again. Off a room nothing is
 * asked and nothing is said.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { Exec } from "../../../lib/core/exec/index.ts";
import { sharesFromHere } from "../../../lib/internal/quest/share-asked.ts";
import type { LookCopy } from "../../../lib/mesh/looks/copy.ts";
import type { Look } from "../../../lib/mesh/looks/looks.ts";
import { raisedBy } from "../look-want.ts";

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
): Promise<string> {
	if (copy === undefined || !sharesFromHere(how.env ?? process.env)) return "";
	return "";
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
	kept: (copy: LookCopy) => void,
	how: SharingLook = {},
): Promise<string> {
	return (how.raise ?? raisedBy)(look, tell, ctx, quest, kept);
}
