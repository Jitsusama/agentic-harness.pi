/**
 * This machine's own word on whether a session has ended, as a sign
 * the tree sweep counts by (lib/core/work/unknown-here.ts): read from
 * the folders pi keeps its logs in, the park markers and the sessions
 * the sweep already holds live.
 */

import type { UseSigns } from "../../lib/core/work/in-use.ts";
import { sessionsFolder } from "../../lib/internal/logs/recall-lines.ts";
import { sessionsDir } from "../../lib/internal/paths.ts";
import { notEndedHere } from "../../lib/internal/session/ended-here.ts";
import { parkedSessionsRead } from "../../lib/internal/session/park.ts";

/**
 * The folders a session's log may lie under: the one pi is told to
 * keep them in and the account's own, both, since a sweeper's
 * variables may name another folder than its hosts' do.
 */
export function logFolders(
	env: Record<string, string | undefined> = process.env,
): string[] {
	const told = sessionsFolder(env);
	const own = sessionsDir(env.HOME || undefined);
	return told === undefined || told === own ? [own] : [told, own];
}

/** The sessions a park marker names, or nothing where none can be listed. */
function parkedOf(parks: string | undefined): ReadonlySet<string> | undefined {
	const named = parkedSessionsRead(parks);
	return named === undefined ? undefined : new Set(named);
}

/**
 * The sign: why each session asked of can't be counted ended here.
 * `live` names the sessions on the mesh now and those nobody closed,
 * as the sweep's own sign of them does.
 */
export function endedHereSign(
	live: () => Promise<ReadonlySet<string>>,
	reading: {
		readonly folders?: readonly string[];
		readonly parks?: string;
		readonly now?: () => number;
	} = {},
): Required<Pick<UseSigns, "notEndedHere">> {
	return {
		notEndedHere: async (sessions) =>
			notEndedHere(sessions, {
				folders: reading.folders ?? logFolders(),
				now: reading.now?.() ?? Date.now(),
				live: await live(),
				parked: parkedOf(reading.parks),
			}),
	};
}
