/**
 * What the model is told behind a line the person types into a run.
 *
 * pi steers such a line into the run, where the model reads it between
 * two steps of work it was already doing, and may carry that work on
 * before it answers. On 4 December a line pi had put before the model
 * 8 s after it was typed was answered 108 s later, after six more tool
 * calls of a run a mesh message had woken, by when the person was in
 * another workspace. So the model is told to answer it first, as away
 * mode tells it on a return, and as the mesh frames talk from the
 * launcher (mesh-workflow's steer.ts).
 *
 * It is placed right behind the line in what each request sends, from
 * the one that first carries the line on, so the two are read together
 * however pi reads its steers, and a line pi never reads is told of
 * nowhere (lib/internal/session/said-behind.ts, which says why there
 * and how a session that comes back places it again).
 */

import {
	NEAREST_NOTE,
	type SaidBehind,
	type SaidBehindRecord,
	saidBehind,
} from "../../lib/internal/session/said-behind.ts";

/** The custom message that carries it, and the entry that records a line read. */
export const ANSWER_FIRST_MESSAGE = NEAREST_NOTE;

/**
 * What it says, as the harness and never in the person's voice. Their
 * line may turn the work as well as ask about it, so the run carries on
 * only where the line asks nothing else.
 */
export const ANSWER_FIRST =
	"The user typed the message before this one into this run while it worked. Answer it first, in one line, before any further tool call; then do what it asks, or carry on if it asks nothing else.";

/** What to record of a typed line pi read in a message of the time `at`. */
export function answerFirstRecord(at: number): SaidBehindRecord {
	return { at, says: ANSWER_FIRST };
}

/** Keep the typed lines pi reads, and what the model is told behind each. */
export function answerFirst(): SaidBehind {
	return saidBehind(ANSWER_FIRST_MESSAGE);
}
