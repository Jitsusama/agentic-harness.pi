/**
 * The folders a session works in, as a carry looks in them for what
 * it names nowhere: the one its log is kept for, the one its pi runs
 * in where the session's record names another, and its quest's
 * scratch.
 */

import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { sessionRegistryDir } from "../quest/sessions/loaded.ts";
import {
	parseSessionRecord,
	type SessionRecord,
} from "../quest/sessions/session-registry.ts";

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

/**
 * The record this machine keeps of the session `id` in `registry`:
 * nothing where it is missing, won't read or is of another session,
 * or where `id` is no file's name.
 */
export function recordHere(
	id: string,
	registry: string = sessionRegistryDir(),
): SessionRecord | undefined {
	if (basename(id) !== id) return undefined;
	try {
		const record = parseSessionRecord(
			JSON.parse(readFileSync(join(registry, `${id}.json`), "utf8")),
		);
		return record?.sessionId === id ? record : undefined;
	} catch {
		// No record, or one that won't read: nothing is known of it here.
		return undefined;
	}
}

/**
 * The folder `id`'s pi runs in, where its own record names one: with
 * none, its log's folder is all that is known of where it works.
 */
function ranInOf(id: string, registry: string): string[] {
	const ranIn = recordHere(id, registry)?.ranIn;
	return typeof ranIn === "string" ? [ranIn] : [];
}
