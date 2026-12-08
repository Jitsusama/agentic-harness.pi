/**
 * Whether the logs a session left on this machine may be renamed.
 *
 * An arrival puts a session's older logs aside so pi opens only the
 * one that came (older-logs.ts). A pi that runs the session writes its
 * log by its path, and a holder that keeps it parked, or a host that
 * keeps it on its roster, starts it again by that path, so a log
 * renamed under any of them leaves a log with no start under the old
 * name, or an empty session. So the arrival asks here first, and
 * renames only where it is known that none is so.
 *
 * Anything short of knowing reads as in use, since a log left where it
 * was is said and costs only what the arrival found, and one renamed
 * under a pi that writes it splits the session's turns between two
 * files.
 *
 * What this can't see: a pi that never writes a record, as one
 * printing or serving RPC; a pi started so lately that it has opened
 * the log and not yet its record; and one started again in place, which
 * parks under no marker. Each needs a pi started on the session here
 * in the moments its arrival runs.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isGone } from "../files/errno.ts";
import { inOwnPidNamespace } from "../process/pid-namespace.ts";
import {
	localProcessDeps,
	type ProcessIdentity,
	type ProcessProbe,
	probeProcess,
} from "../quest/sessions/process-liveness.ts";
import {
	parseSessionRecord,
	type SessionRecord,
} from "../quest/sessions/session-registry.ts";
import { rosterHolds } from "../session/host-holds.ts";
import { isParked } from "../session/park.ts";
import { messageOf } from "./message.ts";

/** How a session's standing here is asked after; a test says otherwise. */
export interface AskingHere {
	/** What this machine says of the process a record names. */
	readonly probe?: (process: ProcessIdentity) => ProcessProbe;
	/** Whether the session is held parked here. */
	readonly parked?: (session: string) => boolean;
	/** Whether a pi host here keeps the session on its roster. */
	readonly hosted?: (session: string) => boolean;
	/** Whether this process is in a pid namespace apart, where it sees none outside it. */
	readonly apart?: boolean;
}

/** Why a log is left where a pi here runs its session. */
export const RUNS_HERE =
	"a pi here runs this session and writes its log by name, so it would make another under the name this one left";

/** Why a log is left where its session is held parked. */
export const PARKED_HERE =
	"this session is held parked here, and its holder starts it again by its log's path, so it would start an empty one";

/** Why a log is left where a pi host keeps its session. */
export const HOSTED_HERE =
	"a pi host here keeps this session on its roster and takes it up again by its log's path, so it would find no log there";

/** How each why ends where it couldn't be told whether a pi here runs the session. */
const UNTOLD = "so whether a pi here runs this session isn't known";

/**
 * Why the logs `session` left on this machine can't be renamed, or
 * nothing where it is known that no pi here writes them and no holder
 * starts them: none holds it parked or on a roster, and it has no
 * record in `registry`, so no pi here loaded it, or its own pi recorded
 * that it ended, or its record names a process this machine says is
 * gone.
 */
export function logInUse(
	session: string,
	registry: string,
	{
		probe = (process) => probeProcess(process, localProcessDeps()),
		parked = (one) => isParked(one),
		hosted = (one) => rosterHolds().has(one),
		apart = inOwnPidNamespace(),
	}: AskingHere = {},
): string | undefined {
	if (parked(session)) return PARKED_HERE;
	// Its host's even while that host is down, whatever pid its record names.
	if (hosted(session)) return HOSTED_HERE;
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
	// Its own pi recorded that it ended; a start since would have opened
	// the record again. One that swapped to another session runs on under
	// the same process, so that process is never asked after.
	if (endedItself(record)) return undefined;
	if (record.process === undefined) {
		// A reader closed it and found no process to ask after either.
		if (record.closedAt !== undefined) return undefined;
		return `its record here names no process, ${UNTOLD}`;
	}
	const found = probe(record.process);
	if (found === "matching") return RUNS_HERE;
	// From a pid namespace apart, a pi outside it reads as gone too.
	if (found === "gone" && apart) {
		return `this process runs where it sees no process outside its own pid namespace, ${UNTOLD}`;
	}
	return found === "gone"
		? undefined
		: `this machine couldn't say whether the process its record names still runs, ${UNTOLD}`;
}

/**
 * Whether `record` was closed by the session's own pi. A reader that
 * finds a process gone closes its record as died or vanished, and has
 * done so to sessions that ran: their pi puts the record right only on
 * its next heartbeat, so those two say nothing certain.
 */
function endedItself(record: SessionRecord): boolean {
	return (
		record.closedAt !== undefined &&
		record.endReason !== "died" &&
		record.endReason !== "vanished"
	);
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
