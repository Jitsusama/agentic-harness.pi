/**
 * What the model is told beside a line the person types into a run.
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
 * It goes as a message of its own, steered in before pi queues the
 * line, so pi reads the two together where it reads every steer at
 * once (`steeringMode` of `all`), and this one a step ahead of the line
 * where it reads one a step. Never in the system prompt, which would
 * rewrite the cache of every session, and never in the person's own
 * message, which stays their words alone for whatever reads the log.
 * The person isn't shown it: it asks nothing of them.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/** The custom message that carries it. */
export const ANSWER_FIRST_MESSAGE = "typed-line-answer-first";

/**
 * What it says, as the harness and never in the person's voice. Their
 * line may turn the work as well as ask about it, so the run carries on
 * only where the line asks nothing else.
 */
export const ANSWER_FIRST =
	"The user typed a line into this run while it worked, which reaches you beside this message. Answer it first, in one line, before any further tool call; then do what it asks, or carry on if it asks nothing else.";

/** Tell the model, in the run under way, to answer the line pi is about to queue. */
export function sayAnswerFirst(pi: Pick<ExtensionAPI, "sendMessage">): void {
	pi.sendMessage(
		{ customType: ANSWER_FIRST_MESSAGE, content: ANSWER_FIRST, display: false },
		{ deliverAs: "steer" },
	);
}
