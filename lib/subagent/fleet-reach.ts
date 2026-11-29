/**
 * Where a session's fleets keep their reports, and which of those run
 * folders are its own: what a strict parent may read of pi's state.
 *
 * A fleet's answer names each job's report under the fleet's run
 * folder, in pi's state, which the strict profile keeps from the
 * session's commands and from pi's file tools alike. So a strict parent
 * couldn't read the reports its own fleet had just written (on 28
 * November, two fleets finished 4/4 with every report unread), and ran
 * the fleet again with each job writing into its tree. The parent's
 * read reach gains the run folders the fleet ledger names under its
 * own session, read-only, and nothing else of the state folder: not
 * another session's runs, not a review round's transcripts, not the
 * ledger itself.
 *
 * Read rather than the reports moved under a folder the parent reaches,
 * since every folder a strict command reaches it may also write, or
 * every other strict session reaches as well: its supervisor reads its
 * instructions from the run folder, and a parent that could write there
 * could rewrite them.
 *
 * Since the ledger decides whose a run folder is, a fleet claims its run
 * id before it starts (`claimFleetRun`), by creating its record only
 * where none is: of two sessions naming one run id at once, exactly one
 * holds it, and the other starts nothing.
 *
 * Synchronous where the sandbox asks, since it asks as it wraps each
 * command and checks each file tool's call, both of which answer at
 * once. So each record is read once a process: on 28 November one
 * machine's ledger held 1,970 records, 7.7 MB, and reading them all took
 * 229 ms, at every strict command and every file tool's read, where the
 * strict profile otherwise costs 20 to 35 ms. Another session may not
 * take a run id whose record or folder is there (`anotherSessionsRun`),
 * so a record another session's stays so for as long as its file is
 * listed. One the sweep removed, folder and all, may be named again by
 * anyone, so the few records that read as this session's are read again
 * at each ask, and the one a fleet of this process claims is forgotten
 * as it does.
 *
 * What was read is kept for the whole process (`processGlobal`), not for
 * this module: pi loads each extension as a module of its own, so the
 * sandbox's copy and the subagent tool's would otherwise each keep their
 * own, each pay the cold read, and a name the tool forgot as it claimed
 * it would still read as the last session's to the sandbox.
 */

