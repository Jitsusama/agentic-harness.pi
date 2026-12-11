/**
 * A quest made on a cloud room is shared from it as it is made.
 *
 * A room's quests live in its node's store, and the machine that made
 * the room takes one up only once the room's node shares it. Until this
 * a quest made on a room stayed there, and a file its session pointed
 * the person at could not open where they sat. Joel, 11 December 2026:
 * "we really need to make the look list work cleanly across any node
 * that triggers them".
 *
 * So the quest tool asks once a create has made the quest: `mycelium
 * share` with the quest's id and nothing else, which on a room asks its
 * own node through the worker socket. The quests above it are asked
 * first, the top one first, since a quest shared after one below it
 * stays shared by its README alone. Asking again changes nothing, so a
 * quest shared already costs one answer.
 *
 * It asks after the create's turn has ended, so a slow node holds no
 * other conversation's quest calls, and nothing here stops a quest
 * being made. A room whose mycelium is from before a session could ask
 * says so, which is said once as "not yet" and ends the asking; so does
 * a node that gives no answer in time, a call that is stopped, and asks
 * that together pass their bound. Any other refusal is quoted, in
 * marks and last, since the words may be another machine's. Off a room
 * nothing is asked and nothing is said, and `PI_QUEST_SHARE=off` asks
 * nothing anywhere, which is how the tests keep a made-up quest from a
 * developer's own node.
 */

import type { Exec } from "../../../lib/core/exec/index.ts";
import type { QuestResult } from "./shared.ts";

/** How a share's asking is done, each left out for the real thing. */
export interface ShareAsking {
	/** Runs the command: mycelium, bounded, unless a test stands in. */
	readonly asking?: Exec;
	/** The session's environment, which names a room's worker socket. */
	readonly env?: NodeJS.ProcessEnv;
	/** Reads the clock, in milliseconds. */
	readonly now?: () => number;
	/** The call's signal: a call stopped stops the asking. */
	readonly signal?: AbortSignal;
}

/** How sharing a new quest went, as the create's details say it. */
type Shared = "shared" | "not-yet" | "unanswered" | "refused";

/** What sharing a new quest from where it was made came to. */
export interface SharedWhereMade {
	/**
	 * What the create's answer says of it: whole sentences, the last
	 * ending on its own stop or on a quote's closing mark; nothing where
	 * nothing was asked.
	 */
	readonly said: string;
	/** How it went, for the create's details; empty where nothing was asked. */
	readonly details: { readonly shared?: Shared };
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
	_how: ShareAsking = {},
): Promise<SharedWhereMade> {
	return { said: "", details: {} };
}

/**
 * What a call of the quest tool came to, with what sharing its new
 * quest came to said after it. Not built yet: the call's own answer.
 */
export async function sharedOnceMade(
	_questsRoot: string,
	_action: string,
	made: QuestResult,
	_how: ShareAsking = {},
): Promise<QuestResult> {
	return made;
}
