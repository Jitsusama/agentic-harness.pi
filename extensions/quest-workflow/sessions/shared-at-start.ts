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
import { isRecord } from "../../../lib/internal/record.ts";
import { type ShareAsking, shareMade } from "../verbs/shared-where-made.ts";

/** How a start asks: as a create does, and what a start adds. */
export interface StartAsking extends ShareAsking {
	/** The room the session is on, as its node names it. */
	readonly room?: string;
	/** Says one line where the session's person or its host reads it. */
	readonly say?: (line: string) => void;
}

/** The log entry that says a session heard its quest shared from its room. */
export const SHARE_HEARD = "quest-share-heard";

/**
 * Whether `entries` say `session` heard `quest` shared from its room.
 * Another session's entry says nothing of this one: a fork carries its
 * parent's log and is asked for by itself.
 */
export function heardShared(
	entries: readonly unknown[],
	session: string,
	quest: string,
	_room?: string,
): boolean {
	if (session === "") return false;
	return entries.some(
		(entry) =>
			isRecord(entry) &&
			entry.type === "custom" &&
			entry.customType === SHARE_HEARD &&
			isRecord(entry.data) &&
			entry.data.session === session &&
			entry.data.quest === quest,
	);
}

/** One line for the host's log, which nobody reads in the conversation. */
function logged(quest: string, what: string): void {
	process.stderr.write(
		`[quest-workflow] a session started on ${quest} ${what}\n`,
	);
}

/**
 * Asks this room's node to share `quest`, which a session has started
 * on, after the quests the store at `questsRoot` holds above it, unless
 * `log` says its session heard it shared. Never throws; off a room, and
 * where the switch is off, it asks nothing and keeps nothing.
 */
export async function shareAtStart(
	questsRoot: string,
	quest: string,
	log: SeedLog,
	how: StartAsking = {},
): Promise<void> {
	try {
		if (heardShared(log.entries, log.session, quest)) return;
		const came = await shareMade(questsRoot, quest, how);
		const shared = came.details.shared;
		// Nothing asked, or a room from before a session could ask: the
		// next start asks again, and a line each time would say nothing.
		if (shared === undefined || shared === "not-yet") return;
		if (shared !== "shared") {
			logged(quest, `asked for it to be shared from this room: ${came.said}`);
			return;
		}
		// A session with no id of its own has no word to keep it under.
		if (log.session === "") return;
		try {
			log.write(SHARE_HEARD, { session: log.session, quest });
		} catch (error) {
			const why = error instanceof Error ? error.message : String(error);
			logged(
				quest,
				`heard it shared from this room and could not keep that in its log, so its next start asks again: ${why}`,
			);
		}
	} catch (error) {
		// The start asked for nothing its session's work waits on.
		const why = error instanceof Error ? error.message : String(error);
		logged(quest, `could not ask for it to be shared from this room: ${why}`);
	}
}

/**
 * Has a start that put its session on `quest` ask for it, off the
 * start's own path: the node's answer holds nothing the start says.
 */
export function shareOnceStarted(
	questsRoot: string,
	quest: string | null,
	log: SeedLog,
): void {
	if (!quest) return;
	setImmediate(() => {
		void shareAtStart(questsRoot, quest, log);
	}).unref();
}
