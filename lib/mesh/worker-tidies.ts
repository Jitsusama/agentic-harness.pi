/**
 * What a node says it tidies of the mesh's folder, split from
 * worker-link.ts, which holds the link.
 *
 * On a room the node keeps the mesh's store and writes most of what
 * the messages' folder holds, so since mycelium#974 it tidies that
 * folder itself, at its start and each hour: old messages move to their
 * day's folder and go after a week, and with them the read markers and
 * the writes staged and never renamed. Every session there swept the
 * same folder too (retention.ts), each listing all of it on its own
 * thread to find what the node had already taken.
 *
 * So a session asks, on the connection that holds its presence, what
 * the node tidies: `{"Tidies": {}}`, answered
 * `{"Ok": {"Tidies": {"kinds": ["messages", "markers", "staged"]}}}`.
 * Each kind named is the node's, and the session's sweep leaves it; any
 * kind not named stays the session's. A node from before the ask
 * answers that it is no ask of the worker socket, and anything but that
 * Ok names no kind, so the session goes on sweeping all of it. A kind
 * this harness doesn't know is one it sweeps nothing of, and is passed
 * over.
 */

import { isRecord } from "../internal/record.ts";

/** The kinds of file in the messages' folder a sweep lets go of. */
export const TIDY_KINDS = ["messages", "markers", "staged"] as const;

/** One kind of file a sweep lets go of, as a node names it. */
export type TidyKind = (typeof TIDY_KINDS)[number];

/**
 * The kinds a reply to the ask names as the node's, each once: none for
 * a refusal, a reply that doesn't read, or an Ok that is another's.
 */
export function tidiesIn(line: string): TidyKind[] {
	let reply: unknown;
	try {
		reply = JSON.parse(line);
	} catch {
		return [];
	}
	const ok = isRecord(reply) ? reply.Ok : undefined;
	const tidies = isRecord(ok) ? ok.Tidies : undefined;
	const kinds = isRecord(tidies) ? tidies.kinds : undefined;
	if (!Array.isArray(kinds)) return [];
	return TIDY_KINDS.filter((kind) => kinds.includes(kind));
}