import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { link, mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { stateDir } from "../internal/paths.ts";
import { processGlobal } from "../internal/process/process-global.ts";
import { ReviewerArtifactsStore } from "./artifacts.ts";
import { isAlreadyThere, safeSegment } from "./errno.ts";
import type { FleetRun } from "./fleet.ts";

/** Where the subagent tool keeps its fleets' run folders and ledger. */
export function fleetStateDir(): string {
	return stateDir("subagent-workflow");
}

/** Where the fleet ledger is kept, under the fleets' state folder. */
export function fleetLedgerDir(state: string): string {
	return join(state, "fleets");
}

/** The session a ledger record names, as far as this reads one. */
function sessionOfRecord(text: string): { id: string; session?: string } {
	const record: unknown = JSON.parse(text);
	if (typeof record !== "object" || record === null) {
		throw new Error("not a fleet record");
	}
	const { id, session } = record as Record<string, unknown>;
	if (typeof id !== "string") throw new Error("not a fleet record");
	return typeof session === "string" ? { id, session } : { id };
}

/** What a ledger file was read to say: whose run, and its run id. */
interface Read {
	readonly id: string;
	readonly session?: string;
}

/** What this process keeps of the ledgers it has read and written. */
interface Kept {
	/**
	 * What each ledger's files said, by ledger folder and file name. Only
	 * a record that read is kept, so one caught half written is read
	 * again.
	 */
	readonly readByLedger: Map<string, Map<string, Read>>;
	/**
	 * The ledger files a claim of this process couldn't write, with the
	 * session that claimed each: its run folder then has no record, which
	 * would read as nobody's, so that session alone may claim it again.
	 */
	readonly unwritten: Map<string, string | undefined>;
}

/** One for the process, whichever copy of this module asks. */
const kept = processGlobal<Kept>(
	"agentic-harness.subagent.fleet-reach.v1",
	() => ({ readByLedger: new Map(), unwritten: new Map() }),
);

/**
 * What one ledger file says of whose run it holds, read once and kept
 * while the file is listed; undefined while it won't read, or when its
 * name isn't the one its own id gives, so a file put there under
 * another name reaches no folder but its own.
 */
function readOf(
	ledger: string,
	file: string,
	known: Map<string, Read>,
): Read | undefined {
	const held = known.get(file);
	if (held !== undefined) return held;
	try {
		const record = sessionOfRecord(readFileSync(join(ledger, file), "utf8"));
		if (file !== `${safeSegment(record.id)}.json`) return undefined;
		known.set(file, record);
		return record;
	} catch {
		// Gone since the listing, or half written: read again next time.
		return undefined;
	}
}

/**
 * The run folders of the fleets `session` dispatched, as the ledger
 * under `state` holds them: for as long as the ledger keeps a fleet,
 * which is as long as the sweep keeps its folder. None for a session
 * not known, and a record that won't read gives none.
 */
export function ownFleetRuns(
	session: string | undefined,
	state: string = fleetStateDir(),
): string[] {
	if (session === undefined || session === "") return [];
	const ledger = fleetLedgerDir(state);
	let files: string[];
	try {
		files = readdirSync(ledger);
	} catch {
		// No ledger at all, as for a session that never ran a fleet.
		return [];
	}
	const known = kept.readByLedger.get(ledger) ?? new Map<string, Read>();
	kept.readByLedger.set(ledger, known);
	const listed = new Set(files);
	// A record the sweep removed reaches nothing, and is forgotten.
	for (const file of known.keys()) if (!listed.has(file)) known.delete(file);
	const store = new ReviewerArtifactsStore(state);
	const runs: string[] = [];
	for (const file of files) {
		if (!file.endsWith(".json")) continue;
		// What reached this session's folder is checked again each time.
		if (known.get(file)?.session === session) known.delete(file);
		const record = readOf(ledger, file, known);
		if (record?.session === session) {
			runs.push(store.rootPaths(record.id).runDir);
		}
	}
	return runs;
}

/** Whose a run id is, as its ledger record and run folder say. */
type Standing = "free" | "own" | "another" | "unrecorded";

/**
 * Whose `runId` is to `session`: free with neither record nor folder,
 * its own by a record naming it, another's by a record naming anyone
 * else or no one, or one that won't read, and unrecorded with a folder
 * and no record to say whose. What this process kept of the record is
 * forgotten first, since a claim is about to write it anew.
 */
function standingOf(
	runId: string,
	session: string | undefined,
	state: string,
): Standing {
	const ledger = fleetLedgerDir(state);
	const file = `${safeSegment(runId)}.json`;
	kept.readByLedger.get(ledger)?.delete(file);
	let text: string | undefined;
	try {
		text = readFileSync(join(ledger, file), "utf8");
	} catch {
		text = undefined;
	}
	if (text === undefined) {
		const folder = new ReviewerArtifactsStore(state).rootPaths(runId).runDir;
		return existsSync(folder) ? "unrecorded" : "free";
	}
	try {
		return sessionOfRecord(text).session === session ? "own" : "another";
	} catch {
		return "another";
	}
}

/**
 * Whether a fleet run named `runId` would share another session's run
 * folder: the ledger holds it under another session, or a record that
 * won't read, or its folder is there with no record to say whose it is.
 * A fleet the session named so would write its reports beside that
 * session's, and its strict parent would read them.
 */
export function anotherSessionsRun(
	runId: string,
	session: string | undefined,
	state: string = fleetStateDir(),
): boolean {
	const standing = standingOf(runId, session, state);
	return standing === "another" || standing === "unrecorded";
}

/** How a fleet's claim on its run id turned out. */
export type FleetClaim =
	/** The run id is this session's: its record was made, or was its already. */
	| { readonly claimed: true }
	/** The run id is another session's, or a folder nobody's record holds. */
	| { readonly refused: string }
	/**
	 * No record could be written, for a reason other than another's
	 * being there. The fleet goes on, but its folder is no strict
	 * parent's to read, and the same session may claim it again.
	 */
	| { readonly unwritten: string };

/** What a claim writes: an open fleet of the session's, before its jobs start. */
export interface ClaimedRun {
	readonly id: string;
	readonly jobs: readonly string[];
	readonly startedAt: string;
	/**
	 * Who waits on it, as the ledger names an owner, so the sweep settles a
	 * claim whose fleet never started once that owner is gone, as it does
	 * any open fleet's. Absent where the machine won't say, as there.
	 */
	readonly owner?: FleetRun["owner"];
}

/**
 * Claim `run`'s id for `session` before its fleet starts, by creating
 * its ledger record only where none is (`wx`), so of two sessions
 * claiming one id at once exactly one makes it and the other is refused,
 * where a check and a later write left seconds between for both to pass.
 * A record of this same session's goes on, as a fleet run again under
 * its own name does. The record is the ledger's own shape, open, so the
 * fleet tool's fuller record replaces it, and the sweep reads it as any
 * other. It is written whole to a file of its own first and only then
 * linked in under its name, which fails where one is there, so no reader
 * ever finds a claim half written, and a write that fails leaves nothing
 * under the name.
 */
export async function claimFleetRun(
	run: ClaimedRun,
	session: string | undefined,
	state: string = fleetStateDir(),
): Promise<FleetClaim> {
	const ledger = fleetLedgerDir(state);
	const path = join(ledger, `${safeSegment(run.id)}.json`);
	const refused = {
		refused: `${run.id} names another session's fleet run, or a run folder no session's ledger holds; name another or leave runId out.`,
	};
	const standing = standingOf(run.id, session, state);
	if (standing === "another") return refused;
	if (standing === "own") return { claimed: true };
	// A folder with no record is nobody's to take, but for the session
	// whose own claim on it couldn't be written.
	const itsOwn =
		kept.unwritten.has(path) && kept.unwritten.get(path) === session;
	if (standing === "unrecorded" && !itsOwn) return refused;
	const record = {
		id: run.id,
		startedAt: run.startedAt,
		jobs: run.jobs,
		open: true,
		...(session ? { session } : {}),
		...(run.owner === undefined ? {} : { owner: run.owner }),
	};
	const unwritten = (error: unknown): FleetClaim => {
		kept.unwritten.set(path, session);
		const said = error instanceof Error ? error.message : String(error);
		return {
			unwritten: `${run.id} couldn't be written to the fleet ledger (${said}), so a strict parent can't read its reports; the same session may name it again.`,
		};
	};
	try {
		await mkdir(ledger, { recursive: true });
	} catch (error) {
		// Apart from the write, whose EEXIST alone says another claim won.
		return unwritten(error);
	}
	// Hidden and not `.json`, so the ledger's readers pass it by, and
	// named at random, since two claims in one process share a pid and a
	// millisecond, and the second's file would otherwise be the first's.
	const whole = join(
		ledger,
		`.${safeSegment(run.id)}.claim-${process.pid}-${randomUUID()}`,
	);
	try {
		await writeFile(whole, JSON.stringify(record, null, 2), {
			encoding: "utf8",
			flag: "wx",
		});
		await link(whole, path);
	} catch (error) {
		// Made by another claim since the look above: that claim holds it,
		// unless it was this session's own.
		if (isAlreadyThere(error)) {
			return standingOf(run.id, session, state) === "own"
				? { claimed: true }
				: refused;
		}
		return unwritten(error);
	} finally {
		await unlink(whole).catch(() => {
			// Never made, or gone already: the name holds the record, or none.
		});
	}
	kept.unwritten.delete(path);
	return { claimed: true };
}
