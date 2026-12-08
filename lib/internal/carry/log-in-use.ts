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
 * A pid names a process only among those counted with it, and a cloud
 * room's pi is pid 2 in a namespace of its own: asked after from the
 * machine's own, that pid is another process, which reads as gone. So
 * a process is believed gone only where its record says it was counted
 * in the namespace asked from. A record an older harness wrote says
 * none, and on a machine that keeps namespaces reads as not known.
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
import { pidNamespaceHere } from "../process/pid-namespace.ts";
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
import { rosterHolds, rostersUnread } from "../session/host-holds.ts";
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
	/** The host rosters here that are there and couldn't be read, by name. */
	readonly unread?: () => readonly string[];
	/** The pid namespace asked from, as Linux names it, or none where there are none. */
	readonly space?: () => string | undefined;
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
 * starts them: none holds it parked or on a roster, every roster here
 * was read, and it has no record in `registry`, so no pi of that realm
 * loaded it, or its own pi recorded that it ended, or its record names
 * a process this machine says is gone. Each realm here keeps a
 * registry of its own, and the caller asks of each.
 */
export function logInUse(
	session: string,
	registry: string,
	{
		probe = (process) => probeProcess(process, localProcessDeps()),
		parked = (one) => isParked(one),
		hosted = (one) => rosterHolds().has(one),
		unread = rostersUnread,
		space = pidNamespaceHere,
	}: AskingHere = {},
): string | undefined {
	if (parked(session)) return PARKED_HERE;
	// Its host's even while that host is down, whatever pid its record names.
	if (hosted(session)) return HOSTED_HERE;
	// One that couldn't be read keeps nothing to `hosted`, and may keep it.
	const rosters = unread();
	if (rosters.length > 0) {
		return `a host's roster here couldn't be read (${rosters.join(", ")}), so whether a host keeps this session isn't known`;
	}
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
	// A reader closes only a record that names a process, so one that
	// names none says nothing of whether its pi is gone, closed or not.
	if (record.process === undefined) {
		return `its record here names no process, ${UNTOLD}`;
	}
	const found = probe(record.process);
	if (found === "matching") return RUNS_HERE;
	if (found === "unknown") {
		return `this machine couldn't say whether the process its record names still runs, ${UNTOLD}`;
	}
	// Gone, as counted here: believed only of a pid counted here too.
	const here = space();
	const counted = record.process.pidSpace;
	if (counted === here) return undefined;
	return counted === undefined
		? `its record here doesn't say which pid namespace its process was counted in, ${UNTOLD}`
		: `the process its record names was counted in another pid namespace than the one asked from, ${UNTOLD}`;
}

/**
 * Why the logs `session` left here can't be renamed, asked of each of
 * `registries` in turn, the first why winning, or nothing where none
 * says one. pi's store is the machine's and each realm keeps a
 * registry of its own, so a log may be open in a pi of another realm
 * than the one asking. `unlisted` is why the realms here couldn't all
 * be named, where they couldn't: a realm unseen may hold its record.
 */
export function logInUseAmong(
	session: string,
	registries: readonly string[],
	unlisted?: string,
	asking: AskingHere = {},
): string | undefined {
	if (unlisted !== undefined) {
		return `the realms this machine keeps records for couldn't all be named (${unlisted}), ${UNTOLD}`;
	}
	for (const registry of registries) {
		const why = logInUse(session, registry, asking);
		if (why !== undefined) return why;
	}
	return undefined;
}

/**
 * Whether `record` was closed by the session's own pi, which is so
 * only of the endings a pi writes of itself. A reader that finds a
 * process gone closes its record as died or vanished, and has done so
 * to sessions that ran: their pi puts the record right only on its
 * next heartbeat, so those two say nothing certain, and nor does a
 * record closed with no reason, or with one named since this was
 * written.
 */
function endedItself(record: SessionRecord): boolean {
	return (
		record.closedAt !== undefined &&
		record.endReason !== undefined &&
		OWN_ENDINGS.has(record.endReason)
	);
}

/** The endings a session's own pi records of itself. */
const OWN_ENDINGS: ReadonlySet<string> = new Set([
	"quit",
	"swapped",
	"signalled",
	"parked",
]);

/** The record `written` holds, or nothing where it is no record. */
function recordIn(written: string) {
	try {
		return parseSessionRecord(JSON.parse(written));
	} catch {
		// No JSON: no record.
		return undefined;
	}
}
