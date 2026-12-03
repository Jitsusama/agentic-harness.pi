/**
 * Leaving ended turns' thinking out of the requests of the sessions a
 * switch names, while it is tried (lib/compaction/trim-thinking.ts says
 * why it may go).
 *
 * Off unless `~/.local/state/pi/agentic-harness.pi/compaction-workflow/trim-thinking`
 * names the session's id on a line of its own, or says `all`; read at
 * every request, so it starts and stops with no restart. WCJQSG, 2
 * December: no change to what the model sees goes on by default before
 * one session has tried it. Each trimmed request appends a line to
 * `trim-thinking.jsonl` beside the switch, with the bytes before and
 * after, and each reply while the switch is on a line with its cache
 * reads and writes, so the try can be read without the session's log.
 *
 * What it does to the cached prefix: the drop is made at the same point
 * on every request, so switching it on writes the cache whole once, and
 * after that each new turn writes again only the turn that has just
 * ended, whose thinking now goes (Joel, 2 December 20:59: "make sure we
 * don't break cache needlessly"). A reply whose cache write is far past
 * that says the trial must stop.
 */

import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { trimEndedThinking } from "../../lib/compaction/trim-thinking.ts";
import { stateDir } from "../../lib/internal/paths.ts";

/** The switch naming the sessions whose ended thinking is left out. */
export function trimSwitch(): string {
	return join(stateDir("compaction-workflow"), "trim-thinking");
}

/** Where each trimmed request is noted. */
export function trimLog(): string {
	return join(stateDir("compaction-workflow"), "trim-thinking.jsonl");
}

/**
 * Trim the requests of sessions the switch names. Registered before
 * warming, so a warm resends the request as it went.
 */
export function registerThinkingTrim(pi: ExtensionAPI): void {
	// A trimmed request the API refused (a 400) ends the try for this
	// runtime: a session left away can't turn the switch off itself, and
	// every turn after would be refused the same way.
	let trimmedLast = false;
	let refused = false;
	pi.on("before_provider_request", (event, ctx) => {
		trimmedLast = false;
		if (refused) return undefined;
		const session = ctx.sessionManager.getSessionId();
		if (!switchedOn(session)) return undefined;
		const trimmed = trimEndedThinking(event.payload);
		if (trimmed === undefined) return undefined;
		trimmedLast = true;
		note({
			session,
			at: new Date().toISOString(),
			blocks: trimmed.blocks,
			before: JSON.stringify(event.payload).length,
			after: JSON.stringify(trimmed.payload).length,
		});
		return trimmed.payload;
	});
	pi.on("after_provider_response", (event, ctx) => {
		if (!trimmedLast || event.status !== BAD_REQUEST) return;
		refused = true;
		note({
			session: ctx.sessionManager.getSessionId(),
			at: new Date().toISOString(),
			refused: event.status,
		});
	});
	pi.on("message_end", (event, ctx) => {
		if (event.message.role !== "assistant") return;
		const session = ctx.sessionManager.getSessionId();
		if (!switchedOn(session)) return;
		const usage = event.message.usage;
		note({
			session,
			at: new Date().toISOString(),
			input: usage.input,
			cacheRead: usage.cacheRead,
			cacheWrite: usage.cacheWrite,
			output: usage.output,
		});
	});
}

/** The status the API answers a request it won't take with. */
const BAD_REQUEST = 400;

/** Whether the switch names `session`, or all of them. */
function switchedOn(session: string): boolean {
	let text: string;
	try {
		text = readFileSync(trimSwitch(), "utf8");
	} catch {
		// No switch, or one that won't read: nothing is trimmed.
		return false;
	}
	return text
		.split("\n")
		.map((line) => line.trim())
		.some((line) => line === "all" || line === session);
}

/** Append one trimmed request's line to the log. */
function note(line: Record<string, unknown>): void {
	try {
		mkdirSync(stateDir("compaction-workflow"), { recursive: true });
		appendFileSync(trimLog(), `${JSON.stringify(line)}\n`);
	} catch {
		// A note that can't be written loses only the try's figures; the
		// request still goes as trimmed.
	}
}
