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
 * A marked request the API refuses (a 400) ends the marking for this
 * runtime: a marker too many refuses the request whole, every request
 * after it would be refused the same way, and a session left alone
 * can't switch it off itself.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	endOf,
	type RequestEnd,
	withLastEnd,
} from "../../lib/compaction/last-end.ts";

/** The most sessions whose last end is kept at once. */
const MOST_SESSIONS = 64;

/** The status the API answers a request it won't take with. */
const BAD_REQUEST = 400;

/**
 * Mark each request where the session's request before it ended.
 * Registered before the conversation is kept and warmed, so both send
 * the request as it went.
 */
export function registerLastEnd(pi: ExtensionAPI): void {
	const ends = new Map<string, RequestEnd>();
	// The sessions whose last request went with a marker put here.
	const marked = new Set<string>();
	let refused = false;
	pi.on("before_provider_request", (event, ctx) => {
		if (refused) return undefined;
		const session = ctx.sessionManager.getSessionId();
		const sent = withLastEnd(event.payload, ends.get(session));
		if (sent === undefined) marked.delete(session);
		else marked.add(session);
		const end = endOf(sent ?? event.payload);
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
		if (marked.has(ctx.sessionManager.getSessionId())) refused = true;
	});
}
