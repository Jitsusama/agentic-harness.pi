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
 * none, and on a machine that keeps namespaces reads as not known, as
 * does any record where the namespace asked from can't be read. A
 * boot's end takes every process with it, whichever namespace counted
 * it, so a process of another boot than this one is gone all the same.
 *
 * A pi writes that it ended before it stops, so its word is believed
 * unless the process it names still runs: one told to end has moments
 * left in which it may add to its log. That is seen only from the
 * namespace its pid was counted in; from another, its word stands.
 *
 * A record names the machine by the name it had as its pi started, and
 * a process under another name than this machine has now can't be
 * asked after here, whatever boot it names: the record may be another
 * machine's. Its why says both names.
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

import { readFileSync, statSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { oneLine } from "../../mesh/one-line.ts";
import { currentBootToken } from "../boot-token.ts";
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
import { type RostersRead, rostersRead } from "../session/host-holds.ts";
import { isParked, parkedPath } from "../session/park.ts";
import { messageOf } from "./message.ts";

/** How a session's standing here is asked after; a test says otherwise. */
export interface AskingHere {
	/** What this machine says of the process a record names. */
	readonly probe?: (process: ProcessIdentity) => ProcessProbe;
	/**
	 * Whether the session is held parked here, or why that couldn't be
	 * looked at.
	 */
	readonly parked?: (session: string) => boolean | string;
	/**
	 * What the pi hosts here keep on their rosters and which rosters
	 * couldn't be read, from one reading of them.
	 */
	readonly rosters?: () => RostersRead;
	/** This machine's name, as a record names the machine its pi ran on. */
	readonly host?: () => string;
	/** The pid namespace asked from, as Linux names it, or none where none is read. */
	readonly space?: () => string | undefined;
	/** Whether this machine counts its processes in pid namespaces, as Linux does. */
	readonly keepsSpaces?: boolean;
	/** The boot asked from, or none where it can't be read. */
	readonly boot?: () => string | undefined;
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

/** Why a log is left where the pi that said it ended hasn't stopped yet. */
const STILL_ENDING =
	"its own pi recorded that it ended and the process its record names still runs, so it may still be writing its log";

/** How each why ends where it couldn't be told whether a pi here runs the session. */
const UNTOLD = "so whether a pi here runs this session isn't known";

/**
 * Why the logs of `session` can't be renamed for what this machine
 * holds of it whatever realm ran it: a park marker, or a place on a
 * host's roster. Parks and rosters are the machine's, so this is asked
 * once however many registries are, and the rosters are read once for
 * both what they keep and which couldn't be read: asked apart, a
 * roster replaced between the two readings could keep a conversation
 * to neither.
 */
function heldHere(
	session: string,
	{ parked = parkedHere, rosters = rostersRead }: AskingHere,
): string | undefined {
	const held = parked(session);
	if (held === true) return PARKED_HERE;
	if (typeof held === "string") {
		return `whether it is held parked here couldn't be looked at (${held}), so whether a holder starts it again by its log's path isn't known`;
	}
	const { holds, unread } = rosters();
	// Its host's even while that host is down, whatever pid its record names.
	if (holds.has(session)) return HOSTED_HERE;
	// One that couldn't be read keeps nothing to `holds`, and may keep it.
	if (unread.length > 0) {
		return `a host's roster here couldn't be read (${unread.join(", ")}), so whether a host keeps this session isn't known`;
	}
	return undefined;
}

/**
 * Whether `session` is held parked here, as its marker from this boot
 * says, or why its marker couldn't be looked at: one that is there and
 * can't be read may be a park, where one that isn't there is none.
 */
function parkedHere(session: string): boolean | string {
	if (isParked(session)) return true;
	try {
		statSync(parkedPath(session));
	} catch (error) {
		return isGone(error) ? false : messageOf(error);
	}
	// There, and written before this boot: no holder of this boot's.
	return false;
}

/**
 * Why the logs of `session` can't be renamed for what its record in
 * `registry` says, or nothing where it has none there, or the record
 * says its pi is gone.
 */
function recordSays(
	session: string,
	registry: string,
	{
		probe = (process) => probeProcess(process, localProcessDeps()),
		space = pidNamespaceHere,
		keepsSpaces = process.platform === "linux",
		boot = currentBootToken,
		host = hostname,
	}: AskingHere,
): string | undefined {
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
	const ended = endedItself(record);
	if (ended && record.endReason === "swapped") return undefined;
	// A reader closes only a record that names a process, so one that
	// names none says nothing of whether its pi is gone, closed or not.
	if (record.process === undefined) {
		return ended ? undefined : `its record here names no process, ${UNTOLD}`;
	}
	const found = probe(record.process);
	if (found === "matching") return ended ? STILL_ENDING : RUNS_HERE;
	// Its own word that it ended stands wherever nothing shows it running.
	if (ended) return undefined;
	if (found === "unknown") {
		const named = record.process.hostId;
		const here = host();
		return named === here
			? `this machine couldn't say whether the process its record names still runs, ${UNTOLD}`
			: `its record here names a process on ${oneLine(named)} and this machine is ${oneLine(here)}, so that process can't be asked after here and whether a pi here runs this session isn't known`;
	}
	if (ofAnotherBoot(record.process, boot())) return undefined;
	// Gone, as counted here: believed only of a pid counted here too.
	const here = space();
	if (here === undefined && keepsSpaces) {
		return `the pid namespace asked from couldn't be read, ${UNTOLD}`;
	}
	const counted = record.process.pidSpace;
	if (counted === here) return undefined;
	return counted === undefined
		? `its record here doesn't say which pid namespace its process was counted in, ${UNTOLD}`
		: `the process its record names was counted in another pid namespace than the one asked from, ${UNTOLD}`;
}

/**
 * Whether `named` is known to be of another boot than `here`, which
 * needs both said: a record from before boots were kept, or a machine
 * whose boot can't be read, is no evidence of one.
 */
function ofAnotherBoot(
	named: ProcessIdentity,
	here: string | undefined,
): boolean {
	return (
		named.bootToken !== undefined &&
		here !== undefined &&
		named.bootToken !== here
	);
}

/**
 * Why the logs `session` left here can't be renamed, or nothing where
 * it is known that no pi here writes them and no holder starts them:
 * none holds it parked or on a roster, every roster here was read, and
 * in each of `registries`, asked in turn with the first why winning,
 * it has no record, so no pi of that realm loaded it, or its own pi
 * recorded that it ended, or its record names a process this machine
 * says is gone. pi's store is the machine's and each realm keeps a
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
	const held = heldHere(session, asking);
	if (held !== undefined) return held;
	for (const registry of registries) {
		const why = recordSays(session, registry, asking);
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
