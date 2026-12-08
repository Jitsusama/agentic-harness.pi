/**
 * Keeping a cache marker where each session's last answered request
 * ended (lib/compaction/last-end.ts says why): the wiring, and what is
 * remembered between two requests.
 *
 * Only the session's own turns are marked and kept. A summary, a warm
 * and a side call pass through the same hook with other messages, and
 * are told apart by `context`, which pi fires before each agent-loop
 * call and before nothing else. The end kept is the last request the
 * provider answered well, so a request sent again after a failed call
 * still reaches the end that was cached. An answer carries nothing
 * that names its request, so it is taken as the answer to the request
 * this copy sent last.
 *
 * What is kept is the process's, by session, for the newest few: a
 * host loads a copy of this for each conversation, and a reload loads
 * a new one in the same process.
 *
 * A marker too many refuses the request whole (a 400), every request
 * after it would be refused the same way, and a session left alone
 * can't switch it off itself. The answer carries no reason, and a
 * request is refused for others too (one grown too long). So the
 * session's next request goes unmarked. Answered well while holding
 * all the refused one did, it shows the marker was the reason, and
 * ends the marking for its session; refused as well, or a conversation
 * cut short since, it shows nothing and the marking goes on. Three
 * sessions ended is taken as the marker failing everywhere, and ends
 * it for the process. Each step is noted in a log.
 */

import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	endOf,
	holdsEnd,
	type RequestEnd,
	withLastEnd,
} from "../../lib/compaction/last-end.ts";
import { stateDir } from "../../lib/internal/paths.ts";
import { processGlobal } from "../../lib/internal/process/process-global.ts";

/** Where each refusal of a marked request, and what came of it, is noted. */
export function lastEndLog(): string {
	return join(stateDir("compaction-workflow"), "last-end.jsonl");
}

/** The most sessions whose last end is kept at once. */
const MOST_SESSIONS = 64;

/** The status the API answers a request it won't take with. */
const BAD_REQUEST = 400;

/** How many sessions ended ends the marking for every session. */
const MOST_STOPPED = 3;

/** The API whose requests carry cache markers on their blocks. */
const MARKED_API = "anthropic-messages";

/** What is kept for the whole process, by session. */
interface Kept {
	/** Where each session's last answered turn ended. */
	readonly ends: Map<string, RequestEnd>;
	/** Where the marked request a session had refused ended. */
	readonly doubted: Map<string, RequestEnd>;
	/** The sessions the marker was shown to get refused in. */
	readonly stopped: Set<string>;
}

const kept = (): Kept =>
	processGlobal("agentic-harness.compaction.last-end", () => ({
		ends: new Map(),
		doubted: new Map(),
		stopped: new Set(),
	}));

/** A turn's request, sent and not yet answered. */
interface Sent {
	readonly session: string;
	readonly end: RequestEnd | undefined;
	/**
	 * How it went: with a marker put here, or unmarked after a refusal,
	 * holding all the refused request did or not, or as any other.
	 */
	readonly as: "marked" | "grown" | "cut" | "plain";
}

/** Set `key` as the newest of `map`, letting the oldest past the limit go. */
function keepNewest<T>(map: Map<string, T>, key: string, value: T): void {
	map.delete(key);
	map.set(key, value);
	for (const oldest of map.keys()) {
		if (map.size <= MOST_SESSIONS) break;
		map.delete(oldest);
	}
}

/** Append one step's line to the log. */
function note(session: string, event: string): void {
	try {
		mkdirSync(stateDir("compaction-workflow"), { recursive: true });
		const line = { session, at: new Date().toISOString(), event };
		appendFileSync(lastEndLog(), `${JSON.stringify(line)}\n`);
	} catch {
		// A note that can't be written loses only the record; the marking
		// goes on or ends all the same.
	}
}

/**
 * Mark each turn's request where the session's last answered one
 * ended. Registered before the conversation is kept and warmed, so
 * both send the request as it went.
 */
export function registerLastEnd(pi: ExtensionAPI): void {
	let turnPending = false;
	let sent: Sent | undefined;
	pi.on("context", () => {
		turnPending = true;
		return undefined;
	});
	pi.on("agent_end", () => {
		turnPending = false;
	});
	pi.on("before_provider_request", (event, ctx) => {
		const turn = turnPending;
		turnPending = false;
		sent = undefined;
		if (!turn || ctx.model?.api !== MARKED_API) return undefined;
		const { ends, doubted, stopped } = kept();
		if (stopped.size >= MOST_STOPPED) return undefined;
		const session = ctx.sessionManager.getSessionId();
		if (stopped.has(session)) return undefined;
		const end = endOf(event.payload);
		const refusedAt = doubted.get(session);
		if (refusedAt !== undefined) {
			const as = holdsEnd(event.payload, refusedAt) ? "grown" : "cut";
			sent = { session, end, as };
			return undefined;
		}
		const marked = withLastEnd(event.payload, ends.get(session));
		sent = { session, end, as: marked === undefined ? "plain" : "marked" };
		return marked;
	});
	pi.on("after_provider_response", (event) => {
		const answered = sent;
		sent = undefined;
		if (answered === undefined) return;
		const { session, end, as } = answered;
		const { ends, doubted, stopped } = kept();
		const good = event.status >= 200 && event.status < 300;
		if (good && end !== undefined) keepNewest(ends, session, end);
		if (as === "marked" && event.status === BAD_REQUEST && end !== undefined) {
			keepNewest(doubted, session, end);
			note(session, "refused");
			return;
		}
		if (as !== "grown" && as !== "cut") return;
		if (!good && event.status !== BAD_REQUEST) return;
		doubted.delete(session);
		if (!good || as === "cut") {
			note(session, "cleared");
			return;
		}
		stopped.add(session);
		note(session, stopped.size >= MOST_STOPPED ? "stopped for all" : "stopped");
	});
}
