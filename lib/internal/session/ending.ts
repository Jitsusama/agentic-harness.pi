/**
 * How a run said it ended: the `Done:`, `Blocked:` or `Waiting:` line a
 * run closes with, read from its last text, and the last text itself,
 * read back from a session's leaf.
 *
 * Away mode reads the line to decide whether a run rests or is sent back
 * (extensions/away-workflow). `Blocked:` needs the person; `Waiting:`
 * rests on a peer, a job or a time and asks nothing of them, since on 30
 * November cells waiting on a peer wrote "Blocked: nothing needs Joel"
 * and showed as asks for him. The mesh reads either line for the peers
 * it names, since a run resting on a peer waits for that peer's next
 * word however it is sent (extensions/mesh-workflow).
 */

import { isRecord } from "../record.ts";
import type { BranchReader, LinkedEntry } from "./branch-walk.ts";

/** Markdown a model dresses a line in: a bullet, a quote, bold. */
const DRESSING = /^(?:[-*>]\s+)*(?:\*\*|__)?/;

/** A run's last non-empty line, trimmed, or empty when it said nothing. */
export function lastLineOf(text: string): string {
	const lines = text.split("\n").map((line) => line.trim());
	return lines.filter((line) => line.length > 0).at(-1) ?? "";
}

/** How a run can say it ended. */
export type Ending = "done" | "blocked" | "waiting";

/** How the run said it ended, read from its last non-empty line. */
export function endingOf(text: string): Ending | undefined {
	const last = lastLineOf(text);
	if (!last) return undefined;
	const bare = last.replace(DRESSING, "");
	if (/^done(?:\*\*|__)?:/i.test(bare)) return "done";
	if (/^blocked(?:\*\*|__)?:/i.test(bare)) return "blocked";
	if (/^waiting(?:\*\*|__)?:/i.test(bare)) return "waiting";
	return undefined;
}

/** The last line of `text`, without its `label:` and its dressing. */
function lineAfter(text: string, label: string): string {
	return lastLineOf(text)
		.replace(
			new RegExp(
				`^(?:[-*>]\\s+)*(?:\\*\\*|__)?${label}(?:\\*\\*|__)?:(?:\\*\\*|__)?\\s*`,
				"i",
			),
			"",
		)
		.replace(/(?:\*\*|__)$/, "")
		.trim();
}

/** The `Blocked:` line a run ended with, without its label. */
export function blockedLine(text: string): string | undefined {
	return endingOf(text) === "blocked" ? lineAfter(text, "blocked") : undefined;
}

/**
 * What a run that rests on something ended by naming, without its label:
 * its `Blocked:` or `Waiting:` line.
 */
export function restingLine(text: string): string | undefined {
	const ending = endingOf(text);
	return ending === "blocked" || ending === "waiting"
		? lineAfter(text, ending)
		: undefined;
}

/**
 * The most entries read back from the leaf for the last thing a run said.
 * What lands after a run ends is mesh deliveries and pi's own marks, never
 * a message of the conversation, and a cell left idle overnight gathers
 * hundreds of glances and notes: a walk stops at the first message, so
 * this bounds only a branch gone wrong, at a cost of a map lookup each.
 */
const MOST_READ_BACK = 10_000;

/** A session entry as the walk back reads it. */
export interface SaidEntry extends LinkedEntry {
	readonly type: string;
	readonly message?: unknown;
}

/** What a run last said, and the entry that said it. */
export interface RunEnd {
	/** The id of the assistant message entry that ended the run. */
	readonly id: string;
	readonly text: string;
}

/**
 * The session's last message, when it is an assistant's that ended its
 * run with words rather than a tool call; nothing when it called a tool,
 * said nothing, is some other message (a prompt, a tool's result: a run
 * under way), or lies too far back. Entries that are no message, what the
 * mesh and pi's own marks write, are passed over. Reading back from the
 * leaf costs only the entries since, never the whole branch.
 */
export function lastRun(session: BranchReader<SaidEntry>): RunEnd | undefined {
	let id = session.getLeafId();
	for (let read = 0; id && read < MOST_READ_BACK; read += 1) {
		const entry = session.getEntry(id);
		if (!entry) return undefined;
		if (entry.type === "message") {
			const said = assistantSaid(entry);
			return said ? { id: entry.id, text: said } : undefined;
		}
		id = entry.parentId;
	}
	return undefined;
}

/**
 * What a message entry said: its text when it is an assistant's that
 * called no tool, and nothing otherwise.
 */
function assistantSaid(entry: SaidEntry): string | undefined {
	const message = entry.message;
	if (!isRecord(message) || message.role !== "assistant") return undefined;
	const content = Array.isArray(message.content) ? message.content : [];
	if (content.some((part) => isRecord(part) && part.type === "toolCall")) {
		return undefined;
	}
	return content
		.flatMap((part) =>
			isRecord(part) && part.type === "text" && typeof part.text === "string"
				? [part.text]
				: [],
		)
		.join("\n");
}
