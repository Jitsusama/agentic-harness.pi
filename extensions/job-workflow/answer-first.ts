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
 * nowhere. A message steered in beside the line was tried first: where
 * pi reads one steer a step it was read alone, and the line a step
 * later than before. The session records the line's own time as pi
 * reads it, and a session that comes back takes those up again, so a
 * request sent after a reload opens as the ones before it did and the
 * provider's cache of them still holds. Never in the system prompt,
 * which would rewrite the cache of every session, and never in the
 * person's own message, which stays their words alone for whatever
 * reads the log.
 */

import type { ContextEvent } from "@earendil-works/pi-coding-agent";
import { isRecord } from "../../lib/internal/record.ts";

/** A message of those a request sends. */
type Sent = ContextEvent["messages"][number];

/** The custom message that carries it, and the entry that records a line read. */
export const ANSWER_FIRST_MESSAGE = "typed-line-answer-first";

/**
 * What it says, as the harness and never in the person's voice. Their
 * line may turn the work as well as ask about it, so the run carries on
 * only where the line asks nothing else.
 */
export const ANSWER_FIRST =
	"The user typed the message before this one into this run while it worked. Answer it first, in one line, before any further tool call; then do what it asks, or carry on if it asks nothing else.";

/** What the session records of a typed line pi read: the time its message carries. */
export interface AnswerFirstRecord {
	readonly at: number;
}

/** The typed lines pi has read, and what the model is told behind each. */
export interface AnswerFirst {
	/** pi read a typed line in a message of the time `at`; answers what to record. */
	read(at: number): AnswerFirstRecord;
	/** Take up the lines a session's `entries` record, and no others. */
	restore(entries: readonly unknown[]): void;
	/**
	 * `messages` with the instruction behind each typed line they hold,
	 * or nothing when they hold none.
	 */
	beside(messages: readonly Sent[]): Sent[] | undefined;
}

/** Keep the typed lines pi reads, by the time each one's message carries. */
export function answerFirst(): AnswerFirst {
	let lines = new Set<number>();
	return {
		read(at) {
			lines.add(at);
			return { at };
		},
		restore(entries) {
			lines = new Set(entries.flatMap(recordedAt));
		},
		beside(messages) {
			const typed = (message: Sent) =>
				message.role === "user" && lines.has(message.timestamp);
			if (!messages.some(typed)) return undefined;
			return messages.flatMap((message) =>
				typed(message) ? [message, toldAt(message.timestamp)] : [message],
			);
		},
	};
}

/** The instruction, as it stands behind a line read at `at`. */
function toldAt(at: number): Sent {
	return {
		role: "custom",
		customType: ANSWER_FIRST_MESSAGE,
		content: ANSWER_FIRST,
		display: false,
		timestamp: at,
	};
}

/** The time a session entry records a typed line read at, or none for another entry. */
function recordedAt(entry: unknown): number[] {
	if (!isRecord(entry) || entry.type !== "custom") return [];
	if (entry.customType !== ANSWER_FIRST_MESSAGE) return [];
	const at = isRecord(entry.data) ? entry.data.at : undefined;
	return typeof at === "number" ? [at] : [];
}
