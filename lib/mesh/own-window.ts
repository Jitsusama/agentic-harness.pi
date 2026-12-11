/**
 * Whether a session is the person's own window, where no agent's
 * question, hold or pivot starts a turn.
 *
 * On 9 December the person sat typing in a window of his own while a
 * cell's question, put to that session's address, started a turn in
 * it: his words waited behind an agent's, in the one place he was
 * working. A session he opened and types in is his; an agent that
 * wants an answer from it is asking him, and the path for that is the
 * person's steward or the quest's orchestrator.
 *
 * So such a session takes what an agent puts to it as a paused one
 * does: whole, in its log, starting no turn and owing no answer until
 * it is read with his next line. Nothing is refused and no words are
 * lost, and the sender is told at once, from the session's presence,
 * where to send it for an answer now (extensions/mesh-workflow/
 * tools/reach.ts). An answer to a question that very session asked
 * still starts its turn, since he had it ask, and so does word from a
 * peer its last run ended blocked on.
 *
 * What counts, all of: a pi of its own with a window, never a
 * conversation in a pi host; on no worker machine; a person has
 * written in it; its log opens with no start's words, so no program
 * started it with a message; and it neither orchestrates nor stewards,
 * since those exist to be asked. A pi a program drives over its
 * protocol has dialogs and no terminal, so is no window.
 *
 * Known gaps, by ruling and not by oversight. A hosted conversation
 * the person talks to from the launcher stays as it was: those seats
 * exist to be asked, and nothing there tells his talk from an agent's
 * steer. A seat an agent started in a tab that he later types in stays
 * an agent's seat. A window he opened and has not yet typed in takes
 * turns as before. Mid-run in his window a question is read at the
 * model's next step, as a note is. A parked window is still woken by
 * what is put to it, and keeps it with no turn.
 *
 * Not held. Words on pi's command line carry no header, so a pi a
 * program starts in a tab with plain words reads as typed in, and is
 * taken for his window: nothing here tells those words from his own
 * `pi "fix the lock"`. Any agent that sets `re` to a question the
 * window asked starts a turn there, as the mesh trusts `re`
 * everywhere. A steer an agent signed, and the end of a hold the
 * session waited on, start a turn as they did. A sender is told only
 * where it reads the window's presence and sent by address: one past
 * a link that passes a stub, one on a harness loaded before this, and
 * one that sent to a group are told nothing. And the presence is
 * judged at a start, a typed line and an ask, so for one message
 * after a role changes it may say the opposite of what happens.
 */

import { startWordsOf } from "../internal/automated.ts";
import { isRecord } from "../internal/record.ts";
import { isPersonText, userTextOf } from "../internal/session/driven.ts";
import { rolledFrom } from "../internal/session/rollover.ts";
import type { Heed } from "./attention.ts";

/** The name the mesh carries its own under when a log rolls over. */
export const MESH_CARRY = "mesh";

/** What says whether a session is its person's own window. */
export interface Seat {
	/** A pi of its own with a window, and no conversation in a pi host. */
	readonly window: boolean;
	/** Whether it runs on a worker machine, where nobody sits. */
	readonly room: boolean;
	/** Whether its log opens with a start's words, which no person typed. */
	readonly started: boolean;
	/** Whether a person has written in it. */
	readonly driven: boolean;
	/** Whether it heads an orchestration, or is the person's steward. */
	readonly asked: boolean;
}

/** Whether a session seated so is its person's own window. */
export function isOwnWindow(seat: Seat): boolean {
	return (
		seat.window && !seat.room && seat.driven && !seat.started && !seat.asked
	);
}

/**
 * Whether the first words a user said in `branch`, a session's log,
 * are a start's: a sprout's ask or a quest spawn's, which a program
 * handed pi. A turn the harness wrote that is no start's is looked
 * past, since a job's report may come before anyone speaks. False
 * where no user has said anything yet.
 *
 * A log that rolled over holds none of its first words: they stayed
 * in the log it rolled from. So the mesh says across each roll, under
 * `carry` in the roll's record, whether a start opened the log
 * (extensions/mesh-workflow/peer/runs.ts), and a rolled log is read
 * by that word alone. One whose roll says neither, as every roll from before the
 * mesh said it, is taken as a start's: its seat takes turns as it did
 * before there was such a window, rather than an agent's seat the
 * person typed in going quiet to its orchestrator.
 */
export function opensWithStartWords(
	branch: readonly unknown[],
	carry: string = MESH_CARRY,
): boolean {
	const rolled = rolledFrom(branch);
	if (rolled !== undefined) {
		const said = rolled.carried[carry];
		return !(isRecord(said) && said.started === false);
	}
	for (const entry of branch) {
		const text = userTextOf(entry);
		if (text === undefined) continue;
		if (startWordsOf(text) !== undefined) return true;
		if (isPersonText(text)) return false;
	}
	return false;
}

/**
 * Whether the person wrote in the log `branch` rolled from, as the
 * mesh said across the roll beside `started`. A rolled log holds none
 * of their words, and the presence that said so may be gone by the
 * fresh log's start: a hosted conversation's goes as it ends, and a
 * plain session's a day after. False for a log that never rolled,
 * whose own words say it.
 */
export function drivenBeforeRoll(
	branch: readonly unknown[],
	carry: string = MESH_CARRY,
): boolean {
	const said = rolledFrom(branch)?.carried[carry];
	return isRecord(said) && said.driven === true;
}

/**
 * Whether a message heeded so starts a turn in its person's own
 * window: only what the session itself waits on, an answer to its own
 * question or word from the peer its last run ended blocked on.
 */
export function turnsOwnWindow(heed: Heed): boolean {
	return heed.awaited === true || heed.unblocks === true;
}
