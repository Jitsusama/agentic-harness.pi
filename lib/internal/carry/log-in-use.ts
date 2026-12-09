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
 * Where this machine's own look at that process failed, it may run
 * yet, so its word is not enough. One that parks writes its marker,
 * then records that it parked, then stops, so its park is looked at
 * again once its record is read and its process asked after: looked
 * at only before, the marker may not have been there yet, and a record
 * read as open, or one saying it parked, with its process gone by
 * then, would let its log go.
 *
 * Beside why a log is left, the answer says whether a copy of the
 * session here answers its address, or may: every pi on a session
 * answers to it, and a holder or a host starts a kept one again on a
 * steer. An arrival asks that before it steers the session of what it
 * left (older-logs.ts), since told there, the copy here would take the
 * word, or wake on the very log that was left. What couldn't be told
 * of one thing says nothing of the next, so every registry is asked
 * and a copy that answers outranks whatever couldn't be told before
 * it; with none, the first thing that couldn't be told is the why. A
 * roster that couldn't be read is one of those and no copy that may
 * answer: it is every session's on the machine, so read as one it kept
 * each arrival here from telling its session of what it left.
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
 * in the moments its arrival runs. Nor a pi on a Mac whose machine
 * changed time zone since it started, which reads as gone, its start
 * being printed there as local time; nor one of two pis on a session
 * after the other quit, where their record names the one that quit,
 * until its next heartbeat opens their record again; nor a note that the session is moving to a host, which names
 * its log by path as a park does and is asked after by nothing here.
 */

