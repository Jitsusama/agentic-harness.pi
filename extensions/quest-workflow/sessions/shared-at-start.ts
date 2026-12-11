/**
 * A session that starts on a quest on a cloud room asks the room's node
 * to share it, until it has heard it shared.
 *
 * A create asks as it makes a quest, and a sprout's start asks for the
 * quest it makes (verbs/shared-where-made.ts). A quest made on a room
 * before either asked stayed on the room: on 11 December 2026 five
 * quests begun on rooms were not at the machine that made the rooms,
 * two of them work Joel had asked for by name that day, and a reader
 * there was refused each. Joel, 10 December 2026: "cloud machines and
 * non cloud machines need to be treated the same".
 *
 * So a start that puts its session on a quest asks for it, the quests
 * above it first, as a create does, and keeps in the session's own log
 * that it heard it shared, so no later start of that session asks
 * again. A room whose mycelium is from before a session could ask is
 * asked again at the next start, and nothing is said of it; a refusal,
 * or a node that gave no answer, is one line in the host's log. Nothing
 * is said in the conversation either way: the start asked for nothing
 * the session's work waits on.
 */

import type { SeedLog } from "../../../lib/internal/quest/sessions/kept-seed.ts";
import type { ShareAsking } from "../verbs/shared-where-made.ts";

/** The log entry that says a session heard its quest shared from its room. */
export const SHARE_HEARD = "quest-share-heard";

/**
 * Whether `entries` say `session` heard `quest` shared from its room.
 * Another session's entry says nothing of this one: a fork carries its
 * parent's log and is asked for by itself.
 */
export function heardShared(
	_entries: readonly unknown[],
	_session: string,
	_quest: string,
): boolean {
	return false;
}

/**
 * Asks this room's node to share `quest`, which a session has started
 * on, after the quests the store at `questsRoot` holds above it, unless
 * `log` says its session heard it shared. Never throws; off a room, and
 * where the switch is off, it asks nothing and keeps nothing.
 */
export async function shareAtStart(
	_questsRoot: string,
	_quest: string,
	_log: SeedLog,
	_how: ShareAsking = {},
): Promise<void> {
	// Nothing yet.
}
