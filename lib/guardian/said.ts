/**
 * What guards have to say on the results of calls they let run.
 *
 * A guard whose worth is what it tells the session was heard only by
 * refusing the call, which held work the person asked for until a
 * second word. Its line rides the call's result instead: kept by the
 * call's id once the guard lets the call through, added to that
 * call's result, and dropped when another guard blocks the call. A
 * line given as a function is made only as the result arrives, so a
 * guard that tells the person too tells them of a call that ran.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/** Keeps the one line a call's result is to carry. */
export type SayOnResult = (
	toolCallId: string,
	line: string | (() => string),
) => void;

/** Hears results on `pi`, and answers the way to keep a line for one. */
export function saidOnResults(pi: Pick<ExtensionAPI, "on">): SayOnResult {
	const saying = new Map<string, string | (() => string)>();
	pi.on("tool_result", async (event) => {
		const kept = saying.get(event.toolCallId);
		if (kept === undefined) return undefined;
		saying.delete(event.toolCallId);
		const text = typeof kept === "string" ? kept : kept();
		return {
			content: [...event.content, { type: "text" as const, text }],
		};
	});
	// A call another guard blocked has no tool_result, only this.
	pi.on("tool_execution_end", async (event) => {
		saying.delete(event.toolCallId);
	});
	return (toolCallId, line) => {
		saying.set(toolCallId, line);
	};
}