import { readFileSync, type Stats, statSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { oneLine } from "../../mesh/one-line.ts";
import { currentBootToken } from "../boot-token.ts";
import { isGone } from "../files/errno.ts";
import { machineBooted } from "../machine/booted.ts";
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
import { parkedPath } from "../session/park.ts";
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

/** Why a log is left where this machine couldn't say whether the pi that said it ended has stopped. */
const ENDING_UNSEEN =
	"its own pi recorded that it ended and this machine couldn't say whether the process its record names still runs, so it may still be writing its log";

/** How each why ends where it couldn't be told whether a pi here runs the session. */
const UNTOLD = "so whether a pi here runs this session isn't known";

/** Why a session's logs are left where they are. */
export interface LogHeld {
	/** Why, as the arrival says it. */
	readonly why: string;
	/**
	 * Whether a copy of the session here answers its address, or may: a
	 * pi here runs it, or a holder or a host keeps it, or whether a
	 * holder does couldn't be looked at.
	 */
	readonly answers: boolean;
	/**
	 * Whether a pi here runs the session as this is asked, its turns
	 * held from the log it opened: a steer reaches that pi at once,
	 * whatever log stands under its name by then.
	 */
	readonly runs?: true;
}

/** Left, with a copy here that answers the session's address, or may. */
const answered = (why: string): LogHeld => ({ why, answers: true });

/** Left, with a pi here that runs the session and answers its address. */
const running = (why: string): LogHeld => ({ why, answers: true, runs: true });

/** Left for what couldn't be told, with no copy here known to answer. */
const untold = (why: string): LogHeld => ({ why, answers: false });

/**
 * Why the logs of `session` can't be renamed for a park marker that
 * holds it here, or one that couldn't be looked at.
 */
function parkSays(
	session: string,
	{ parked = parkedHere }: AskingHere,
): LogHeld | undefined {
	const held = parked(session);
	if (held === true) return answered(PARKED_HERE);
	if (typeof held === "string") {
		return answered(
			`whether it is held parked here couldn't be looked at (${held}), so whether a holder starts it again by its log's path isn't known`,
		);
	}
	return undefined;
}

/**
 * Why the logs of `session` can't be renamed for what this machine
 * holds of it whatever realm ran it: a park marker, or a place on a
 * host's roster. Parks and rosters are the machine's, so this is asked
 * once however many registries are, and the rosters are read once for
 * both what they keep and which couldn't be read: asked apart, a
 * roster replaced between the two readings could keep a conversation
 * to neither. One that couldn't be read leaves the logs where they
 * are and is no copy known to answer.
 */
function heldHere(session: string, asking: AskingHere): LogHeld | undefined {
	const parked = parkSays(session, asking);
	if (parked !== undefined) return parked;
	const { holds, unread } = (asking.rosters ?? rostersRead)();
	// Its host's even while that host is down, whatever pid its record names.
	if (holds.has(session)) return answered(HOSTED_HERE);
	// One that couldn't be read keeps nothing to `holds`, and may keep it.
	if (unread.length > 0) {
		return untold(
			`a host's roster here couldn't be read (${unread.join(", ")}), so whether a host keeps this session isn't known`,
		);
	}
	return undefined;
}

/**
 * Whether `session` is held parked here, as its marker from this boot
 * says, or why its marker couldn't be looked at: one that is there and
 * can't be read may be a park, where one that isn't there is none. The
 * marker is looked at once: looked at twice, one written between the
 * two looks would read as there and of no boot.
 */
function parkedHere(session: string): boolean | string {
	let marker: Stats;
	try {
		marker = statSync(parkedPath(session));
	} catch (error) {
		return isGone(error) ? false : messageOf(error);
	}
	// Written before this boot, it is no holder of this boot's; a
	// machine that won't say when it booted counts every marker.
	const booted = machineBooted();
	return booted === undefined || marker.mtimeMs >= booted;
}

/**
 * Why the logs of `session` can't be renamed for what its record in
 * `registry` says, or nothing where it has none there, or the record
 * says its pi is gone.
 */
function recordSays(
	session: string,
	registry: string,
	asking: AskingHere,
): LogHeld | undefined {
	let written: string;
	try {
		written = readFileSync(join(registry, `${session}.json`), "utf8");
	} catch (error) {
		// No record here: no pi here has loaded it.
		if (isGone(error)) return undefined;
		return (
			parkSays(session, asking) ??
			untold(
				`its record here couldn't be read (${messageOf(error)}), ${UNTOLD}`,
			)
		);
	}
	const record = recordIn(written);
	if (record === undefined) {
		return (
			parkSays(session, asking) ??
			untold(`its record here is none this harness reads, ${UNTOLD}`)
		);
	}
	const said = processSays(record, asking);
	if (said?.answers) return said;
	// Its pi wrote its marker before it recorded that it parked and
	// stopped, so a marker not there at the look before this record was
	// read is there by now, where it parked at all: whether the record
	// was read saying so, read as open and its process found gone, or
	// couldn't be read at all, which says nothing of when it parked.
	return parkSays(session, asking) ?? said;
}

/**
 * Whether the record of `session` in `registry` names a pi that runs.
 * It asks nothing else: a record that isn't there, can't be read or
 * names no process says of no pi that it runs, and the park is not
 * looked at again.
 */
function runsBy(
	session: string,
	registry: string,
	asking: AskingHere,
): boolean {
	let written: string;
	try {
		written = readFileSync(join(registry, `${session}.json`), "utf8");
	} catch {
		// None there, or none that can be read: it names no pi that runs.
		return false;
	}
	const record = recordIn(written);
	return record !== undefined && processSays(record, asking)?.runs === true;
}

/**
 * Why the logs of the session `record` is of can't be renamed for what
 * it says of its pi, or nothing where it says that pi is gone. A copy
 * here answers the session's address where the process it names runs,
 * whether or not its pi said it ended: two pis on one session share
 * its record, so one that quit closes it under the other's process,
 * which runs on and takes a steer. One that is only ending takes none,
 * and is over in moments; the two can't be told apart from here.
 */
function processSays(
	record: SessionRecord,
	asking: AskingHere,
): LogHeld | undefined {
	const { probe = (process) => probeProcess(process, localProcessDeps()) } =
		asking;
	// Its own pi recorded that it ended; a start since would have opened
	// the record again. One that swapped to another session runs on under
	// the same process, so that process is never asked after.
	const ended = endedItself(record);
	if (ended && record.endReason === "swapped") return undefined;
	// A reader closes only a record that names a process, so one that
	// names none says nothing of whether its pi is gone, closed or not.
	if (record.process === undefined) {
		return ended
			? undefined
			: untold(`its record here names no process, ${UNTOLD}`);
	}
	const found = probe(record.process);
	if (found === "matching") {
		return running(ended ? STILL_ENDING : RUNS_HERE);
	}
	const why = unseenSays(record.process, found, ended, asking);
	return why === undefined ? undefined : untold(why);
}

/**
 * Why the logs of a session can't be renamed where its record names
 * the process `its`, which this machine found `found`, gone or not
 * known, and its pi `ended` by its own word or didn't; nothing where
 * that process is believed gone.
 */
function unseenSays(
	its: ProcessIdentity,
	found: Exclude<ProcessProbe, "matching">,
	ended: boolean,
	{
		space = pidNamespaceHere,
		keepsSpaces = process.platform === "linux",
		boot = currentBootToken,
		host = hostname,
	}: AskingHere,
): string | undefined {
	const named = its.hostId;
	const here = host();
	if (ended) {
		// Its own word that it ended stands wherever nothing shows it
		// running, but a look of this machine's own that failed shows
		// nothing either way. A process under another machine's name can
		// never be asked after here, so there its word is all there is.
		return found === "unknown" && named === here ? ENDING_UNSEEN : undefined;
	}
	if (found === "unknown") {
		return named === here
			? `this machine couldn't say whether the process its record names still runs, ${UNTOLD}`
			: `its record here names a process on ${oneLine(named)} and this machine is ${oneLine(here)}, so that process can't be asked after here and whether a pi here runs this session isn't known`;
	}
	if (ofAnotherBoot(its, boot())) return undefined;
	// Gone, as counted here: believed only of a pid counted here too.
	const asked = space();
	if (asked === undefined && keepsSpaces) {
		return `the pid namespace asked from couldn't be read, ${UNTOLD}`;
	}
	const counted = its.pidSpace;
	if (counted === asked) return undefined;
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
 * in each of `registries` it has no record, so no pi of that realm
 * loaded it, or its own pi recorded that it ended, or its record names
 * a process this machine says is gone. pi's store is the machine's and
 * each realm keeps a registry of its own, so a log may be open in a pi
 * of another realm than the one asking. `unlisted` is why the realms
 * here couldn't all be named, where they couldn't: a realm unseen may
 * hold its record. Every registry is asked, the first copy that
 * answers winning; with none, the why is the first thing that
 * couldn't be told, a roster before a record and a record before the
 * realms unnamed.
 */
export function logInUseAmong(
	session: string,
	registries: readonly string[],
	unlisted?: string,
	asking: AskingHere = {},
): LogHeld | undefined {
	let first = heldHere(session, asking);
	if (first?.answers) {
		// A copy kept here may be run by a pi as well, which its why
		// doesn't say: the records are asked for that alone.
		const runs = registries.some((registry) =>
			runsBy(session, registry, asking),
		);
		return runs ? { ...first, runs: true } : first;
	}
	for (const registry of registries) {
		const said = recordSays(session, registry, asking);
		if (said?.answers) return said;
		first ??= said;
	}
	if (first !== undefined || unlisted === undefined) return first;
	return untold(
		`the realms this machine keeps records for couldn't all be named (${unlisted}), ${UNTOLD}`,
	);
}

/** The looks an arrival makes at what holds a session's logs, kept for what it tells afterwards. */
export interface LooksKept {
	/** Why the logs of `session` are left, as an arrival asks it (arrive.ts). */
	readonly inUse: (session: string) => string | undefined;
	/** Whether the arrival asked that yet, of any session. */
	readonly looked: () => boolean;
	/**
	 * Whether any look said a copy here answers, or couldn't be made;
	 * where none was made yet, `session` is looked at now.
	 */
	readonly answered: (session: string) => boolean;
	/**
	 * Whether any look so far said a pi here runs the session, or
	 * couldn't be made. It makes no look itself: ask `answered` first.
	 */
	readonly runs: () => boolean;
}

/**
 * Asks `look` for an arrival, keeping whether any answer said a copy
 * of the session here answers its address, or may. A look that throws
 * saw no park, no roster and no record, so a copy may answer for all
 * it says: it counts as one, and its fault is passed on to the
 * arrival, which leaves the logs and says it. An arrival that placed
 * no log of the session, or whose done file names another, asks
 * nothing of its logs, so nothing was kept: asked then whether a copy
 * answers, the look is made, and one that throws is a copy that may.
 */
export function keepingLooks(
	look: (session: string) => LogHeld | undefined,
): LooksKept {
	let answered = false;
	let runs = false;
	let looked = false;
	const inUse = (session: string): string | undefined => {
		looked = true;
		let held: LogHeld | undefined;
		try {
			held = look(session);
		} catch (error) {
			// Nothing was seen, so nothing says no copy here answers, or runs.
			answered = true;
			runs = true;
			throw error;
		}
		if (held?.answers) answered = true;
		if (held?.runs) runs = true;
		return held?.why;
	};
	return {
		inUse,
		looked: () => looked,
		answered: (session) => {
			if (!looked) {
				try {
					inUse(session);
				} catch {
					// Counted above as a copy that may answer.
				}
			}
			return answered;
		},
		runs: () => runs,
	};
}

/** What an arrival knows, as it ends, of a copy of its session here. */
export interface CopyHere {
	/** Whether a copy here answers the session's address, or may. */
	readonly answered: boolean;
	/** Whether a pi here runs it, or may. */
	readonly runs: boolean;
	/** Whether the arrival asked what holds the session's logs. */
	readonly looked: boolean;
	/** Whether the arrival came whole. */
	readonly whole: boolean;
	/** How many older logs of it were left where they were. */
	readonly left: number;
	/** How many places in pi's store couldn't be looked at for one. */
	readonly unseen: number;
}

/**
 * Whether a copy of the session here that answers its address may be
 * on another log than the one that came, so that a steer would be
 * taken there in its place and is withheld. A pi that runs it holds
 * the turns of the log it opened, whatever stands under that name by
 * now, so it is on another always. A copy only woken is started on
 * its log's path, and is on the one that came where every older log
 * was put aside: that is known only of an arrival that came whole,
 * asked what holds the logs, left none where it was and found no
 * place it couldn't look at. One that didn't come whole may have
 * asked and then heard a stop before it listed a single log, so it
 * knows of none left without having looked for one.
 */
export function onAnotherLog(copy: CopyHere): boolean {
	return (
		copy.answered &&
		(copy.runs ||
			!copy.looked ||
			!copy.whole ||
			copy.left > 0 ||
			copy.unseen > 0)
	);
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

/**
 * The record `written` holds, or nothing where it is no record, or
 * names a process in no shape this reads: a record is another tool's
 * to write, or a hand's, and a boot that is no name would read as
 * another boot, and its process as gone.
 */
function recordIn(written: string): SessionRecord | undefined {
	let record: SessionRecord | undefined;
	try {
		record = parseSessionRecord(JSON.parse(written));
	} catch {
		// No JSON: no record.
		return undefined;
	}
	if (record?.process === undefined) return record;
	return namesAProcess(record.process) ? record : undefined;
}

/** Whether `value` is a process as a record names one. */
function namesAProcess(value: unknown): boolean {
	if (typeof value !== "object" || value === null) return false;
	const { hostId, pid, startToken, bootToken, pidSpace } = value as Record<
		string,
		unknown
	>;
	const { startTicks } = value as Record<string, unknown>;
	return (
		typeof hostId === "string" &&
		typeof startToken === "string" &&
		startToken !== "" &&
		(startTicks === undefined ||
			(typeof startTicks === "number" &&
				Number.isInteger(startTicks) &&
				startTicks >= 0)) &&
		typeof pid === "number" &&
		Number.isInteger(pid) &&
		pid > 0 &&
		(bootToken === undefined ||
			(typeof bootToken === "string" && bootToken !== "")) &&
		(pidSpace === undefined || typeof pidSpace === "string")
	);
}
