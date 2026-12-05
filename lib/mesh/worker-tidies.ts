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
 * Ok names no kind, so the session goes on sweeping all of it: the
 * node answers a line it can't read as an ask in those words and keeps
 * the connection (mycelium's src/node/worker/mod.rs, read 5 December).
 * A kind this harness doesn't know is one it sweeps nothing of, and is
 * passed over.
 *
 * The answer is about the node's own store and names no folder. A
 * worker socket alone doesn't say a session's folder is that store: a
 * pi given a state folder of its own keeps what its link hears there,
 * and the node never comes by. So the answer is heeded only for a
 * folder another account keeps, as the node's store is on a room
 * ({@link keptByAnother}); a folder this account made is its own to
 * sweep, whatever the node says of its store.
 */

import { statSync } from "node:fs";
import { isRecord } from "../internal/record.ts";

/** The kinds of file in the messages' folder a sweep lets go of. */
export const TIDY_KINDS = ["messages", "markers", "staged"] as const;

/** One kind of file a sweep lets go of, as a node names it. */
export type TidyKind = (typeof TIDY_KINDS)[number];

/**
 * Whether `folder` is kept by another account than this process's, as
 * a room's mesh store is its node's: false for one this account owns,
 * one that isn't there, and where the platform names no account.
 */
export function keptByAnother(
	folder: string,
	account: () => number | undefined = () => process.getuid?.(),
): boolean {
	const self = account();
	if (self === undefined) return false;
	try {
		return statSync(folder).uid !== self;
	} catch {
		// No folder: nothing of anybody's to leave.
		return false;
	}
}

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
