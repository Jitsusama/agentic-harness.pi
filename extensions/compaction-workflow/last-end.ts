/**
 * Keeping a cache marker where each session's request before ended
 * (lib/compaction/last-end.ts says why): the wiring, and what is
 * remembered between two requests.
 *
 * Only the session's own requests pass through here, so the end kept
 * for a session is the end of its conversation as it last went. It is
 * kept by session, since one process may hold several, and for the
 * newest few alone.
 *
 * A marked request the API refuses (a 400) ends the marking for its
 * session: a marker too many refuses the request whole, every request
 * after it would be refused the same way, and a session left alone
 * can't switch it off itself. The answer carries no reason, and a
 * request is refused for others too (one grown too long), so one
 * session's refusal stops that session alone. Three sessions refused
 * is taken as the marker's doing, and ends it for all.
 */

import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	endOf,
	type RequestEnd,
	withLastEnd,
} from "../../lib/compaction/last-end.ts";
import { stateDir } from "../../lib/internal/paths.ts";

/** Where each refusal of a marked request, and what came of it, is noted. */
export function lastEndLog(): string {
	return join(stateDir("compaction-workflow"), "last-end.jsonl");
}

/** The most sessions whose last end is kept at once. */
const MOST_SESSIONS = 64;

/** The status the API answers a request it won't take with. */
const BAD_REQUEST = 400;

/** How many sessions refused ends the marking for every session. */
const MOST_REFUSED = 3;

/**
 * Mark each request where the session's request before it ended.
 * Registered before the conversation is kept and warmed, so both send
 * the request as it went.
 */
export function registerLastEnd(pi: ExtensionAPI): void {
	const ends = new Map<string, RequestEnd>();
	// The sessions whose last request went with a marker put here.
	const marked = new Set<string>();
	const refused = new Set<string>();
	pi.on("before_provider_request", (event, ctx) => {
		if (refused.size >= MOST_REFUSED) return undefined;
		const session = ctx.sessionManager.getSessionId();
		if (refused.has(session)) return undefined;
		const sent = withLastEnd(event.payload, ends.get(session));
		if (sent === undefined) marked.delete(session);
		else marked.add(session);
		const end = endOf(event.payload);
		// Set again, so the newest stay when the oldest go.
		ends.delete(session);
		if (end !== undefined) ends.set(session, end);
		for (const oldest of ends.keys()) {
			if (ends.size <= MOST_SESSIONS) break;
			ends.delete(oldest);
		}
		return sent;
	});
	pi.on("after_provider_response", (event, ctx) => {
		if (event.status !== BAD_REQUEST) return;
		const session = ctx.sessionManager.getSessionId();
		if (marked.has(session)) refused.add(session);
	});
}
