/**
 * The folders a session works in, as a carry looks in them for what
 * it names nowhere: the one its log is kept for, the one its pi runs
 * in where the session's record names another, and its quest's
 * scratch.
 */

import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { sessionRegistryDir } from "../quest/sessions/loaded.ts";
import { parseSessionRecord } from "../quest/sessions/session-registry.ts";

/**
 * The folders the session `id` works in, each once: `cwd`, its log's;
 * the one its pi runs in, where its record in `registry` names
 * another; and `scratch`, its quest's. A record that is missing or
 * won't read names no folder, and an id that is no file's name reads
 * none.
 */
export function sessionFolders(
	id: string,
	cwd: string,
	scratch: string,
	registry: string = sessionRegistryDir(),
): string[] {
	return [...new Set([cwd, ...ranInOf(id, registry), scratch])];
}

/** The folder `id`'s pi runs in, where its own record names one. */
function ranInOf(id: string, registry: string): string[] {
	if (basename(id) !== id) return [];
	try {
		const record = parseSessionRecord(
			JSON.parse(readFileSync(join(registry, `${id}.json`), "utf8")),
		);
		return record?.sessionId === id && typeof record.ranIn === "string"
			? [record.ranIn]
			: [];
	} catch {
		// No record, or one that won't read: its log's folder is all
		// that is known of where it works.
		return [];
	}
}
