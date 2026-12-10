/**
 * The quest a session is on, said on pi's event bus as a quest call
 * changes it and once a start has recorded the session on one, so an
 * extension that is not the quest workflow can read the new quest at
 * once without importing it.
 *
 * The mesh hears it and reads its work again. What a quest's README
 * marks was read only at the minute's look around, so the first words
 * a session said on a quest that keeps its documents home went onto
 * its row whole, and the words it said in the minute after putting one
 * down were held as that quest's (the council on #2964). A start
 * says it too: the mesh makes a session's peer before the quest
 * workflow's start records the session on its quest, so a session
 * carried to a machine or newly spawned was told on its first turn
 * that no orchestrator is above its quest.
 */

import type { EventBus } from "@earendil-works/pi-coding-agent";

/** Said on the bus when the quest a session is on changes, or a start records it. */
export const SESSION_QUEST_CHANGED = "quest:session-quest:v1";

/** Say that the session is on `quest` now, or on none. */
export function saySessionQuest(bus: EventBus, quest: string | null): void {
	bus.emit(SESSION_QUEST_CHANGED, { quest });
}

/**
 * Hear the session's quest each time it is said: at a change, and at
 * a start or a late load that recorded the session on one, which may
 * say again the quest the listener already read. Returns a disposer.
 */
export function onSessionQuest(
	bus: EventBus,
	listener: () => void,
): () => void {
	return bus.on(SESSION_QUEST_CHANGED, () => listener());
}
