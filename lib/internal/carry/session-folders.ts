/**
 * The folders a session works in, as a carry looks in them for what
 * it names nowhere: the one its log is kept for, the one its pi runs
 * in where the session's record names another, and its quest's
 * scratch.
 */

import { sessionRegistryDir } from "../quest/sessions/loaded.ts";

/**
 * The folders the session `id` works in, each once: `cwd`, its log's;
 * the one its pi runs in, where its record in `registry` names
 * another; and `scratch`, its quest's. A record that is missing or
 * won't read names no folder, and an id that is no file's name reads
 * none.
 */
export function sessionFolders(
	_id: string,
	_cwd: string,
	_scratch: string,
	_registry: string = sessionRegistryDir(),
): string[] {
	return [];
}
