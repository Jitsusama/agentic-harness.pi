/**
 * Whether the logs a session left on this machine may be renamed.
 *
 * An arrival puts a session's older logs aside so pi opens only the
 * one that came (older-logs.ts). A pi that runs the session writes its
 * log by its path, and a holder that keeps it parked starts it again by
 * that path, so a log renamed under either leaves a log with no start
 * under the old name, or an empty session. So the arrival asks here
 * first, and renames only where it is known that neither is so.
 *
 * Anything short of knowing reads as in use, since a log left where it
 * was is said and costs only what the arrival found, and one renamed
 * under a pi that writes it splits the session's turns between two
 * files. What this can't see: a pi that never writes a record, as one
 * printing or serving RPC.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isGone } from "../files/errno.ts";
import {
	localProcessDeps,
	type ProcessIdentity,
	type ProcessProbe,
	probeProcess,
} from "../quest/sessions/process-liveness.ts";
import { parseSessionRecord } from "../quest/sessions/session-registry.ts";
import { isParked } from "../session/park.ts";
import { messageOf } from "./message.ts";

/** How a session's standing here is asked after; a test says otherwise. */
export interface AskingHere {
	/** What this machine says of the process a record names. */
	readonly probe?: (process: ProcessIdentity) => ProcessProbe;
	/** Whether the session is held parked here. */
	readonly parked?: (session: string) => boolean;
}

/** Why a log is left where a pi here runs its session. */
export const RUNS_HERE =
	"a pi here runs this session and writes its log by name, so it would make another under the name this one left";

/** Why a log is left where its session is held parked. */
export const PARKED_HERE =
	"this session is held parked here, and its holder starts it again by its log's path, so it would start an empty one";

/** How each why ends where it couldn't be told whether a pi here runs the session. */
const UNTOLD = "so whether a pi here runs this session isn't known";

/**
 * Why the logs `session` left on this machine can't be renamed, or
 * nothing where it is known that no pi here writes them and no holder
 * starts them: it has no record in `registry`, so no pi here loaded it,
 * or its record says it ended, or names a process this machine says is
 * gone.
 */
export function logInUse(
	session: string,
	registry: string,
	{
		probe = (process) => probeProcess(process, localProcessDeps()),
		parked = (one) => isParked(one),
	}: AskingHere = {},
): string | undefined {
	if (parked(session)) return PARKED_HERE;
	let written: string;
	try {
		written = readFileSync(join(registry, `${session}.json`), "utf8");
	} catch (error) {
		// No record here: no pi here has loaded it.
		if (isGone(error)) return undefined;
		return `its record here couldn't be read (${messageOf(error)}), ${UNTOLD}`;
	}
	const record = recordIn(written);
	if (record === undefined) {
		return `its record here is none this harness reads, ${UNTOLD}`;
	}
	// Closed by its own pi as it ended, or by a reader that found its
	// process gone; a start since would have opened it again.
	if (record.closedAt !== undefined) return undefined;
	if (record.process === undefined) {
		return `its record here names no process, ${UNTOLD}`;
	}
	const found = probe(record.process);
	if (found === "matching") return RUNS_HERE;
	return found === "gone"
		? undefined
		: `this machine couldn't say whether the process its record names still runs, ${UNTOLD}`;
}

/** The record `written` holds, or nothing where it is no record. */
function recordIn(written: string) {
	try {
		return parseSessionRecord(JSON.parse(written));
	} catch {
		// No JSON: no record.
		return undefined;
	}
}
