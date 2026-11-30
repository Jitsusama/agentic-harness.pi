/**
 * What will wake a session that rests `Blocked:` or `Waiting:` once
 * what it waits on happens: its own jobs and held calls, then what the
 * mesh and the rest say on the bus, which may count a peer its resting
 * line names.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { askWakers } from "../../lib/internal/session/wakers.ts";
import { findJobHost } from "../../lib/jobs/index.ts";

/**
 * The wakers of `session`, given how many of its calls are held for the
 * user and the line it rests on, or nothing, said as unknown, without a
 * session.
 */
export function wakersOf(
	events: ExtensionAPI["events"],
	session: string | undefined,
	held: number,
	line: string | undefined,
): readonly string[] | undefined {
	if (!session) return undefined;
	const jobs = findJobHost(events)?.pending?.() ?? 0;
	const known = [
		...(jobs > 0 ? [`${jobs} background ${jobs === 1 ? "job" : "jobs"}`] : []),
		...(held > 0
			? [`${held} ${held === 1 ? "call" : "calls"} held for the user`]
			: []),
	];
	return askWakers(events, session, known, line);
}
