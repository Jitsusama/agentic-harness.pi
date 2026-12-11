/**
 * A quest made on a cloud room is shared from it as it is made.
 *
 * A room's quests live in its node's store, and the machine that made
 * the room takes one up only once the room's node shares it. Until this
 * a quest made on a room stayed there: a file its session pointed the
 * person at could not open where they sat, and somebody copied it over
 * by hand. Joel, 11 December 2026: "we really need to make the look
 * list work cleanly across any node that triggers them".
 *
 * So the session asks, the moment the quest exists: `mycelium share`
 * with the quest's id and nothing else, which on a room asks its own
 * node through the worker socket. The quests above it are asked first,
 * the top one first, since a quest shared after one below it stays
 * shared by its README alone. Asking again changes nothing, so a quest
 * shared already costs one answer.
 *
 * Nothing here stops a quest being made. A node from before a session
 * could ask says so, which is said once as "not yet" and ends the
 * asking; a node that gives no answer in time ends it too; any other
 * refusal is quoted beside the command that asks again. Off a room
 * nothing is asked and nothing is said.
 */

import type { Exec } from "../../../lib/core/exec/index.ts";
import { spawnExec } from "../../../lib/core/exec/index.ts";

/** How long one ask of the node has. */
const ASK_MS = 10_000;

/** What asks the node: `mycelium`, with no prompt and a bound. */
const askByMycelium: Exec = spawnExec({ timeoutMs: ASK_MS });

/** What sharing a new quest from where it was made came to. */
export interface SharedWhereMade {
	/** What the create's answer says of it, opening ". ", or nothing. */
	readonly clause: string;
	/** How it went, for the create's details; empty off a room. */
	readonly details: { readonly shared?: "shared" | "not-yet" | "refused" };
}

/**
 * The quests above a new one whose parent is `parent`, the top one
 * first. Not built yet: none.
 */
export function aboveTopFirst(
	_parent: string | null,
	_known: (quest: string) => { parent?: string | null } | undefined,
): string[] {
	return [];
}

/**
 * Asks this machine's node to share `quest`, just made, after each of
 * the quests `above` it. Not built yet: nothing is asked.
 */
export async function shareWhereMade(
	_quest: string,
	_above: readonly string[],
	asking: Exec = askByMycelium,
	_env: NodeJS.ProcessEnv = process.env,
): Promise<SharedWhereMade> {
	await Promise.resolve(asking);
	return { clause: "", details: {} };
}
