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

import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import type { SeedLog } from "../../../lib/internal/quest/sessions/kept-seed.ts";
import { isRecord } from "../../../lib/internal/record.ts";
import {
	ABOVE_MISSED,
	type ShareAsking,
	shareMade,
} from "../verbs/shared-where-made.ts";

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
 * Whether `entries` say `session` heard `quest` shared from `room`.
 * Another session's entry says nothing of this one: a fork carries its
 * parent's log and is asked for by itself. Nor does an entry of another
 * room: a session carried there keeps its id and its log, and that
 * room's node has been asked nothing.
 */
export function heardShared(
	entries: readonly unknown[],
	session: string,
	quest: string,
	room: string,
): boolean {
	if (session === "" || room === "") return false;
	return entries.some(
		(entry) =>
			isRecord(entry) &&
			entry.type === "custom" &&
			entry.customType === SHARE_HEARD &&
			isRecord(entry.data) &&
			entry.data.session === session &&
			entry.data.quest === quest &&
			entry.data.room === room,
	);
}

/** A host's log: standard error, which a screen draws over. */
function toStandardError(line: string): void {
	process.stderr.write(`${line}\n`);
}

/**
 * Asks this room's node to share `quest`, which a session has started
 * on, after the quests the store at `questsRoot` holds above it, unless
 * `log` says its session heard it shared from this room. Never throws;
 * off a room, and where the switch is off, it asks nothing and keeps
 * nothing. What it has to say is one line, through `how.say` or to
 * standard error; a session that ended meanwhile is told nothing.
 */
export async function shareAtStart(
	questsRoot: string,
	quest: string,
	log: SeedLog,
	how: StartAsking = {},
): Promise<void> {
	const said = (what: string): void => {
		if (how.signal?.aborted) return;
		try {
			(how.say ?? toStandardError)(
				`[quest-workflow] a session started on ${quest} ${what}`,
			);
		} catch {
			// Nowhere left to say it, and the start waits on none of it.
		}
	};
	try {
		const room = how.room ?? thisMachine(how.env);
		if (heardShared(log.entries, log.session, quest, room)) return;
		const came = await shareMade(questsRoot, quest, how);
		const shared = came.details.shared;
		// Nothing asked, or a room from before a session could ask: the
		// next start asks again, and a line each time would say nothing.
		if (shared === undefined || shared === "not-yet") return;
		if (shared !== "shared") {
			said(`asked for it to be shared from this room: ${came.said}`);
			return;
		}
		// Heard shared with a quest above it refused: kept as heard, that
		// one would never be asked for again.
		if (came.said.includes(ABOVE_MISSED)) {
			said(
				`heard it shared from this room but not every quest above it, so its next start asks again: ${came.said}`,
			);
			return;
		}
		// A session with no id of its own has no word to keep it under,
		// and one that ended while it asked has no log to keep it in.
		if (log.session === "" || how.signal?.aborted) return;
		try {
			log.write(SHARE_HEARD, { session: log.session, quest, room });
		} catch (error) {
			const why = error instanceof Error ? error.message : String(error);
			said(
				`heard it shared from this room and could not keep that in its log, so its next start asks again: ${why}`,
			);
		}
	} catch (error) {
		// The start asked for nothing its session's work waits on.
		const why = error instanceof Error ? error.message : String(error);
		said(`could not ask for it to be shared from this room: ${why}`);
	}
}

/**
 * Has a start that put its session on `quest` ask for it, off the
 * start's own path: the node's answer holds nothing the start says.
 * What it answers ends the asking, for the session's end to call: an
 * ask under way is stopped, and nothing is kept or said after it.
 */
export function shareOnceStarted(
	questsRoot: string,
	quest: string | null,
	log: SeedLog,
	how: StartAsking = {},
): () => void {
	if (!quest) return () => undefined;
	const ending = new AbortController();
	const turn = setImmediate(() => {
		void shareAtStart(questsRoot, quest, log, {
			...how,
			signal: ending.signal,
		});
	});
	turn.unref();
	return () => {
		ending.abort();
		clearImmediate(turn);
	};
}
